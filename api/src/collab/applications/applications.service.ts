import { Injectable, Logger } from '@nestjs/common';
import { Application, Prisma, Store } from '@prisma/client';
import { CollaborationsRepository } from '../collaborations/collaborations.repository';
import { Clock } from '../../core/common/clock';
import { AppError } from '../../core/common/errors/app-error';
import { regionTier } from '../../core/common/regions';
import { CreatorsService } from '../../accounts/creators/creators.service';
import {
  NotificationsService,
  NotifyInput,
} from '../../core/notifications/notifications.service';
import { StoresService } from '../../accounts/stores/stores.service';
import { UsersService } from '../../accounts/users/users.service';
import { VisibilityService } from '../../accounts/visibility/visibility.service';
import { ApplicationsRepository } from './applications.repository';
import { ApplicantModel } from './dto/applicant.model';
import { ApplyDto } from './dto/apply.dto';
import { ApplicationModel } from './dto/application.model';
import { MyApplicationModel } from './dto/my-application.model';
import {
  RecommendedApplicantModel,
  RecommendedApplicantsModel,
} from './dto/recommended-applicants.model';
import {
  pickFromAllCreators,
  pickRecommended,
  reasonsFor,
} from './recommendation';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class ApplicationsService {
  private readonly logger = new Logger(ApplicationsService.name);

  constructor(
    private readonly applications: ApplicationsRepository,
    private readonly users: UsersService,
    private readonly stores: StoresService,
    private readonly creators: CreatorsService,
    private readonly notifications: NotificationsService,
    private readonly collaborations: CollaborationsRepository,
    private readonly visibility: VisibilityService,
    private readonly clock: Clock,
  ) {}

  // 검사 순서: 역할 → 공개된 가게 → 내 가게 아님 → 프로필 → 중복. 화면이 가장 알맞은 안내를 고르게 한다.
  async apply(
    userId: string,
    storeId: string,
    input: ApplyDto = {},
  ): Promise<ApplicationModel> {
    await this.assertRole(userId, 'CREATOR', '크리에이터 계정만 쓸 수 있어요.');
    const store = await this.stores.requirePublished(storeId);
    // 내가 피하는 업종의 가게는 없는 가게와 같게 404다(조회와 같은 규칙).
    if (!(await this.visibility.commissionerVisibleTo(store, userId))) {
      throw new AppError('NOT_FOUND', '가게를 찾을 수 없어요.');
    }
    if (store.ownerId === userId) {
      throw new AppError('CONFLICT', '내 가게에는 지원할 수 없어요.');
    }
    const profile = await this.creators.requireProfile(userId);
    if (await this.applications.findLive(store.id, userId)) {
      throw this.alreadyApplied();
    }
    // 읽은 뒤 동시에 만들어진 경우는 null로 돌아온다.
    // 한 줄은 DTO가 이미 다듬지만 서비스를 직접 부르는 곳에서도 빈 값이 저장되지 않게 한다.
    const pitch = input.pitch?.trim() || null;
    const created = await this.applications.create(store.id, userId, pitch);
    if (!created) throw this.alreadyApplied();

    // 알림이 실패해도 이미 저장된 지원은 유효하다. 사장님은 지원자 목록에서 볼 수 있다.
    try {
      // 사진 경로는 요약에 없어 따로 읽는다. 이름은 이미 읽은 프로필의 것을 쓴다.
      const photoPath = (await this.creators.getActor(userId))?.photoPath;
      await this.notifications.notify({
        userId: store.ownerId,
        role: 'STORE',
        kind: 'APPLICATION_RECEIVED',
        actor: {
          userId,
          name: profile.displayName,
          photoPath: photoPath ?? null,
        },
        target: { kind: 'STORE_APPLICANTS', id: null },
        // 요청이 다시 와도 같은 지원에는 알림이 한 번만 간다.
        dedupeKey: `application-received:${created.id}`,
      });
    } catch (error) {
      this.logger.warn(
        `지원 알림을 남기지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
    // 사장님이 먼저 하트를 보낸 크리에이터가 지원하면 서로 관심이다(설계 5.4). 협업은 만들지 않고 알리기만 한다.
    try {
      await this.notifyStoreMutual(store, userId);
    } catch (error) {
      this.logger.warn(
        `서로 관심을 확인하지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
    return {
      id: created.id,
      storeId: created.storeId,
      status: created.status,
    };
  }

  // 사장님의 서로 관심(하트 + 지원) 알림. 하트와 지원 가운데 나중에 일어난 쪽이 부르고, 양쪽에 한 번씩만 간다
  // (dedupeKey가 가게·크리에이터 쌍이라 하트를 다시 보내거나 지원을 취소했다 다시 해도 두 번째는 줄을 만들지 않는다).
  // 알림이 실패해도 서로 관심은 유효하다: 저장함이 두 기록의 교집합으로 계산한다.
  // 보내기 직전에 사장님의 하트가 지금 있는지 다시 읽는다: 하트를 되돌리는 요청과 겹쳐도 사라진 하트에는 알리지 않는다.
  async notifyStoreMutual(store: Store, creatorId: string): Promise<void> {
    if (!(await this.applications.hasStoreHeart(store.ownerId, creatorId))) {
      return;
    }
    const dedupeKey = `store-mutual:${store.id}:${creatorId}`;
    const send = async (input: NotifyInput): Promise<void> => {
      try {
        await this.notifications.notify({ ...input, dedupeKey });
      } catch (error) {
        this.logger.warn(
          `서로 관심 알림을 남기지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
        );
      }
    };
    const creator = await this.creators.getActor(creatorId).catch(() => null);
    await send({
      userId: store.ownerId,
      role: 'STORE',
      kind: 'MUTUAL_INTEREST',
      actor: creator ?? {
        userId: creatorId,
        name: '크리에이터',
        photoPath: null,
      },
      target: { kind: 'STORE_INTERESTS', id: null },
    });
    await send({
      userId: creatorId,
      role: 'CREATOR',
      kind: 'MUTUAL_INTEREST',
      actor: {
        userId: store.ownerId,
        name: store.name ?? '가게',
        photoPath: store.coverPhotoPath,
      },
      target: { kind: 'STORE_DETAIL', id: store.id },
    });
  }

  // 지원 중(APPLIED)일 때만 취소한다. 오퍼를 받은 지원은 받은 오퍼에서 거절하게 안내한다.
  async cancel(userId: string, storeId: string): Promise<void> {
    await this.assertRole(userId, 'CREATOR', '크리에이터 계정만 쓸 수 있어요.');
    // uuid 모양이 아닌 값은 DB에 보내지 않고 없는 지원으로 본다(500이 되지 않게).
    const live = UUID.test(storeId)
      ? await this.applications.findLive(storeId, userId)
      : null;
    if (!live) throw this.notFound();
    if (await this.applications.cancelApplied(storeId, userId)) return;
    // 읽은 뒤 상태가 바뀐 경우: 오퍼가 나갔으면 409, 그 사이 취소됐거나 닫혔으면 404.
    const current = await this.applications.findLive(storeId, userId);
    if (current?.status === 'OFFERED') {
      throw new AppError(
        'CONFLICT',
        '오퍼를 받은 뒤에는 받은 오퍼에서 거절해 주세요.',
      );
    }
    throw this.notFound();
  }

  // 크리에이터 03의 "보낸 관심". 거둔(CANCELLED)·끝난(CLOSED) 지원은 이미 관심이 아니라 빼고,
  // 가게가 지금 공개되어 내게 보이는 것만 낸다(비공개가 됐거나 내가 피하는 업종이면 가게 상세도 404라 열 수 없다).
  // 크리에이터의 살아 있는 지원은 몇 개뿐이라 페이지를 나누지 않는다. 최근 지원 순.
  async listMine(userId: string): Promise<MyApplicationModel[]> {
    await this.assertRole(userId, 'CREATOR', '크리에이터 계정만 쓸 수 있어요.');
    const rows = await this.applications.listLiveByCreator(userId);
    if (rows.length === 0) return [];
    const cards = await this.stores.findPublishedCards(
      [...new Set(rows.map((row) => row.storeId))],
      userId,
    );
    const byId = new Map(cards.map((card) => [card.summary.id, card.summary]));
    return rows.flatMap((row) => {
      const store = byId.get(row.storeId);
      if (!store) return [];
      return [
        {
          applicationId: row.id,
          storeId: row.storeId,
          storeName: store.name,
          photoUrl: store.coverPhotoUrl,
          status: row.status,
          appliedAt: row.createdAt.toISOString(),
        },
      ];
    });
  }

  // 내 가게의 지원 중인 크리에이터. 가게와 가까운 지역이 먼저, 같은 묶음에서는 최근 지원 순.
  async listApplicants(userId: string): Promise<ApplicantModel[]> {
    await this.assertRole(userId, 'STORE', '광고주 계정만 쓸 수 있어요.');
    const store = await this.stores.requireMyStore(userId);
    const rows = await this.visibleApplied(store);
    const summaries = await Promise.all(
      rows.map((row) => this.creators.getSummary(row.creatorId)),
    );
    const items: { tier: number; item: ApplicantModel }[] = [];
    rows.forEach((row, index) => {
      const creator = summaries[index];
      // 프로필이 지워진 지원자는 보여 줄 것이 없어 뺀다.
      if (!creator) return;
      items.push({
        tier: regionTier(store, creator),
        item: {
          applicationId: row.id,
          creator,
          appliedAt: row.createdAt.toISOString(),
          pitch: row.pitch,
        },
      });
    });
    // Array.prototype.sort는 안정 정렬이라 같은 묶음에서는 최근 지원 순이 그대로 남는다.
    return items.sort((a, b) => a.tier - b.tier).map(({ item }) => item);
  }

  // 사장님 홈의 추천 3명. 점수는 서버가 계산한다(recommendation.ts).
  // 이 가게에 지원 중인 사람이 있으면 그 중에서(옛 "추천에서 넘김" 표시는 보지 않는다), 없으면 Cora 크리에이터 전체에서 뽑는다.
  async listRecommended(userId: string): Promise<RecommendedApplicantsModel> {
    await this.assertRole(userId, 'STORE', '광고주 계정만 쓸 수 있어요.');
    const store = await this.stores.requireMyStore(userId);
    const rows = await this.visibleApplied(store);
    const applicants = await this.pickAmongApplicants(store, rows);
    if (applicants.length > 0) {
      return {
        source: 'APPLICANTS',
        // 새 지원 수는 홈의 "새 지원"과 같다.
        totalNew: rows.length,
        items: applicants,
      };
    }
    return {
      source: 'ALL',
      totalNew: rows.length,
      items: await this.pickAmongAllCreators(store),
    };
  }

  // 프로필이 지워진 지원자는 보여 줄 것이 없어 뺀다.
  private async pickAmongApplicants(
    store: Store,
    rows: Application[],
  ): Promise<RecommendedApplicantModel[]> {
    const summaries = await this.creators.getSummaries(
      rows.map((row) => row.creatorId),
    );
    const found = rows.flatMap((row) => {
      const creator = summaries.get(row.creatorId);
      return creator ? [{ row, creator }] : [];
    });
    const finished = await this.collaborations.countByCreators(
      found.map(({ creator }) => creator.userId),
      ['SETTLED'],
    );
    const entries = found.map(({ row, creator }) => ({
      id: row.id,
      createdAt: row.createdAt,
      regionSido: creator.regionSido,
      regionSigungu: creator.regionSigungu,
      nationwide: creator.nationwide,
      contentFocus: creator.contentFocus,
      hasPitch: row.pitch !== null,
      finishedCount: finished.get(creator.userId) ?? 0,
      creator,
      pitch: row.pitch,
    }));
    return pickRecommended(entries, store).map((entry) => ({
      applicationId: entry.id,
      creator: entry.creator,
      appliedAt: entry.createdAt.toISOString(),
      pitch: entry.pitch,
      reasons: reasonsFor(entry, store),
    }));
  }

  // 풀: 대표 게시물이 1개 이상인 Cora 크리에이터 → 이 가게의 업종을 피하는 사람 제외(공통 모델 3장)
  // → 이미 지원·오퍼 중이거나 끝나지 않은 협업이 있는 사람 제외 → 이 사장님이 이미 하트·저장·넘긴 사람 제외
  // (설계 5.2: 전체 둘러보기의 조건 5.3을 따른다). 한 줄은 대표 게시물 1번의 한 줄이다.
  private async pickAmongAllCreators(
    store: Store,
  ): Promise<RecommendedApplicantModel[]> {
    const pool = (await this.creators.listCardSources()).filter(
      (source) => source.posts.length > 0,
    );
    const poolIds = pool.map((source) => source.userId);
    const [visibleIds, summaries, open, live, decided] = await Promise.all([
      this.visibility.filterCreators(poolIds, {
        userId: store.ownerId,
        kind: 'STORE',
        industry: store.industry,
      }),
      this.creators.getSummaries(poolIds),
      this.collaborations.listOpenCreatorIds(store.ownerId, poolIds),
      this.applications.listLiveCreatorIds(store.id),
      this.applications.listDecidedCreatorIds(store.ownerId),
    ]);
    const visible = new Set(visibleIds);
    const found = pool.flatMap((source) => {
      const creator = summaries.get(source.userId);
      return creator &&
        visible.has(source.userId) &&
        !open.has(source.userId) &&
        !live.has(source.userId) &&
        !decided.has(source.userId)
        ? [{ source, creator }]
        : [];
    });
    const finished = await this.collaborations.countByCreators(
      found.map(({ creator }) => creator.userId),
      ['SETTLED'],
    );
    const entries = found.map(({ source, creator }) => ({
      id: creator.userId,
      joinedAt: source.joinedAt,
      regionSido: creator.regionSido,
      regionSigungu: creator.regionSigungu,
      nationwide: creator.nationwide,
      contentFocus: creator.contentFocus,
      hasPitch: source.headline !== null,
      finishedCount: finished.get(creator.userId) ?? 0,
      creator,
    }));
    return pickFromAllCreators(entries, store).map((entry) => ({
      applicationId: null,
      creator: entry.creator,
      appliedAt: null,
      pitch: null,
      reasons: reasonsFor(entry, store),
    }));
  }

  // 오퍼 모듈이 쓴다. 오퍼를 보낼 때 그 크리에이터의 지원 중 지원을 오퍼 받음으로 바꾼다.
  markOffered(storeId: string, creatorId: string): Promise<string | null> {
    return this.applications.markOffered(storeId, creatorId);
  }

  // 크리에이터가 시작한 제안이 오퍼를 만들 때 같은 트랜잭션에서 부른다. 지원이 있으면 오퍼 받음으로 잇고 없으면 만든다.
  // 지원 중 인원(newApplications)에는 들지 않는다(OFFERED로 만들기 때문이다). 다른 요청에 졌으면 null이다.
  linkForProposal(
    storeId: string,
    creatorId: string,
    tx: Prisma.TransactionClient,
  ): Promise<string | null> {
    return this.applications.linkForProposal(tx, storeId, creatorId);
  }

  // 오퍼가 거절·만료·취소로 끝나면 연결된 지원을 닫는다. 여러 번 불려도 안전하다.
  closeFor(applicationId: string): Promise<void> {
    return this.applications.closeOffered(applicationId);
  }

  // 오퍼를 만들지 못했을 때(동시 보내기에서 졌거나 저장 실패) markOffered를 되돌려 지원이 고아로 남지 않게 한다.
  // OFFERED일 때만 바꾸므로 여러 번 불려도 안전하다.
  reopen(applicationId: string): Promise<void> {
    return this.applications.reopenOffered(applicationId);
  }

  // 이 가게에 살아 있는 지원(APPLIED, OFFERED)을 낸 크리에이터. 사장님 전체 둘러보기가 지원한 사람을 앞에 놓을 때 쓴다.
  listLiveCreatorIds(storeId: string): Promise<Set<string>> {
    return this.applications.listLiveCreatorIds(storeId);
  }

  // 가게 홈의 "새 지원자" 수. 지원자 목록과 같은 기준이라, 이 가게의 업종을 피하는 크리에이터는 세지 않는다.
  async countNew(store: Store): Promise<number> {
    return (await this.visibleApplied(store)).length;
  }

  // 지원 중인 지원. 이 가게의 업종을 피하는 크리에이터는 지원했더라도 보이지 않는다(나중에 피하게 된 경우도 바로 빠진다).
  private async visibleApplied(store: Store) {
    const rows = await this.applications.listApplied(store.id);
    const visible = new Set(
      await this.visibility.filterCreators(
        rows.map((row) => row.creatorId),
        { userId: store.ownerId, kind: 'STORE', industry: store.industry },
      ),
    );
    return rows.filter((row) => visible.has(row.creatorId));
  }

  private async assertRole(
    userId: string,
    role: 'CREATOR' | 'STORE',
    message: string,
  ): Promise<void> {
    if ((await this.users.getRole(userId)) !== role) {
      throw new AppError('FORBIDDEN', message);
    }
  }

  private alreadyApplied(): AppError {
    return new AppError('CONFLICT', '이미 지원한 가게예요.');
  }

  private notFound(): AppError {
    return new AppError('NOT_FOUND', '지원한 내역을 찾을 수 없어요.');
  }
}
