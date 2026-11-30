import { Injectable } from '@nestjs/common';
import { Collaboration, Retrospective } from '@prisma/client';
import { Clock } from '../../core/common/clock';
import { AppError } from '../../core/common/errors/app-error';
import { kstDateString } from '../../core/common/kst';
import { CollaborationsRepository } from '../collaborations/collaborations.repository';
import { NewProposalTargetModel } from '../keep/dto/next-step.model';
import { KeepContextService } from '../keep/keep-context.service';
import { newProposalFor } from '../keep/keep-rules';
import {
  assertHopeFee,
  dayString,
  parseAvailableFrom,
} from '../keep/keep-values';
import { SaveRetrospectiveDto } from './dto/save-retrospective.dto';
import { RetrospectiveModel } from './dto/retrospective.model';
import { checkChips } from './retro-chips';
import { RetrospectivesRepository } from './retrospectives.repository';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 나만 보는 회고. 협업이 정산까지 끝난 뒤에 당사자가 남기고, 다음에 가능한 날과 희망 제작비는 내 보관함 줄을 덮어쓴다.
// 상대에게 가는 응답 모델에는 회고 칸이 없다. 남의 회고나 당사자가 아닌 사람의 요청은 존재를 드러내지 않고 404다.
@Injectable()
export class RetrospectivesService {
  constructor(
    private readonly retrospectives: RetrospectivesRepository,
    private readonly collaborations: CollaborationsRepository,
    private readonly context: KeepContextService,
    private readonly clock: Clock,
  ) {}

  async getMine(userId: string, collaborationId: string) {
    const collaboration = await this.requireParty(userId, collaborationId);
    const row = await this.retrospectives.findMine(collaboration.id, userId);
    if (!row) throw new AppError('NOT_FOUND', '회고를 찾을 수 없어요.');
    return this.toModel(userId, collaboration, row);
  }

  async save(
    userId: string,
    collaborationId: string,
    input: SaveRetrospectiveDto,
  ): Promise<RetrospectiveModel> {
    const collaboration = await this.requireParty(userId, collaborationId);
    if (collaboration.stage !== 'SETTLED') {
      throw new AppError('CONFLICT', '정산이 끝난 뒤에 회고를 남길 수 있어요.');
    }
    const chips = checkChips(
      collaboration.creatorId === userId ? 'CREATOR' : 'COMMISSIONER',
      input.goodPoints,
      input.changePoints,
    );
    if (!chips.ok) {
      throw new AppError('VALIDATION_FAILED', '고를 수 없는 항목이 있어요.');
    }
    if (input.nextHopeFee != null) assertHopeFee(input.nextHopeFee);
    let nextAvailableFrom: Date | null = null;
    if (input.nextAvailableFrom != null) {
      // 내가 이미 저장한 값(회고, 보관함 줄)과 같은 날짜는 지난 날이어도 다시 보낼 수 있다.
      const [mine, entry] = await Promise.all([
        this.retrospectives.findMine(collaboration.id, userId),
        this.retrospectives.findMyKeepEntry(collaboration.id, userId),
      ]);
      nextAvailableFrom = parseAvailableFrom(
        input.nextAvailableFrom,
        kstDateString(this.clock.now()),
        [mine?.nextAvailableFrom, entry?.availableFrom].map((date) =>
          date ? dayString(date) : null,
        ),
      );
    }
    const row = await this.retrospectives.save({
      collaborationId: collaboration.id,
      authorId: userId,
      values: {
        goodPoints: chips.good,
        changePoints: chips.change,
        nextAvailableFrom,
        nextHopeFee: input.nextHopeFee ?? null,
        wantAgain: input.wantAgain,
      },
      now: this.clock.now(),
    });
    return this.toModel(userId, collaboration, row);
  }

  // 당사자가 아니면 없는 협업과 같게 404다.
  private async requireParty(
    userId: string,
    collaborationId: string,
  ): Promise<Collaboration> {
    const collaboration = UUID.test(collaborationId)
      ? await this.collaborations.findById(collaborationId)
      : null;
    if (
      !collaboration ||
      (collaboration.commissionerId !== userId &&
        collaboration.creatorId !== userId)
    ) {
      throw new AppError('NOT_FOUND', '협업을 찾을 수 없어요.');
    }
    return collaboration;
  }

  private async toModel(
    userId: string,
    collaboration: Collaboration,
    row: Retrospective,
  ): Promise<RetrospectiveModel> {
    const contexts = await this.context.contextsFor(userId, [collaboration], {
      withNextStep: true,
    });
    const context = contexts.get(collaboration.id);
    const newProposal: NewProposalTargetModel | null = context?.step
      ? newProposalFor(context.step)
      : null;
    return {
      collaborationId: collaboration.id,
      counterpartName: context?.counterpart.name ?? '',
      goodPoints: row.goodPoints,
      changePoints: row.changePoints,
      nextAvailableFrom: row.nextAvailableFrom
        ? dayString(row.nextAvailableFrom)
        : null,
      nextHopeFee: row.nextHopeFee,
      wantAgain: row.wantAgain,
      updatedAt: row.updatedAt.toISOString(),
      newProposal,
    };
  }
}
