import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '../../core/auth/public.decorator';
import { AdminCommandsService } from './admin-commands.service';
import { AdminIpGuard } from './admin-ip.guard';
import { AdminSessionGuard, CurrentOperator } from './admin-session.guard';
import type { AdminOperator } from './admin-session.guard';
import { CommandResultModel } from './dto/command-result.model';
import { CommandSpecModel } from './dto/command-spec.model';
import { RunCommandDto } from './dto/run-command.dto';

// 관리자 웹의 운영 명령(설계 3.7~3.9). 앱 사용자 인증을 건너뛰고(@Public) IP 가드 → 세션 가드 순서로 막는다.
// POST는 세션 가드가 X-Cora-Admin: 1과 같은 출처 Origin을 요구한다. 역할·확인 코드는 서비스가 명령마다 본다.
// OpenAPI에서 뺀다(설계 R16). Cache-Control: no-store는 AdminIpGuard가 붙인다.
@ApiExcludeController()
@Public()
@UseGuards(AdminIpGuard, AdminSessionGuard)
@Controller('admin/api')
export class AdminCommandsController {
  constructor(private readonly commands: AdminCommandsService) {}

  @Get('commands')
  list(@CurrentOperator() operator: AdminOperator): CommandSpecModel[] {
    return this.commands.list(operator);
  }

  // 규칙이 거절한 명령도 200(exitCode 1)이다. 요청 자체가 틀렸을 때만 4xx다.
  @Post('commands/:name')
  @HttpCode(200)
  run(
    @Param('name') name: string,
    @Body() body: RunCommandDto,
    @CurrentOperator() operator: AdminOperator,
  ): Promise<CommandResultModel> {
    return this.commands.runFromCommandsEndpoint(operator, name, body);
  }
}
