import { Injectable } from '@nestjs/common';
import { CreatorSeries, Prisma } from '@prisma/client';
import { Clock } from '../../core/common/clock';
import { PROPOSAL_POLICY } from '../../core/common/collaboration-policy';
import { normalizeTags, principleTags } from '../../core/common/creator-tags';
import { AppError } from '../../core/common/errors/app-error';
import { kstDateString, kstMidnightOfDay } from '../../core/common/kst';
import { StoragePort } from '../../core/integrations/storage/storage.port';
import { UploadsService } from '../../core/uploads/uploads.service';
import { PrinciplesService } from '../principles/principles.service';
import { UsersService } from '../users/users.service';
import {
  CreatorCardRow,
  CreatorProfilePatch,
  CreatorProfileRow,
  CreatorsRepository,
} from './creators.repository';
import { blogUrlOf, normalizeBio, normalizeBlogId } from './creator-text-rules';
import { CreatorCardSource } from './dto/creator-card-source';
import { CreatorPublicSource } from './dto/creator-public-source';
import { CreateCreatorSeriesDto } from './dto/create-creator-series.dto';
import { CreatorSeriesModel } from './dto/creator-series.model';
import {
  CreatorProfileModel,
  CreatorSummaryModel,
} from './dto/creator-profile.model';
import { PatchCreatorProfileDto } from './dto/patch-creator-profile.dto';
import { UpsertCreatorProfileDto } from './dto/upsert-creator-profile.dto';
import { ChannelBindingsRepository } from './channel-bindings.repository';
import { FeaturedPostsRepository } from './featured-posts.repository';
import { FeaturedPostsService } from './featured-posts.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 비어 있거나 공백뿐이면 null. DTO가 이미 다듬지만, 서비스를 직접 부르는 곳에서도 같은 규칙이 지켜지게 한다.
function blankToNull(value: string | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

// 전국이면 시·도·구·군을 모두 비우고, 아니면 시·도가 있어야 한다. 구·군은 빈 값이면 null이다(DB CHECK와 같은 규칙).
function resolveRegion(input: UpsertCreatorProfileDto): {
  nationwide: boolean;
  regionSido: string | null;
  regionSigungu: string | null;
} {
  const sigungu = blankToNull(input.regionSigungu);
  if (input.nationwide) {
    if (input.regionSido || sigungu) {
      throw new AppError(
        'VALIDATION_FAILED',
        '전국을 고르면 시·도를 함께 보낼 수 없어요.',
      );
    }
    return { nationwide: true, regionSido: null, regionSigungu: null };
  }
  if (!input.regionSido) {
    throw new AppError('VALIDATION_FAILED', '시·도를 골라 주세요.');
  }
  return {
    nationwide: false,
    regionSido: input.regionSido,
    regionSigungu: sigungu,
  };
}

// 작업 재개일: 한국 시간 오늘(포함) 이후의 실제 달력 날짜만 받는다. 'YYYY-MM-DD'끼리는 글자 순서가 날짜 순서다.
function resolveAvailableFrom(day: string, now: Date): Date {
  const tooEarly = new AppError(
    'VALIDATION_FAILED',
    '오늘 이후 날짜를 골라 주세요.',
  );
  try {
    kstMidnightOfDay(day);
  } catch {
    throw tooEarly;
  }
  if (day < kstDateString(now)) throw tooEarly;
  // 열이 날짜(@db.Date)라 UTC 0시로 보내면 같은 달력 날짜가 저장된다.
  return new Date(`${day}T00:00:00.000Z`);
}

function toSeriesModel(row: CreatorSeries): CreatorSeriesModel {
  return { id: row.id, name: row.name, format: row.format, note: row.note };
}

@Injectable()
export class CreatorsService {
  constructor(
    private readonly creators: CreatorsRepository,
    private readonly users: UsersService,
    private readonly uploads: UploadsService,
    private readonly storage: StoragePort,
    private readonly featured: FeaturedPostsService,
    private readonly principles: PrinciplesService,
    private readonly clock: Clock,
    private readonly channelBindings: ChannelBindingsRepository,
    private readonly featuredPosts: FeaturedPostsRepository,
  ) {}

  // 쇼츠를 낼 때 영상의 채널을 크리에이터에게 묶는다(처음 한 번만 묶고, 이후엔 같은 채널만 받는다).
  // 읽고 쓰는 사이에 같은 채널·같은 사람이 동시에 첫 제출을 하면 부분 유일 인덱스가 한 쪽을 막는다.
  // 진 쪽은 CONFLICT를 받으니 다시 읽어 이긴 행을 기준으로 판정한다(읽기만으로는 이 경합을 못 막는다).
  async bindOrMatchChannel(
    creatorId: string,
    platform: 'YOUTUBE',
    externalId: string,
  ): Promise<'BOUND' | 'MATCHED' | 'MISMATCH' | 'TAKEN'> {
    // 두 번째 읽기에서 이긴 행이 보이는 것이 보통이다. 그 행마저 그사이 풀렸을 때만 한 번 더 돈다.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const mine = await this.channelBindings.findLiveByCreator(
        creatorId,
        platform,
      );
      if (mine) return mine.externalId === externalId ? 'MATCHED' : 'MISMATCH';
      const owner = await this.channelBindings.findLiveByExternalId(
        platform,
        externalId,
      );
      if (owner) return 'TAKEN';
      const created = await this.channelBindings.create(
        creatorId,
        platform,
        externalId,
      );
      if (created === 'CREATED') return 'BOUND';
    }
    throw new AppError(
      'UNAVAILABLE',
      '채널을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
    );
  }

  // 묶은 채널을 푼다(soft delete). 풀 것이 없으면 false.
  // tx를 주면 그 트랜잭션 안에서 푼다(운영 명령이 감사 기록과 한 트랜잭션으로 묶으려고).
  unbindChannel(
    creatorId: string,
    platform: 'YOUTUBE',
    tx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    return this.channelBindings.softDelete(
      creatorId,
      platform,
      this.clock.now(),
      tx,
    );
  }

  // 본인 확인을 마친 네이버 블로그 아이디(없으면 null). 블로그 협업 제출이 쓴다.
  verifiedNaverBlogId(creatorId: string): Promise<string | null> {
    return this.featuredPosts.findVerifiedBlogId(creatorId);
  }

  async getMine(userId: string): Promise<CreatorProfileModel> {
    await this.assertCreator(userId);
    const row = await this.creators.findActiveByUserId(userId);
    if (!row) {
      throw new AppError('NOT_FOUND', '크리에이터 프로필이 아직 없어요.');
    }
    return this.toProfile(row);
  }

  async upsertMine(
    userId: string,
    input: UpsertCreatorProfileDto,
  ): Promise<CreatorProfileModel> {
    await this.assertCreator(userId);
    // 저장하기 전에 모두 검사해, 하나라도 틀리면 아무것도 저장하지 않는다.
    const region = resolveRegion(input);
    const bio = normalizeBio(input.bio);
    const naverBlogId = normalizeBlogId(input.naverBlogId);
    // input.cardHeadline·cardPhotoPath는 받기만 하고 읽지 않는다: 카드 첫 장은 대표 게시물 1번이다(옛 열은 그대로 남는다).
    const photoPath = blankToNull(input.photoPath);
    if (photoPath) {
      this.uploads.assertOwnedPath(userId, photoPath, 'CREATOR_PHOTO');
    }
    const handle = blankToNull(input.instagramHandle);
    // 연결된 계정이 있으면 프로필의 인스타그램 아이디는 항상 그 계정이다. 직접 적은 값(없는 값 포함)은 무시한다.
    // 정산이 읽는 조회수와 가게가 보는 아이디가 어긋나지 않게 하려는 것이다.
    const connected = await this.creators.findConnectedHandle(userId);
    // 블로그 아이디가 바뀌거나 지워지면 본인 확인도 푼다: 확인은 그 아이디의 블로그에 대한 것이다(설계 5-2.3).
    // 지금 프로필이 없으면(처음 만들기, 지운 프로필 되살리기) 남아 있을 수 있는 옛 확인을 지운다.
    const before = await this.creators.findActiveByUserId(userId);
    const blogChanged = !before || before.naverBlogId !== naverBlogId;
    const row = await this.creators.upsert(userId, {
      displayName: input.displayName.trim(),
      contentFocus: blankToNull(input.contentFocus),
      instagramHandle:
        connected ?? (handle?.startsWith('@') ? handle.slice(1) : handle),
      photoPath,
      ...region,
      bio,
      naverBlogId,
      ...(blogChanged
        ? { naverBlogVerifyCode: null, naverBlogVerifiedAt: null }
        : {}),
    });
    return this.toProfile(row);
  }

  // 보낸 칸만 고친다. 저장하기 전에 모두 검사해, 하나라도 틀리면 아무것도 저장하지 않는다.
  // 희망 보상대는 협업 원칙의 값이라 원칙 서비스로 바꾸고, 원칙이 없으면 프로필 칸도 쓰기 전에 거절한다.
  async patchMine(
    userId: string,
    input: PatchCreatorProfileDto,
  ): Promise<CreatorProfileModel> {
    await this.assertCreator(userId);
    if (!(await this.creators.findActiveByUserId(userId))) {
      throw new AppError('CONFLICT', '크리에이터 프로필을 먼저 만들어 주세요.');
    }
    const data: CreatorProfilePatch = {};
    if (input.displayName !== undefined) {
      data.displayName = input.displayName.trim();
    }
    if (input.bio !== undefined) data.bio = normalizeBio(input.bio);
    if (input.customTags !== undefined) {
      data.customTags = normalizeTags(input.customTags);
    }
    if (input.availableFrom !== undefined) {
      data.availableFrom =
        input.availableFrom === null
          ? null
          : resolveAvailableFrom(input.availableFrom, this.clock.now());
    }
    if (input.photoPath !== undefined) {
      this.uploads.assertOwnedPath(userId, input.photoPath, 'CREATOR_PHOTO');
      data.photoPath = input.photoPath;
    }
    if (input.feeBand !== undefined && !(await this.principles.find(userId))) {
      throw new AppError('CONFLICT', '협업 원칙을 먼저 정해 주세요.');
    }
    const patched =
      Object.keys(data).length > 0
        ? await this.creators.patch(userId, data)
        : await this.creators.findActiveByUserId(userId);
    // 검사 뒤 쓰기 전에 프로필이 지워진 드문 경우다.
    if (!patched) {
      throw new AppError('CONFLICT', '크리에이터 프로필을 먼저 만들어 주세요.');
    }
    if (input.feeBand !== undefined) {
      await this.principles.updateFeeBand(userId, input.feeBand);
    }
    return this.toProfile(patched);
  }

  async listMySeries(userId: string): Promise<CreatorSeriesModel[]> {
    await this.assertCreator(userId);
    return (await this.creators.listSeries(userId)).map(toSeriesModel);
  }

  async createMySeries(
    userId: string,
    input: CreateCreatorSeriesDto,
  ): Promise<CreatorSeriesModel> {
    await this.assertCreator(userId);
    const created = await this.creators.createSeries(
      userId,
      {
        name: input.name.trim(),
        format: input.format,
        note: blankToNull(input.note),
      },
      PROPOSAL_POLICY.seriesMax,
    );
    if (!created) {
      throw new AppError(
        'CONFLICT',
        `시리즈는 ${PROPOSAL_POLICY.seriesMax}개까지 만들 수 있어요.`,
      );
    }
    return toSeriesModel(created);
  }

  // 제안(판본)이 시리즈를 사본으로 넣을 때 쓴다. 내 것이 아니거나 없으면 404.
  // uuid 모양이 아닌 값은 DB에 보내지 않고 없는 시리즈로 본다(500이 되지 않게).
  async requireMySeries(
    userId: string,
    seriesId: string,
  ): Promise<CreatorSeriesModel> {
    const row = UUID.test(seriesId)
      ? await this.creators.findSeries(userId, seriesId)
      : null;
    if (!row) throw new AppError('NOT_FOUND', '시리즈를 찾을 수 없어요.');
    return toSeriesModel(row);
  }

  // 지원자·오퍼 목록이 붙이는 요약. 프로필이 없거나 지워졌으면 null.
  async getSummary(userId: string): Promise<CreatorSummaryModel | null> {
    const row = await this.creators.findActiveByUserId(userId);
    return row ? this.toSummary(row) : null;
  }

  // 새 오퍼·입찰·하트처럼 그 크리에이터 앞으로 새 행(방·알림)을 만드는 쪽이 받는 사람을 확인할 때 쓴다.
  // getSummary와 달리 계정이 탈퇴한 사람(정리 중 포함)도 null이다. 부르는 쪽은 없는 크리에이터와 같은 404로 답해
  // 탈퇴 여부를 드러내지 않는다. 이미 있는 행을 읽어 보여 주는 쪽은 계속 getSummary를 쓴다(상대 화면에 '탈퇴한 사용자'로 남아야 한다).
  async getReachableSummary(
    userId: string,
  ): Promise<CreatorSummaryModel | null> {
    const row = await this.creators.findReachableByUserId(userId);
    return row ? this.toSummary(row) : null;
  }

  // getSummary를 여러 명에게 한 번의 읽기로(제안함처럼 줄마다 상대 프로필이 필요한 목록). 프로필이 없거나 지워진 사람은 맵에 없다.
  async getSummaries(
    userIds: string[],
  ): Promise<Map<string, CreatorSummaryModel>> {
    const rows = await this.creators.findActiveByUserIds(userIds);
    return new Map(rows.map((row) => [row.userId, this.toSummary(row)]));
  }

  // 크리에이터 카드의 재료(사장님의 추천·둘러보기, 역할 고르기 전 미리 보기). 활동 중인 크리에이터 전부를 최근 가입 순으로 준다.
  // 협업 원칙과 피하는 업종은 여기서 모른다: 읽는 쪽이 VisibilityService로 거른다.
  async listCardSources(): Promise<CreatorCardSource[]> {
    return this.toCardSources(await this.creators.listForCards());
  }

  // 저장된 목록의 크리에이터만 다시 읽는다. 탈퇴했거나 프로필이 지워졌으면 빠진다.
  async findCardSources(ids: string[]): Promise<CreatorCardSource[]> {
    return this.toCardSources(await this.creators.listForCards(ids));
  }

  // 사장님이 크리에이터 프로필을 열 때의 재료. 카드와 같은 읽기(활동 중인 크리에이터만, 대표 게시물은 카드와 같은 한도)에
  // 소개·블로그·팔로워를 더한다. 프로필이 없거나 지워졌거나 탈퇴했으면 null이다. 누가 볼 수 있는지는 부르는 쪽이 가시성으로 정한다.
  async getPublicProfile(userId: string): Promise<CreatorPublicSource | null> {
    const [card] = await this.findCardSources([userId]);
    const row = card ? await this.creators.findActiveByUserId(userId) : null;
    if (!card || !row) return null;
    return {
      userId,
      displayName: row.displayName,
      photoUrl: row.photoPath ? this.storage.publicUrl(row.photoPath) : null,
      instagramHandle: row.instagramHandle,
      followers: row.instagram?.followers ?? null,
      contentFocus: row.contentFocus,
      nationwide: row.nationwide,
      regionSido: row.regionSido,
      regionSigungu: row.regionSigungu,
      customTags: row.customTags,
      bio: row.bio,
      blogUrl: blogUrlOf(row.naverBlogId),
      posts: card.posts,
    };
  }

  // 알림이 상대의 이름과 사진 경로를 사본으로 저장할 때 쓴다. 프로필이 없거나 지워졌으면 null.
  async getActor(userId: string): Promise<{
    userId: string;
    name: string;
    photoPath: string | null;
  } | null> {
    const row = await this.creators.findActiveByUserId(userId);
    return row
      ? { userId, name: row.displayName, photoPath: row.photoPath }
      : null;
  }

  // 하트를 보낼 때 남기는 콘텐츠 사본(카드 첫 장의 한 줄과 사진 경로). 카드 첫 장은 대표 게시물 1번이다.
  // 경로는 응답에 내리지 않는 값이라 이 서비스가 따로 꺼내 준다. 프로필이 없으면 null, 대표 게시물이 없으면 두 값 모두 null.
  async getCardCopy(userId: string): Promise<{
    headline: string | null;
    photoPath: string | null;
  } | null> {
    const row = await this.creators.findActiveByUserId(userId);
    if (!row) return null;
    const first = await this.featured.getFirstPostCopy(userId);
    return {
      headline: first?.headline ?? null,
      photoPath: first?.photoPath ?? null,
    };
  }

  // 지원처럼 프로필이 있어야 하는 동작이 앞에서 부른다.
  async requireProfile(userId: string): Promise<CreatorProfileModel> {
    const row = await this.creators.findActiveByUserId(userId);
    if (!row) {
      throw new AppError('CONFLICT', '크리에이터 프로필을 먼저 만들어 주세요.');
    }
    return this.toProfile(row);
  }

  private async assertCreator(userId: string): Promise<void> {
    if ((await this.users.getRole(userId)) !== 'CREATOR') {
      throw new AppError('FORBIDDEN', '크리에이터 계정만 쓸 수 있어요.');
    }
  }

  // 읽기 한 번으로 대표 게시물을 모두 붙인다. 한 줄과 사진은 1번 게시물에서, 게시물이 없으면 프로필 사진으로 대신한다.
  private async toCardSources(
    rows: CreatorCardRow[],
  ): Promise<CreatorCardSource[]> {
    const postsById = await this.featured.listForCreators(
      rows.map((row) => row.userId),
    );
    return rows.map((row) => {
      const posts = postsById.get(row.userId) ?? [];
      return {
        userId: row.userId,
        displayName: row.displayName,
        instagramHandle: row.instagramHandle,
        headline: posts[0]?.caption ?? null,
        photoUrl:
          posts[0]?.photoUrl ??
          (row.photoPath ? this.storage.publicUrl(row.photoPath) : null),
        customTags: row.customTags,
        posts,
        joinedAt: row.joinedAt,
      };
    });
  }

  private toSummary(row: CreatorProfileRow): CreatorSummaryModel {
    return {
      userId: row.userId,
      displayName: row.displayName,
      contentFocus: row.contentFocus,
      photoUrl: row.photoPath ? this.storage.publicUrl(row.photoPath) : null,
      regionSido: row.regionSido,
      regionSigungu: row.regionSigungu,
      nationwide: row.nationwide,
      instagramConnected: row.instagram !== null,
      followers: row.instagram?.followers ?? null,
    };
  }

  // cardHeadline·cardPhotoUrl은 앱이 대표 게시물 화면으로 바뀌기 전까지 깨지지 않게 1번 게시물에서 채운다.
  private async toProfile(
    row: CreatorProfileRow,
  ): Promise<CreatorProfileModel> {
    const first = (await this.featured.listForCreators([row.userId])).get(
      row.userId,
    )?.[0];
    const principles = await this.principles.find(row.userId);
    return {
      ...this.toSummary(row),
      instagramHandle: row.instagramHandle,
      bio: row.bio,
      naverBlogId: row.naverBlogId,
      cardHeadline: first?.caption ?? null,
      cardPhotoUrl: first?.photoUrl ?? null,
      customTags: row.customTags,
      principleTags: principles ? principleTags(principles) : [],
      availableFrom: row.availableFrom?.toISOString().slice(0, 10) ?? null,
      feeBand: principles?.feeBand ?? null,
    };
  }
}
