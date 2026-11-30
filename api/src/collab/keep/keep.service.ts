import { Injectable, Logger } from '@nestjs/common';
import { Clock } from '../../core/common/clock';
import { AppError } from '../../core/common/errors/app-error';
import { kstDateString } from '../../core/common/kst';
import { ContentDraftPort } from '../../core/integrations/content-draft/content-draft.port';
import { KeepEntryModel, ReconnectGreetingModel } from './dto/keep-entry.model';
import { KeepTabQuery } from './dto/keep-entries-query.dto';
import { UpdateKeepEntryDto } from './dto/update-keep-entry.dto';
import { KeepContextService } from './keep-context.service';
import { KeepTab, keepTabOf, nextStepFor } from './keep-rules';
import { assertHopeFee, dayString, parseAvailableFrom } from './keep-values';
import { KeepEntryWithCollaboration, KeepRepository } from './keep.repository';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// 재협업 인사 글은 사용자당 하루(한국 날짜) 이만큼 만들 수 있다.
export const DAILY_GREETING_LIMIT = 10;
// 인사 글의 길이 한도(코드 포인트). 포트가 더 긴 글을 돌려줘도 입력란에 넣을 수 있는 길이로 자른다.
const GREETING_MAX_LENGTH = 300;
const TABS: Record<KeepTabQuery, KeepTab> = {
  all: 'ALL',
  completed: 'COMPLETED',
  dropped: 'DROPPED',
};

const notFound = () => new AppError('NOT_FOUND', '보관함에서 찾을 수 없어요.');

// 내 보관함. 줄은 협업이 끝날 때 서버가 만들고(CollaborationEndingsService), 여기서는 읽고 값을 고치고 인사 글을 만든다.
// 모든 읽기와 쓰기는 주인 id를 걸어서 한다: 남의 줄은 있는지 없는지도 알 수 없이 404다.
@Injectable()
export class KeepService {
  private readonly logger = new Logger(KeepService.name);

  constructor(
    private readonly repository: KeepRepository,
    private readonly context: KeepContextService,
    private readonly port: ContentDraftPort,
    private readonly clock: Clock,
  ) {}

  async list(userId: string, tab: KeepTabQuery): Promise<KeepEntryModel[]> {
    const wanted = TABS[tab];
    const rows = (await this.repository.listForOwner(userId)).filter((row) =>
      keepTabOf({ kind: row.kind, wantAgain: row.wantAgain }).includes(wanted),
    );
    return this.toModels(userId, rows);
  }

  // 계정·설정의 "다시 만나고 싶은 상대 수"가 쓴다: 전체 탭에 보이는 줄의 수.
  countFor(userId: string): Promise<number> {
    return this.repository.countAll(userId);
  }

  async update(
    userId: string,
    id: string,
    input: UpdateKeepEntryDto,
  ): Promise<KeepEntryModel> {
    const row = await this.requireOwned(userId, id);
    const patch: { availableFrom?: Date | null; hopeFee?: number | null } = {};
    if (input.hopeFee !== undefined) {
      if (input.hopeFee !== null) assertHopeFee(input.hopeFee);
      patch.hopeFee = input.hopeFee;
    }
    if (input.availableFrom !== undefined) {
      // 저장돼 있는 값과 같은 값은 지난 날짜여도 허용한다(앱이 희망 제작비만 바꾸며 그대로 다시 보낸다).
      patch.availableFrom =
        input.availableFrom === null
          ? null
          : parseAvailableFrom(
              input.availableFrom,
              kstDateString(this.clock.now()),
              [row.availableFrom ? dayString(row.availableFrom) : null],
            );
    }
    if (Object.keys(patch).length > 0) {
      await this.repository.updateValues(
        row.id,
        userId,
        patch,
        this.clock.now(),
      );
    }
    const fresh = await this.requireOwned(userId, id);
    return (await this.toModels(userId, [fresh]))[0];
  }

  // 재협업 인사 글. 글만 만들어 돌려주고 메시지는 보내지 않는다.
  // 닫힌 대화방(차단 등)은 409이고 횟수를 쓰지 않는다. 비용이 드는 글 만들기보다 먼저 하루 횟수를 확보해 동시 요청이 한도를 넘지 못하고,
  // 포트가 실패하면 확보한 횟수를 돌려준다(못 만든 시도가 횟수를 쓰지 않는다).
  async createGreeting(
    userId: string,
    id: string,
  ): Promise<ReconnectGreetingModel> {
    const row = await this.requireOwned(userId, id);
    const room = (await this.repository.rooms([row.collaborationId])).get(
      row.collaborationId,
    );
    if (!room || room.status === 'CLOSED') {
      throw new AppError('CONFLICT', '대화가 종료돼 메시지를 만들 수 없어요.');
    }
    const context = (
      await this.context.contextsFor(userId, [row.collaboration], {
        withNextStep: false,
      })
    ).get(row.collaborationId);
    if (!context) throw notFound();

    const now = this.clock.now();
    const today = kstDateString(now);
    const claimed = await this.repository.claimGreeting(
      userId,
      row.id,
      today,
      now,
      DAILY_GREETING_LIMIT,
    );
    if (!claimed) {
      throw new AppError('RATE_LIMITED', '오늘은 더 만들 수 없어요.');
    }
    let text: string;
    try {
      // 무산 사유는 입력으로 넘기지 않는다: 글에 섞여 상대에게 새지 않게 포트 모양에서 막혀 있다.
      const written = await this.port.generateGreeting({
        myName: context.myName,
        counterpartName: context.counterpart.name,
        outcome: row.kind,
        contextLabel: context.contextLabel,
      });
      text = Array.from(written.trim()).slice(0, GREETING_MAX_LENGTH).join('');
      if (text.length === 0) throw new Error('empty greeting');
    } catch (error) {
      this.logger.warn(
        `재협업 인사 글을 만들지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
      await this.repository
        .releaseGreeting(row.id, userId, today, now)
        .catch(() => undefined);
      throw new AppError(
        'CONFLICT',
        '메시지를 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.',
      );
    }
    return { conversationId: room.id, text };
  }

  // 내 줄. uuid 모양이 아니거나 남의 줄이면 없는 줄과 같게 404다.
  private async requireOwned(
    userId: string,
    id: string,
  ): Promise<KeepEntryWithCollaboration> {
    const row = UUID.test(id)
      ? await this.repository.findOwned(userId, id)
      : null;
    if (!row) throw notFound();
    return row;
  }

  private async toModels(
    userId: string,
    rows: KeepEntryWithCollaboration[],
  ): Promise<KeepEntryModel[]> {
    if (rows.length === 0) return [];
    const collaborationIds = rows.map((row) => row.collaborationId);
    const [retrospectives, contracts, rooms, contexts] = await Promise.all([
      this.repository.retrospectiveIds(userId, collaborationIds),
      this.repository.concludedContractIds(collaborationIds),
      this.repository.rooms(collaborationIds),
      this.context.contextsFor(
        userId,
        rows.map((row) => row.collaboration),
        { withNextStep: true },
      ),
    ]);
    const models: KeepEntryModel[] = [];
    for (const row of rows) {
      const room = rooms.get(row.collaborationId);
      const context = contexts.get(row.collaborationId);
      // 대화방이 없는 협업은 이 응답 모양(conversationId)에 담을 수 없다. 협업이 끝나는 줄에는 늘 방이 있어서 생기지 않는 일이다.
      if (!room || !context) {
        this.logger.warn(`보관함 줄의 대화방을 찾지 못했어요: ${row.id}`);
        continue;
      }
      const next = context.step ? nextStepFor(context.step) : null;
      models.push({
        id: row.id,
        collaborationId: row.collaborationId,
        kind: row.kind,
        dropReason: row.dropReason,
        hasRetrospective: retrospectives.has(row.collaborationId),
        wantAgain: row.wantAgain,
        counterpart: context.counterpart,
        contextLabel: context.contextLabel,
        availableFrom: row.availableFrom ? dayString(row.availableFrom) : null,
        hopeFee: row.hopeFee,
        endedAt: row.endedAt.toISOString(),
        hasContract: contracts.has(row.collaborationId),
        conversationId: room.id,
        canMakeGreeting: room.status !== 'CLOSED',
        nextAction: next,
      });
    }
    return models;
  }
}
