import { FakeHttpFetch } from '../../../../test/support/fake-http-fetch';
import {
  authAdminContract,
  type AuthAdminHarness,
} from '../../../../test/support/port-contracts/auth-admin.contract';
import { ExternalServiceError } from '../http/external-service-error';
import { SupabaseAuthAdminAdapter } from './supabase-auth-admin.adapter';

const URL_BASE = 'https://example.supabase.co';
const KEY = 'test-service-role-key-not-real';
const USER = '11111111-1111-4111-8111-111111111111';

const adapterWith = (http: FakeHttpFetch) =>
  new SupabaseAuthAdminAdapter({
    supabaseUrl: URL_BASE,
    serviceRoleKey: KEY,
    http: http.fetch,
  });

// 실제 Supabase로 나가지 않는다. 가짜 서버가 처음 지우면 200, 이미 지웠거나 없으면 404를 돌려준다.
function authServer(): { http: FakeHttpFetch; deleted: Set<string> } {
  const http = new FakeHttpFetch();
  const deleted = new Set<string>();
  const known = new Set<string>([USER]);
  http.on('DELETE', `${URL_BASE}/auth/v1/admin/users/`, (req) => {
    const id = req.url.split('/').pop() as string;
    if (known.has(id) && !deleted.has(id)) {
      deleted.add(id);
      return new Response('{}', { status: 200 });
    }
    return new Response('{"msg":"User not found"}', { status: 404 });
  });
  return { http, deleted };
}

describe('SupabaseAuthAdminAdapter', () => {
  describe('port contract', () => {
    authAdminContract(() => {
      const { http, deleted } = authServer();
      const harness: AuthAdminHarness = {
        port: adapterWith(http),
        isDeleted: (id) => Promise.resolve(deleted.has(id)),
      };
      return Promise.resolve(harness);
    });
  });

  it('sends DELETE with the service key in apikey and Authorization and no body', async () => {
    const { http } = authServer();

    await adapterWith(http).deleteUser(USER);

    expect(http.requests).toHaveLength(1);
    const [req] = http.requests;
    expect(req.method).toBe('DELETE');
    expect(req.url).toBe(`${URL_BASE}/auth/v1/admin/users/${USER}`);
    expect(req.headers.apikey).toBe(KEY);
    expect(req.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(req.body).toBeUndefined();
  });

  it('never sends a request for an id that is not a uuid', async () => {
    const { http } = authServer();

    await expect(
      adapterWith(http).deleteUser('../../admin/users'),
    ).rejects.toMatchObject({ kind: 'REJECTED' });

    expect(http.requests).toHaveLength(0);
  });

  it('refuses to call without a service key', async () => {
    const { http } = authServer();
    const adapter = new SupabaseAuthAdminAdapter({
      supabaseUrl: URL_BASE,
      serviceRoleKey: '',
      http: http.fetch,
    });

    await expect(adapter.deleteUser(USER)).rejects.toBeInstanceOf(
      ExternalServiceError,
    );
    expect(http.requests).toHaveLength(0);
  });

  it.each([
    [401, 'REJECTED'],
    [403, 'REJECTED'],
    [500, 'UNAVAILABLE'],
    [503, 'UNAVAILABLE'],
  ])(
    'maps status %i to %s without leaking the body or key',
    async (status, kind) => {
      const http = new FakeHttpFetch().on(
        'DELETE',
        URL_BASE,
        () => new Response(`secret ${KEY} 010-0000-0001`, { status }),
      );

      const error = await adapterWith(http)
        .deleteUser(USER)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ExternalServiceError);
      expect(error).toMatchObject({ kind, status });
      expect((error as Error).message).toBe(`auth-admin ${kind} ${status}`);
      expect((error as Error).message).not.toContain(KEY);
    },
  );

  it('reports a network failure as UNAVAILABLE', async () => {
    const http = new FakeHttpFetch().on('DELETE', URL_BASE, () => {
      throw new TypeError('fetch failed');
    });

    await expect(adapterWith(http).deleteUser(USER)).rejects.toMatchObject({
      service: 'auth-admin',
      kind: 'UNAVAILABLE',
    });
  });
});
