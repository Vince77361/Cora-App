import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Public } from '../../core/auth/public.decorator';
import { AppError } from '../../core/common/errors/app-error';
import { ConsentGuard } from './consent.guard';
import { ConsentsService } from './consents.service';

class FakeConsents {
  satisfied = false;
  asked = 0;
  isSatisfied(): Promise<boolean> {
    this.asked += 1;
    return Promise.resolve(this.satisfied);
  }
}

@Public()
class PublicController {
  handler(): void {}
}
class PrivateController {
  handler(): void {}
}

function contextFor(
  controller: { new (): object; prototype: object },
  request: {
    method: string;
    route?: { path: string };
    user?: { userId: string };
  },
): ExecutionContext {
  return {
    getHandler: () => () => undefined,
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('ConsentGuard', () => {
  let consents: FakeConsents;
  let guard: ConsentGuard;
  const user = { userId: 'u1' };

  beforeEach(() => {
    consents = new FakeConsents();
    guard = new ConsentGuard(
      new Reflector(),
      consents as unknown as ConsentsService,
    );
  });

  const run = (method: string, path: string | undefined) =>
    guard.canActivate(
      contextFor(PrivateController, {
        method,
        route: path === undefined ? undefined : { path },
        user,
      }),
    );

  it('lets the allow-listed routes through before consent without asking', async () => {
    for (const [method, path] of [
      ['GET', '/me'],
      ['POST', '/me/consents'],
      ['GET', '/config'],
      ['DELETE', '/devices/:token'],
      ['DELETE', '/devices/:id'],
      ['DELETE', '/me'],
    ]) {
      await expect(run(method, path)).resolves.toBe(true);
    }
    expect(consents.asked).toBe(0);
  });

  it('blocks every other route before consent with CONSENT_REQUIRED', async () => {
    for (const [method, path] of [
      ['PATCH', '/me'],
      ['PATCH', '/me/role'],
      ['POST', '/me'],
      ['GET', '/me/consents'],
      ['GET', '/devices/:token'],
      ['POST', '/devices'],
      ['DELETE', '/devices'],
      ['DELETE', '/devices/:token/extra'],
      ['GET', '/me/settings'],
      ['POST', '/config'],
    ]) {
      await expect(run(method, path)).rejects.toMatchObject({
        code: 'FORBIDDEN',
        details: { reason: 'CONSENT_REQUIRED' },
      });
    }
  });

  it('blocks a request whose route is unknown', async () => {
    await expect(run('GET', undefined)).rejects.toBeInstanceOf(AppError);
  });

  it('lets every route through after consent', async () => {
    consents.satisfied = true;
    await expect(run('PATCH', '/me/role')).resolves.toBe(true);
  });

  it('skips public routes without needing a user', async () => {
    await expect(
      guard.canActivate(contextFor(PublicController, { method: 'GET' })),
    ).resolves.toBe(true);
  });

  it('stops loudly when it runs before the auth guard', async () => {
    await expect(
      guard.canActivate(
        contextFor(PrivateController, { method: 'GET', route: { path: '/x' } }),
      ),
    ).rejects.toThrow('AuthGuard');
  });
});
