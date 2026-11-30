import { DynamicModule, Type } from '@nestjs/common';
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { ApiExcludeController } from '@nestjs/swagger';
import { IS_PUBLIC_KEY } from '../../core/auth/public.decorator';
import { AdminHeaderGuard } from './admin-header.guard';
import { AdminIpGuard } from './admin-ip.guard';
import { AdminSessionGuard } from './admin-session.guard';
import { AdminModule } from './admin.module';

// 로그인 전에 불리는 핸들러만 세션 가드 없이 IP 가드만 단다. 여기 없는 관리자 핸들러는 둘 다 달아야 한다.
// 새 로그인 전 경로를 만들면 이 목록을 고쳐야 하므로, 검토에서 눈에 띈다.
const PRE_LOGIN_HANDLERS = new Set([
  'AdminAuthController.login',
  'AdminAuthController.startSetup',
  'AdminAuthController.finishSetup',
]);

// register가 등록하는 컨트롤러를 import한 모듈까지 모두 모은다(뒤 작업이 하위 모듈로 나눠도 잡는다).
function controllersOf(module: DynamicModule): Type<unknown>[] {
  const found: Type<unknown>[] = [...(module.controllers ?? [])];
  for (const imported of module.imports ?? []) {
    if (imported && typeof imported === 'object' && 'module' in imported) {
      found.push(...controllersOf(imported));
    } else if (typeof imported === 'function') {
      const own = (Reflect.getMetadata('controllers', imported) ??
        []) as Type<unknown>[];
      found.push(...own);
    }
  }
  return found;
}

function handlersOf(controller: Type<unknown>): string[] {
  const proto = controller.prototype as Record<string, unknown>;
  return Object.getOwnPropertyNames(proto).filter(
    (name) =>
      name !== 'constructor' &&
      typeof proto[name] === 'function' &&
      Reflect.getMetadata(METHOD_METADATA, proto[name] as object) !==
        undefined &&
      Reflect.getMetadata(PATH_METADATA, proto[name] as object) !== undefined,
  );
}

// @nestjs/swagger는 상수 파일을 내보내지 않아(exports 맵) 키를 적고, 아래 첫 시험에서 데코레이터가 실제로 이 키를 쓰는지 확인한다.
const API_EXCLUDE_CONTROLLER = 'swagger/apiExcludeController';
const isExcluded = (controller: Type<unknown>): boolean => {
  const value: unknown = Reflect.getMetadata(
    API_EXCLUDE_CONTROLLER,
    controller,
  );
  return Array.isArray(value) ? value[0] === true : value === true;
};

const guardsOf = (target: object): unknown[] =>
  (Reflect.getMetadata(GUARDS_METADATA, target) ?? []) as unknown[];

describe('AdminModule', () => {
  const on = AdminModule.register({ ADMIN_WEB_ENABLED: 'on' });

  it('every public admin handler also has the operator guards', () => {
    @ApiExcludeController()
    class Probe {}
    expect(isExcluded(Probe)).toBe(true);

    const controllers = controllersOf(on);
    expect(controllers.length).toBeGreaterThan(0);
    const problems: string[] = [];
    let handlerCount = 0;
    for (const controller of controllers) {
      if (!isExcluded(controller)) {
        problems.push(`${controller.name}: @ApiExcludeController() 없음`);
      }
      const proto = controller.prototype as Record<string, object>;
      for (const name of handlersOf(controller)) {
        handlerCount += 1;
        const handler = proto[name];
        const key = `${controller.name}.${name}`;
        const isPublic: unknown =
          Reflect.getMetadata(IS_PUBLIC_KEY, handler) ??
          Reflect.getMetadata(IS_PUBLIC_KEY, controller);
        // Nest는 클래스 가드 다음에 핸들러 가드를 돈다. 그 순서 그대로 본다.
        const guards = [...guardsOf(controller), ...guardsOf(handler)];
        const ip = guards.indexOf(AdminIpGuard);
        const session = guards.indexOf(AdminSessionGuard);
        // 관리자 경로는 모두 앱 인증을 건너뛰고 운영자 가드로만 막는다.
        if (isPublic !== true) problems.push(`${key}: @Public() 없음`);
        if (ip === -1) problems.push(`${key}: AdminIpGuard 없음`);
        if (PRE_LOGIN_HANDLERS.has(key)) {
          // 로그인 전 POST는 세션 대신 X-Cora-Admin 헤더 가드를 IP 가드 뒤에 단다(로그인 CSRF 막기).
          const header = guards.indexOf(AdminHeaderGuard);
          if (header === -1) problems.push(`${key}: AdminHeaderGuard 없음`);
          else if (ip > header) {
            problems.push(`${key}: AdminIpGuard가 AdminHeaderGuard보다 뒤`);
          }
          continue;
        }
        if (session === -1) problems.push(`${key}: AdminSessionGuard 없음`);
        else if (ip > session) {
          problems.push(`${key}: AdminIpGuard가 AdminSessionGuard보다 뒤`);
        }
      }
    }
    expect(problems).toEqual([]);
    // 로그인 전 목록에 적힌 핸들러가 실제로 있어야 한다(이름이 바뀌어 목록이 헛돌지 않게).
    const all = controllers.flatMap((c) =>
      handlersOf(c).map((name) => `${c.name}.${name}`),
    );
    for (const key of PRE_LOGIN_HANDLERS) expect(all).toContain(key);
    expect(handlerCount).toBeGreaterThanOrEqual(5);
  });

  it('registers no controllers when the admin web is off or unset', () => {
    expect(controllersOf(AdminModule.register({}))).toEqual([]);
    expect(
      controllersOf(AdminModule.register({ ADMIN_WEB_ENABLED: 'off' })),
    ).toEqual([]);
    expect(
      controllersOf(AdminModule.register({ ADMIN_WEB_ENABLED: '' })),
    ).toEqual([]);
  });

  it('refuses to build with a malformed address list or an empty one in production', () => {
    expect(() =>
      AdminModule.register({
        ADMIN_WEB_ENABLED: 'on',
        ADMIN_WEB_ALLOWED_IPS: '10.0.0.0/33',
      }),
    ).toThrow(/ADMIN_WEB_ALLOWED_IPS/);
    expect(() =>
      AdminModule.register({
        NODE_ENV: 'production',
        ADMIN_WEB_ENABLED: 'on',
        ADMIN_WEB_ALLOWED_IPS: '',
      }),
    ).toThrow(/ADMIN_WEB_ALLOWED_IPS/);
    // 꺼져 있으면 목록을 보지 않는다.
    expect(() =>
      AdminModule.register({
        NODE_ENV: 'production',
        ADMIN_WEB_ALLOWED_IPS: 'nonsense',
      }),
    ).not.toThrow();
  });
});
