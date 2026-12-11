import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppError } from '../common/errors/app-error';
import { AuthGuard } from './auth.guard';
import { DeletedUserGate } from './deleted-user.gate';
import { SuspendedUserGate } from './suspended-user.gate';
import { TokenVerifier } from './token-verifier';

const USER = '11111111-1111-4111-8111-111111111111';

function contextFor(method: string, route: string): ExecutionContext {
  const request = {
    method,
    route: { path: route },
    headers: { authorization: 'Bearer good-token' },
  };
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

function guardFor(state: { deleted?: boolean; suspended?: boolean }) {
  const reflector = {
    getAllAndOverride: () => false,
  } as unknown as Reflector;
  const verifier = {
    verify: () => Promise.resolve({ userId: USER, expiresAt: new Date() }),
  } as unknown as TokenVerifier;
  const deleted = {
    isDeleted: () => Promise.resolve(state.deleted === true),
  } as unknown as DeletedUserGate;
  const suspended = {
    isSuspended: () => Promise.resolve(state.suspended === true),
  } as unknown as SuspendedUserGate;
  return new AuthGuard(reflector, verifier, deleted, suspended);
}

describe('AuthGuard suspension', () => {
  it('lets an active user through and fills the request user', async () => {
    const context = contextFor('GET', '/me');
    await expect(guardFor({}).canActivate(context)).resolves.toBe(true);
    const request = context.switchToHttp().getRequest<{ user?: unknown }>();
    expect(request.user).toEqual({ userId: USER });
  });

  it.each([
    ['GET', '/me'],
    ['GET', '/offers'],
    ['POST', '/offers/:id/accept'],
    ['PATCH', '/me/role'],
    ['PUT', '/stores/me'],
    ['GET', '/devices/:token'],
  ])(
    'answers 403 ACCOUNT_SUSPENDED to a suspended user on %s %s',
    async (method, route) => {
      const error = await guardFor({ suspended: true })
        .canActivate(contextFor(method, route))
        .then(() => null)
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(AppError);
      expect(error).toMatchObject({
        code: 'FORBIDDEN',
        details: { reason: 'ACCOUNT_SUSPENDED' },
      });
    },
  );

  it.each([
    ['DELETE', '/devices/:token'],
    ['DELETE', '/devices/:id/'],
    ['DELETE', '/me'],
  ])(
    'keeps %s %s open for a suspended user (sign out and withdrawal)',
    async (method, route) => {
      await expect(
        guardFor({ suspended: true }).canActivate(contextFor(method, route)),
      ).resolves.toBe(true);
    },
  );

  it('keeps answering 401 to a deleted user, before the suspension check', async () => {
    const error = await guardFor({ deleted: true, suspended: true })
      .canActivate(contextFor('GET', '/me'))
      .then(() => null)
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('does not let a request with no matched route slip through the open list', async () => {
    const context = {
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'DELETE',
          headers: { authorization: 'Bearer good-token' },
        }),
      }),
    } as unknown as ExecutionContext;
    await expect(
      guardFor({ suspended: true }).canActivate(context),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
