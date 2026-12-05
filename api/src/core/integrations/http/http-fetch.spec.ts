import { FakeHttpFetch } from '../../../../test/support/fake-http-fetch';
import { ExternalServiceError } from './external-service-error';
import { forService } from './http-fetch';
import { readJson } from './read-json';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null;
const isOk = (v: unknown): v is { ok: true } => isRecord(v) && v.ok === true;

describe('ExternalServiceError', () => {
  it('builds its message from service, kind and status only', () => {
    expect(new ExternalServiceError('pg', 'REJECTED', 402).message).toBe(
      'pg REJECTED 402',
    );
    expect(new ExternalServiceError('pg', 'TIMEOUT').message).toBe(
      'pg TIMEOUT',
    );
  });
});

describe('forService', () => {
  it('times out a hanging request with ExternalServiceError TIMEOUT', async () => {
    const fake = new FakeHttpFetch().hang('GET', 'https://pg.example/slow');
    const http = forService('pg', fake.fetch);
    const error = await http('https://pg.example/slow', {
      timeoutMs: 20,
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ExternalServiceError);
    expect(error).toMatchObject({ service: 'pg', kind: 'TIMEOUT' });
    expect((error as Error).message).toBe('pg TIMEOUT');
  });

  it('maps a rejected fetch to UNAVAILABLE without leaking the cause', async () => {
    const fake = new FakeHttpFetch().on('GET', 'https://pg.example/', () => {
      throw new TypeError('fetch failed token=secret-value');
    });
    const error = await forService(
      'pg',
      fake.fetch,
    )('https://pg.example/x?token=secret-value').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ExternalServiceError);
    expect(error).toMatchObject({ service: 'pg', kind: 'UNAVAILABLE' });
    expect(JSON.stringify(error)).not.toContain('secret-value');
    expect((error as Error).message).toBe('pg UNAVAILABLE');
  });

  it('passes the response through untouched when the call succeeds', async () => {
    const fake = new FakeHttpFetch().on('POST', 'https://pg.example/pay', () =>
      Response.json({ ok: true }),
    );
    const res = await forService('pg', fake.fetch)('https://pg.example/pay', {
      method: 'POST',
      body: JSON.stringify({ amount: 1000 }),
      headers: { 'X-Key': 'k1' },
    });
    await expect(res.json()).resolves.toEqual({ ok: true });
    expect(fake.requests).toEqual([
      {
        method: 'POST',
        url: 'https://pg.example/pay',
        body: { amount: 1000 },
        headers: { 'x-key': 'k1' },
      },
    ]);
  });
});

describe('FakeHttpFetch', () => {
  it('throws when no rule matches so a test cannot reach a real service', async () => {
    const fake = new FakeHttpFetch().on('GET', 'https://a.example/', () =>
      Response.json({}),
    );
    await expect(fake.fetch('https://b.example/x')).rejects.toThrow(
      'FakeHttpFetch',
    );
    await expect(
      fake.fetch('https://a.example/x', { method: 'POST' }),
    ).rejects.toThrow('FakeHttpFetch');
  });
});

describe('readJson', () => {
  const read = (res: Response) => readJson('pg', res, isOk);

  it('returns the body when it is JSON and passes the guard', async () => {
    await expect(read(Response.json({ ok: true }))).resolves.toEqual({
      ok: true,
    });
  });

  it('maps 4xx to REJECTED and 5xx to UNAVAILABLE without the response body', async () => {
    const rejected = await read(
      new Response('card number 4111 invalid', { status: 402 }),
    ).catch((e: unknown) => e);
    expect(rejected).toMatchObject({
      service: 'pg',
      kind: 'REJECTED',
      status: 402,
    });
    expect((rejected as Error).message).toBe('pg REJECTED 402');

    const down = await read(
      new Response('<html>stack trace</html>', { status: 503 }),
    ).catch((e: unknown) => e);
    expect(down).toMatchObject({
      service: 'pg',
      kind: 'UNAVAILABLE',
      status: 503,
    });
    expect((down as Error).message).toBe('pg UNAVAILABLE 503');
  });

  it('maps a non-JSON body or a failed guard to INVALID_RESPONSE', async () => {
    const notJson = await read(new Response('<html>')).catch((e: unknown) => e);
    expect(notJson).toMatchObject({ kind: 'INVALID_RESPONSE', status: 200 });
    const wrongShape = await read(Response.json({ ok: false })).catch(
      (e: unknown) => e,
    );
    expect(wrongShape).toMatchObject({ kind: 'INVALID_RESPONSE', status: 200 });
    expect((wrongShape as Error).message).toBe('pg INVALID_RESPONSE 200');
  });

  it('maps a redirect or other non-2xx status to INVALID_RESPONSE', async () => {
    const redirect = await read(
      new Response('', { status: 302, headers: { location: 'https://x' } }),
    ).catch((e: unknown) => e);
    expect(redirect).toMatchObject({ kind: 'INVALID_RESPONSE', status: 302 });
  });

  it('maps a timeout while reading the body to TIMEOUT', async () => {
    const stalled = {
      ok: true,
      status: 200,
      body: null,
      json: () => Promise.reject(new DOMException('t', 'TimeoutError')),
    } as unknown as Response;
    await expect(read(stalled)).rejects.toMatchObject({ kind: 'TIMEOUT' });
  });
});
