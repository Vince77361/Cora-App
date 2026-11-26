import {
  DynamicModule,
  Inject,
  MiddlewareConsumer,
  Module,
  NestModule,
  Optional,
  Type,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NextFunction, Request, Response } from 'express';
import { SecretBox } from '../common/crypto/secret-box';
import { Env } from '../config/env';
import { AdminAuthController } from './admin-auth.controller';
import { parseAllowedIps } from './admin-ip';
import { ADMIN_ALLOWED_IPS, AdminIpGuard } from './admin-ip.guard';
import { AdminSessionGuard } from './admin-session.guard';
import { OperatorAccountsModule } from './operator-accounts.module';
import { ADMIN_TOTP_BOX, OperatorAuthService } from './operator-auth.service';

// 관리자 웹 컨트롤러 전부. 뒤 작업(admin-read·admin-commands·admin-conversations)도 여기에 더한다.
// 모두 @ApiExcludeController() + @Public() + AdminIpGuard(+ 로그인 뒤 경로는 AdminSessionGuard)를 달아야 하고,
// admin.module.spec.ts가 메타데이터를 훑어 빠진 것이 있으면 실패한다.
export const ADMIN_CONTROLLERS: Type<unknown>[] = [AdminAuthController];

// register는 모듈을 정의하는 시점(AppModule import)에 불리므로 검증 전 process.env를 받는다.
export interface AdminWebEnv {
  NODE_ENV?: string;
  ADMIN_WEB_ENABLED?: string;
  ADMIN_WEB_ALLOWED_IPS?: string;
}

// 기본은 꺼짐이다. 정확히 'on'일 때만 연다(그 밖의 값은 loadEnv가 시작할 때 거부한다).
export function adminWebEnabled(env: AdminWebEnv): boolean {
  return env.ADMIN_WEB_ENABLED === 'on';
}

const ADMIN_WEB_ON = Symbol('ADMIN_WEB_ON');

// 운영자 화면 응답(오류 포함)이 브라우저·프록시 캐시에 남지 않게 한다(설계 3.6).
// 가드가 던진 401·403·404에도 붙어야 해서 인터셉터가 아니라 미들웨어다(미들웨어는 가드보다 먼저 돈다).
function noStore(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store');
  next();
}

// 켜졌는데 TOTP 봉인 키가 없으면 첫 설정에서야 500으로 드러난다. 시작할 때 거부해 설정 실수를 바로 알린다(설계 R11).
function adminTotpBox(config: ConfigService<Env, true>): SecretBox {
  const box = new SecretBox(config.get('ADMIN_TOTP_KEY', { infer: true }));
  if (!box.isConfigured()) {
    throw new Error(
      'ADMIN_TOTP_KEY가 없거나 올바르지 않아 관리자 웹을 켤 수 없어요. 32바이트를 base64로 인코딩한 값을 넣어 주세요.',
    );
  }
  return box;
}

// ADMIN_WEB_ENABLED=on일 때만 관리자 API를 등록한다. 꺼져 있으면 라우트 자체가 없어 /admin 아래가 모두 404다
// (가드로 막는 것이 아니다. PaymentsDevModule과 같은 방식).
@Module({})
export class AdminModule implements NestModule {
  constructor(
    @Optional() @Inject(ADMIN_WEB_ON) private readonly enabled?: boolean,
  ) {}

  static register(env: AdminWebEnv): DynamicModule {
    if (!adminWebEnabled(env)) return { module: AdminModule };
    // loadEnv는 목록 형식을 보지 않는다. 여기서 해석해 틀린 목록(운영의 빈 목록 포함)이면 시작을 거부한다.
    const allowedIps = parseAllowedIps(env.ADMIN_WEB_ALLOWED_IPS, {
      production: env.NODE_ENV === 'production',
    });
    return {
      module: AdminModule,
      imports: [OperatorAccountsModule],
      controllers: [...ADMIN_CONTROLLERS],
      providers: [
        { provide: ADMIN_WEB_ON, useValue: true },
        { provide: ADMIN_ALLOWED_IPS, useValue: allowedIps },
        {
          provide: ADMIN_TOTP_BOX,
          inject: [ConfigService],
          useFactory: adminTotpBox,
        },
        OperatorAuthService,
        AdminIpGuard,
        AdminSessionGuard,
      ],
    };
  }

  // 꺼져 있으면 미들웨어도 걸지 않는다(컨트롤러 클래스로 경로를 걸면 없는 경로에도 붙기 때문).
  configure(consumer: MiddlewareConsumer): void {
    if (this.enabled === true) {
      consumer.apply(noStore).forRoutes(...ADMIN_CONTROLLERS);
    }
  }
}
