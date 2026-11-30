import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { Public } from '../../core/auth/public.decorator';
import { RATE_LIMIT_IP } from '../../core/common/rate-limit/rate-limit';
import { AdminHeaderGuard } from './admin-header.guard';
import { AdminIpGuard } from './admin-ip.guard';
import {
  AdminSessionGuard,
  CurrentAdminSession,
  CurrentOperator,
} from './admin-session.guard';
import { clearedSessionCookie, sessionCookie } from './cookies';
import { LoginDto } from './dto/login.dto';
import { MeModel } from './dto/me.model';
import { SetupFinishDto } from './dto/setup-finish.dto';
import { SetupStartDto } from './dto/setup-start.dto';
import type { AdminOperator, LiveSession } from './operator-auth.service';
import { OperatorAuthService } from './operator-auth.service';

// 로그인·설정은 IP당 분당 10회(설계 3.2, Ruling A8). 세 경로가 한 통을 같이 쓰고, 앱 API 요청과는 따로 센다.
// 기본 키(`ip:<IP>`)를 쓰면 같은 IP(학교·사무실)의 앱 요청이 이 10회를 먼저 써 버려 로그인이 막힐 수 있다.
const ADMIN_AUTH_LIMIT = {
  [RATE_LIMIT_IP]: {
    limit: 10,
    ttl: 60_000,
    generateKey: (_context: unknown, tracker: string, name: string) =>
      `${name}:admin-auth:${tracker}`,
  },
};

// 관리자 웹 로그인·처음 설정·로그아웃·나(설계 3.2~3.4).
// 앱 사용자 인증(Supabase)을 건너뛰고(@Public) 운영자 가드로 막는다. 로그인·설정은 IP 가드 + X-Cora-Admin 헤더 가드,
// 나머지는 IP 가드 + 세션 가드(헤더·Origin 포함).
// OpenAPI·생성 클라이언트에 넣지 않는다(설계 R16).
@ApiExcludeController()
@Public()
@UseGuards(AdminIpGuard)
@Controller('admin/api')
export class AdminAuthController {
  constructor(private readonly auth: OperatorAuthService) {}

  // 쿠키는 개발에서도 항상 Secure다(Ruling A3).
  @Throttle(ADMIN_AUTH_LIMIT)
  @UseGuards(AdminHeaderGuard)
  @Post('session')
  @HttpCode(204)
  async login(
    @Body() body: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const { token, maxAgeSec } = await this.auth.login(body, req.ip ?? '');
    res.setHeader(
      'Set-Cookie',
      sessionCookie(token, { secure: true, maxAgeSec }),
    );
  }

  @UseGuards(AdminSessionGuard)
  @Delete('session')
  @HttpCode(204)
  async logout(
    @CurrentAdminSession() session: LiveSession,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logout(session);
    res.setHeader('Set-Cookie', clearedSessionCookie());
  }

  @UseGuards(AdminSessionGuard)
  @Get('me')
  me(@CurrentOperator() operator: AdminOperator): MeModel {
    return {
      login: operator.login,
      displayName: operator.displayName,
      role: operator.role,
    };
  }

  // TOTP 비밀값이 응답에 나오는 유일한 곳이다(이때 한 번만).
  @Throttle(ADMIN_AUTH_LIMIT)
  @UseGuards(AdminHeaderGuard)
  @Post('setup/start')
  @HttpCode(200)
  startSetup(
    @Body() body: SetupStartDto,
  ): Promise<{ totpSecret: string; otpauthUri: string }> {
    return this.auth.startSetup(body.login, body.setupCode);
  }

  // 세션을 만들지 않는다. 운영자는 설정을 마친 뒤 로그인 화면에서 다시 들어온다.
  @Throttle(ADMIN_AUTH_LIMIT)
  @UseGuards(AdminHeaderGuard)
  @Post('setup/finish')
  @HttpCode(204)
  async finishSetup(@Body() body: SetupFinishDto): Promise<void> {
    await this.auth.finishSetup(
      body.login,
      body.setupCode,
      body.password,
      body.code,
    );
  }
}
