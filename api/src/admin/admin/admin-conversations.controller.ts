import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '../../core/auth/public.decorator';
import { AdminConversationsService } from './admin-conversations.service';
import { AdminIpGuard } from './admin-ip.guard';
import { AdminSessionGuard, CurrentOperator } from './admin-session.guard';
import type { AdminOperator } from './admin-session.guard';
import { CommandResultModel } from './dto/command-result.model';
import { ConversationReadQueryDto, PostNoteDto } from './dto/conversation.dto';

// 관리자 웹의 대화 보기(W7)와 운영팀 메시지(설계 6장). 신고·멈춤·이의가 있는 방만 연다(R13).
// 앱 사용자 인증을 건너뛰고(@Public) IP 가드 → 세션 가드 순서로 막는다. POST는 세션 가드가 X-Cora-Admin: 1과 같은 출처 Origin을 요구한다.
// id는 ParseUUIDPipe로 거르지 않는다: 형식 오류 400이 역할 403보다 먼저 나가지 않게 서비스가 역할을 본 뒤 같은 403으로 답한다.
// OpenAPI에서 뺀다(설계 R16). Cache-Control: no-store는 AdminIpGuard가 붙인다.
@ApiExcludeController()
@Public()
@UseGuards(AdminIpGuard, AdminSessionGuard)
@Controller('admin/api/conversations')
export class AdminConversationsController {
  constructor(private readonly conversations: AdminConversationsService) {}

  // 열 때마다 show-conversation이 감사 기록에 한 줄을 남긴다.
  @Get(':id')
  read(
    @Param('id') id: string,
    @Query() query: ConversationReadQueryDto,
    @CurrentOperator() operator: AdminOperator,
  ): Promise<CommandResultModel> {
    return this.conversations.read(operator, id, query.limit);
  }

  // 방이 열려 있지 않으면 409다. 그 밖의 규칙 거절은 200 + exitCode 1(명령 경로와 같다).
  @Post(':id/notes')
  @HttpCode(200)
  postNote(
    @Param('id') id: string,
    @Body() body: PostNoteDto,
    @CurrentOperator() operator: AdminOperator,
  ): Promise<CommandResultModel> {
    return this.conversations.postNote(operator, id, body);
  }
}
