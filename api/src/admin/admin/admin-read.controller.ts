import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '../../core/auth/public.decorator';
import { AdminIpGuard } from './admin-ip.guard';
import { AdminSessionGuard, CurrentOperator } from './admin-session.guard';
import type { AdminOperator } from './admin-session.guard';
import { AdminReadService } from './admin-read.service';
import { AuditPageModel } from './dto/audit-row.model';
import { CollaborationDetailModel } from './dto/collaboration-detail.model';
import { CollaborationPageModel } from './dto/collaboration-row.model';
import {
  AuditListQueryDto,
  CollaborationListQueryDto,
  ReportListQueryDto,
} from './dto/list-query.dto';
import { ReportPageModel } from './dto/report-row.model';
import { TodoModel } from './dto/todo.model';

// 관리자 웹 읽기 화면(설계 4장 W3~W6·W8). 모든 역할(VIEWER 이상)이 읽는다. 신고자 글만 서비스가 역할로 거른다.
// 앱 사용자 인증을 건너뛰고(@Public) IP 가드 → 세션 가드 순서로 막는다. OpenAPI에서 뺀다(설계 R16).
// Cache-Control: no-store는 AdminIpGuard가 붙인다.
@ApiExcludeController()
@Public()
@UseGuards(AdminIpGuard, AdminSessionGuard)
@Controller('admin/api')
export class AdminReadController {
  constructor(private readonly read: AdminReadService) {}

  @Get('todo')
  todo(@CurrentOperator() operator: AdminOperator): Promise<TodoModel> {
    return this.read.todo(operator);
  }

  @Get('collaborations')
  collaborations(
    @Query() query: CollaborationListQueryDto,
  ): Promise<CollaborationPageModel> {
    return this.read.collaborations(query);
  }

  @Get('collaborations/:id')
  collaboration(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentOperator() operator: AdminOperator,
  ): Promise<CollaborationDetailModel> {
    return this.read.collaboration(id, operator);
  }

  @Get('reports')
  reports(
    @Query() query: ReportListQueryDto,
    @CurrentOperator() operator: AdminOperator,
  ): Promise<ReportPageModel> {
    return this.read.reports(query, operator);
  }

  @Get('audit-logs')
  auditLogs(@Query() query: AuditListQueryDto): Promise<AuditPageModel> {
    return this.read.auditLogs(query);
  }
}
