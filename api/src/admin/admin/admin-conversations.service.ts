import { Injectable } from '@nestjs/common';
import { AppError } from '../../core/common/errors/app-error';
import { securityLog } from '../../core/common/logging/security-log';
import {
  AdminCommandsService,
  assertRoleCanRun,
} from './admin-commands.service';
import { AdminReadRepository } from './admin-read.repository';
import type { AdminOperator } from './admin-session.guard';
import { CommandResultModel } from './dto/command-result.model';

export const MEDIATE_DENIED_MESSAGE = '신고나 분쟁이 있는 대화만 볼 수 있어요.';
// post-note가 열린 방이 아니라 거절할 때의 문구(OpsService.postNote와 같은 글). 이 경우만 409로 바꾼다(설계 6.2).
export const ROOM_NOT_OPEN_MESSAGE =
  '지금은 이 대화방에 메시지를 보낼 수 없어요.';
// 대화 보기는 GET이라 사유를 받지 않는다(주소에 사유를 싣지 않는다). show-conversation은 감사 기록에 사유가 필요해
// 이 고정 문구를 쓴다. 누가 언제 어느 방을 열었는지는 감사 기록의 operator_id·시각·detail에 남는다.
export const CONVERSATION_READ_REASON =
  '관리자 웹 대화 보기(신고·멈춤·이의가 있는 방)';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 관리자 웹의 대화 보기(show-conversation)와 운영팀 메시지(post-note)(설계 6장 W7, R13).
// 순서가 규칙이다: 역할 → 열람 조건 → Task 7의 명령 경로(AdminCommandsService.run).
// 역할을 먼저 봐야 VIEWER가 응답 차이로 방에 신고·분쟁이 있는지 알 수 없다. 형식이 틀린 id·없는 방도 조건이 거짓인 방과 같은 403이다.
@Injectable()
export class AdminConversationsService {
  constructor(
    private readonly repository: AdminReadRepository,
    private readonly commands: AdminCommandsService,
  ) {}

  async read(
    operator: AdminOperator,
    conversationId: string,
    limit: number | undefined,
  ): Promise<CommandResultModel> {
    await this.assertCanMediate(operator, 'show-conversation', conversationId);
    return this.commands.run(operator, 'show-conversation', {
      values: {
        conversation: conversationId,
        ...(limit === undefined ? {} : { limit }),
      },
      reason: CONVERSATION_READ_REASON,
    });
  }

  async postNote(
    operator: AdminOperator,
    conversationId: string,
    input: { text: string; reason: string },
  ): Promise<CommandResultModel> {
    await this.assertCanMediate(operator, 'post-note', conversationId);
    const result = await this.commands.run(operator, 'post-note', {
      values: { conversation: conversationId, text: input.text },
      reason: input.reason,
    });
    // 방 상태 때문에 보낼 수 없는 것은 요청과 지금 상태가 부딪힌 것이라 409로 알린다. 다른 규칙 거절은 명령 경로처럼 200 + exitCode 1이다.
    if (result.exitCode === 1 && result.lines[0] === ROOM_NOT_OPEN_MESSAGE) {
      throw new AppError('CONFLICT', ROOM_NOT_OPEN_MESSAGE);
    }
    return result;
  }

  private async assertCanMediate(
    operator: AdminOperator,
    command: string,
    conversationId: string,
  ): Promise<void> {
    assertRoleCanRun(operator, command);
    if (
      UUID.test(conversationId) &&
      (await this.repository.canMediate(conversationId))
    ) {
      return;
    }
    securityLog('ADMIN_DENIED', {
      userId: operator.id,
      result: 'DENIED',
      reason: 'MEDIATE',
    });
    throw new AppError('FORBIDDEN', MEDIATE_DENIED_MESSAGE);
  }
}
