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

const notFound = () =>
  new Response(
    '{"code":404,"error_code":"user_not_found","msg":"User not found"}',
    { status: 404 },
  );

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
    return notFound();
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

  describe('404 handling', () => {
    const respond = (response: () => Response) =>
      new FakeHttpFetch().on('DELETE', URL_BASE, response);

    it.each([
      ['error_code', '{"code":404,"error_code":"user_not_found","msg":"x"}'],
      ['code', '{"code":"user_not_found","message":"x"}'],
    ])(
      'treats 404 with %s user_not_found as already deleted',
      async (_n, body) => {
        const http = respond(() => new Response(body, { status: 404 }));

        await expect(
          adapterWith(http).deleteUser(USER),
        ).resolves.toBeUndefined();
      },
    );

    it.each([
      ['a bare 404', ''],
      ['an html 404 page', '<html>Not Found</html>'],
      ['a 404 with another error code', '{"error_code":"not_found","msg":"x"}'],
      ['a 404 with a non-object JSON', '"user_not_found"'],
      [
        'an oversized body',
        `{"error_code":"user_not_found","pad":"${'x'.repeat(5000)}"}`,
      ],
    ])('rejects %s instead of treating it as deleted', async (_n, body) => {
      const http = respond(() => new Response(body, { status: 404 }));

      const error = await adapterWith(http)
        .deleteUser(USER)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ExternalServiceError);
      expect(error).toMatchObject({ kind: 'REJECTED', status: 404 });
      expect((error as Error).message).toBe('auth-admin REJECTED 404');
    });
  });

  it('maps 429 to a retryable UNAVAILABLE', async () => {
    const http = new FakeHttpFetch().on(
      'DELETE',
      URL_BASE,
      () =>
        new Response('{"error_code":"over_request_rate_limit"}', {
          status: 429,
        }),
    );

    await expect(adapterWith(http).deleteUser(USER)).rejects.toMatchObject({
      kind: 'UNAVAILABLE',
      status: 429,
    });
  });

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
