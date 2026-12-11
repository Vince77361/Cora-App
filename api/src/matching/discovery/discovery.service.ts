import { Injectable, Logger } from '@nestjs/common';
import { ApplicationsService } from '../../collab/applications/applications.service';
import { Clock } from '../../core/common/clock';
import { AppError } from '../../core/common/errors/app-error';
import { startOfKstDay } from '../../core/common/kst';
import { CreatorsService } from '../../accounts/creators/creators.service';
import { StoresService } from '../../accounts/stores/stores.service';
import { UsersService } from '../../accounts/users/users.service';
import { VisibilityService } from '../../accounts/visibility/visibility.service';
import {
  DecisionResultModel,
  UndoneDecisionModel,
} from './dto/decision-result.model';
import { PassReasonDto } from './dto/pass-reason.dto';
import { PutDecisionDto } from './dto/put-decision.dto';
import { DecisionKey, DiscoveryRepository } from './discovery.repository';
import { NOTE_MAX, planDecisionWrite } from './discovery-rules';

// 하트(LIKE)·넘김·저장(HOLD). 넘김과 넘긴 이유는 본인에게만 쓰이고 상대에게 가는 응답과 알림에 들어가지 않는다.
@Injectable()
export class DiscoveryService {
  private readonly logger = new Logger(DiscoveryService.name);

  constructor(
    private readonly users: UsersService,
    private readonly creators: CreatorsService,
    private readonly stores: StoresService,
    private readonly visibility: VisibilityService,
    private readonly applications: ApplicationsService,
    private readonly repository: DiscoveryRepository,
    private readonly clock: Clock,
  ) {}

  // 결정 카드는 사장님이 넘겨 보는 크리에이터 카드뿐이다. 크리에이터의 가게 카드 넘김은 passStore가 받는다.
  async decide(
    userId: string,
    input: PutDecisionDto,
  ): Promise<DecisionResultModel> {
    const role = await this.users.getRole(userId);
    if (role === 'STORE') return this.storeDecide(userId, input);
    if (role === 'CREATOR') {
      throw new AppError(
        'VALIDATION_FAILED',
        '하트를 보낼 수 없는 대상이에요.',
      );
    }
    throw new AppError(
      'FORBIDDEN',
      '사장님, 크리에이터 계정만 하트를 보낼 수 있어요.',
    );
  }

  // 가게 카드는 오른쪽(지원)이 2번의 applyToStore이고, 넘김만 여기서 저장한다.
  async passStore(userId: string, storeId: string): Promise<void> {
    if ((await this.users.getRole(userId)) !== 'CREATOR') {
      throw new AppError('FORBIDDEN', '크리에이터 계정만 쓸 수 있어요.');
    }
    const [store] = await this.stores.findPublishedCards([storeId], userId);
    if (!store) throw new AppError('NOT_FOUND', '가게를 찾을 수 없어요.');
    const key: DecisionKey = {
      actorId: userId,
      targetKind: 'STORE',
      targetId: store.summary.id,
      campaignId: null,
    };
    const now = this.clock.now();
    await this.repository.transaction(async (tx) => {
      await this.repository.lock(`discovery-store:${userId}:${storeId}`, tx);
      const existing = await this.repository.findDecision(key, tx);
      const write = planDecisionWrite(existing, { decision: 'PASS' });
      if (write.kind === 'create') {
        await this.repository.createDecision(key, write.data, now, tx);
      } else if (write.kind === 'update' && existing) {
        await this.repository.updateDecision(existing.id, write.data, now, tx);
      }
    });
  }

  // 넘긴 이유는 PASS 결정이 있을 때만 남긴다. 이유 없이 넘기는 것은 이 호출을 하지 않는 것이다.
  async setPassReason(userId: string, input: PassReasonDto): Promise<void> {
    const role = await this.users.getRole(userId);
    let campaignId: string | null;
    if (role === 'CREATOR' && input.targetKind === 'STORE') {
      campaignId = null;
    } else if (role === 'STORE' && input.targetKind === 'CREATOR') {
      // 사장님의 결정은 캠페인이 없다. 가게 하나에 크리에이터마다 결정 하나다.
      campaignId = null;
    } else if (role === 'CREATOR' || role === 'STORE') {
      throw new AppError('VALIDATION_FAILED', '넘길 수 없는 대상이에요.');
    } else {
      throw new AppError(
        'FORBIDDEN',
        '사장님, 크리에이터 계정만 쓸 수 있어요.',
      );
    }
    const existing = await this.repository.findDecision({
      actorId: userId,
      targetKind: input.targetKind,
      targetId: input.targetId,
      campaignId,
    });
    if (existing?.decision !== 'PASS') {
      throw new AppError('CONFLICT', '넘긴 카드에만 이유를 남길 수 있어요.');
    }
    const saved = await this.repository.setPassReason(
      existing.id,
      input.reason,
      existing.updatedAt,
    );
    // 읽은 뒤 되돌리기가 먼저 그 행을 지웠다.
    if (!saved) {
      throw new AppError('CONFLICT', '넘긴 카드에만 이유를 남길 수 있어요.');
    }
  }

  // 오늘(한국 날짜) 내가 가장 나중에 한 결정을 행째 지운다(넘긴 이유도 함께).
  // 오늘 한 결정이 없으면 null이고 아무것도 지우지 않는다. 서로 관심이 된 것은 되돌릴 수 없다:
  // 사장님이 하트를 보낸 크리에이터가 그 가게에 살아 있는 지원을 가졌을 때다.
  async undoLast(userId: string): Promise<UndoneDecisionModel | null> {
    const role = await this.users.getRole(userId);
    if (role !== 'CREATOR' && role !== 'STORE') {
      throw new AppError(
        'FORBIDDEN',
        '사장님, 크리에이터 계정만 쓸 수 있어요.',
      );
    }
    // 트랜잭션이 연결을 쥔 채 다른 연결을 기다리지 않게, 사장님의 서로 관심 판단에 쓸 지원자는 미리 읽는다.
    // 읽은 뒤에 새로 지원한 사람은 이 되돌리기를 막지 못해 하트가 지워질 수 있다. 가게의 협업·지원은 그대로이고,
    // 서로 관심 알림은 보내기 직전에 하트를 다시 읽어서(notifyStoreMutual) 지워진 하트에는 가지 않는다.
    const applicants =
      role === 'STORE'
        ? await this.applications.listLiveCreatorIds(
            (await this.stores.requireMyStore(userId)).id,
          )
        : null;
    const since = startOfKstDay(this.clock.now());
    if (!(await this.repository.findLastSince(userId, since))) return null;
    return this.repository.transaction(async (tx) => {
      // 고른 뒤 트랜잭션을 여는 사이에 같은 사용자의 새 결정이 들어왔을 수 있어 트랜잭션 안에서 다시 고른다.
      const target = await this.repository.findLastSince(userId, since, tx);
      if (!target) return null;
      if (
        applicants?.has(target.targetId) &&
        target.targetKind === 'CREATOR' &&
        target.decision === 'LIKE'
      ) {
        throw new AppError('CONFLICT', '되돌릴 수 없어요.');
      }
      await this.repository.deleteDecision(target.id, tx);
      return { targetKind: target.targetKind, targetId: target.targetId };
    });
  }

  // 이 크리에이터에게 하트를 보낸 사장님들(사용자 id). 추천이 크리에이터의 08에서 그 가게 카드를 앞으로 올리는 데 쓴다(설계 5.4).
  // 하트를 보냈다는 사실은 이 목록 밖으로 내보내지 않는다: 크리에이터에게는 미리 알리지 않고 카드 순서만 바뀐다.
  // 사장님이 되돌리거나 저장·넘김으로 바꾸면 하트가 없어져 바로 빠진다. 기간 제한은 없다(설계가 정하지 않음).
  async listOwnersWhoHearted(creatorId: string): Promise<Set<string>> {
    return new Set(await this.repository.listHeartActorIds(creatorId));
  }

  // 사장님이 전체 둘러보기에서 크리에이터에게 내리는 결정. 캠페인이 없는 결정이고(campaign_id = null),
  // 서로 관심(하트 + 그 크리에이터의 지원)도 협업을 만들지 않는다: 저장함이 두 기록의 교집합으로 계산한다(설계 5.4).
  // 크리에이터에게는 미리 알리지 않으므로 글(note)은 받지 않는다. 하트에는 글이 없어도 1번 게시물 사본을 남긴다.
  private async storeDecide(
    userId: string,
    input: PutDecisionDto,
  ): Promise<DecisionResultModel> {
    if (input.targetKind !== 'CREATOR') {
      throw new AppError(
        'VALIDATION_FAILED',
        '사장님은 크리에이터에게만 하트를 보낼 수 있어요.',
      );
    }
    if (this.cleanNote(input.note, NOTE_MAX.CREATOR)) {
      throw new AppError('VALIDATION_FAILED', '사장님은 글을 붙일 수 없어요.');
    }
    const store = await this.stores.requireMyStore(userId);
    const creatorId = input.targetId;
    // 보이지 않는 크리에이터(피하는 업종, 차단, 탈퇴)는 없는 것과 같다.
    const visible =
      (await this.creators.getReachableSummary(creatorId)) !== null &&
      (await this.visibility.creatorVisibleTo(creatorId, {
        userId: store.ownerId,
        kind: 'STORE',
        industry: store.industry,
      }));
    if (!visible) {
      throw new AppError('NOT_FOUND', '크리에이터를 찾을 수 없어요.');
    }
    const card =
      input.decision === 'LIKE'
        ? await this.creators.getCardCopy(creatorId)
        : null;
    const key: DecisionKey = {
      actorId: userId,
      targetKind: 'CREATOR',
      targetId: creatorId,
      campaignId: null,
    };
    const now = this.clock.now();
    const newHeart = await this.repository.transaction(async (tx) => {
      await this.repository.lock(
        `discovery-store-creator:${userId}:${creatorId}`,
        tx,
      );
      const existing = await this.repository.findDecision(key, tx);
      const write = planDecisionWrite(existing, {
        decision: input.decision,
        card,
        copyCard: true,
      });
      if (write.kind === 'create') {
        await this.repository.createDecision(key, write.data, now, tx);
      } else if (write.kind === 'update' && existing) {
        await this.repository.updateDecision(existing.id, write.data, now, tx);
      }
      // 이미 하트였던 것을 다시 보내는 것(사본만 새로 쓰는 갱신)은 새 하트가 아니다.
      return input.decision === 'LIKE' && existing?.decision !== 'LIKE';
    });
    // 하트가 새로 보내졌을 때만, 커밋 뒤에 지원을 읽는다: 이미 지원한 크리에이터면 서로 관심이다.
    // 지원이 하트와 동시에 오면 둘 다 알리려 할 수 있지만 알림의 dedupeKey가 한 번만 남긴다.
    // 알림이 실패해도 저장된 하트는 유효하다(원장 판단 R22).
    if (newHeart) {
      try {
        const applicants = await this.applications.listLiveCreatorIds(store.id);
        if (applicants.has(creatorId)) {
          await this.applications.notifyStoreMutual(store, creatorId);
        }
      } catch (error) {
        this.logger.warn(
          `사장님의 서로 관심을 확인하지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
        );
      }
    }
    return {
      decision: input.decision,
      matched: false,
      collaborationId: null,
      conversationId: null,
    };
  }

  // 글은 앞뒤 공백을 걷어 내고 빈 글은 null로 본다. 보내지 않았으면 undefined.
  // 생성된 클라이언트는 비운 선택 칸을 명시적 null로 보내므로 null도 보내지 않은 것이다.
  private cleanNote(
    value: string | null | undefined,
    max: number,
  ): string | null | undefined {
    if (value === undefined || value === null) return undefined;
    const text = value.trim();
    if (text.length > max) {
      throw new AppError(
        'VALIDATION_FAILED',
        `글은 ${max}자까지 쓸 수 있어요.`,
      );
    }
    return text === '' ? null : text;
  }
}
