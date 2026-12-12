import type { Server } from 'http';
import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Response } from 'express';
import request from 'supertest';
import { IS_PUBLIC_KEY } from '../../core/auth/public.decorator';
import { SnsOauthReturnController } from './sns-oauth-return.controller';

interface Sent {
  status?: number;
  location?: string;
  headers: Record<string, string>;
}

// 응답 객체는 필요한 두 메서드만 손으로 만든 가짜로 쓴다.
function run(query: {
  code?: unknown;
  state?: unknown;
  error?: unknown;
}): Sent {
  const sent: Sent = { headers: {} };
  const res = {
    setHeader(name: string, value: string) {
      sent.headers[name] = value;
    },
    redirect(status: number, location: string) {
      sent.status = status;
      sent.location = location;
    },
  } as unknown as Response;
  new SnsOauthReturnController().callback(
    query.code,
    query.state,
    query.error,
    res,
  );
  return sent;
}

const DENIED = 'cora://sns-callback?platform=instagram&error=denied';
const STATE = 'eyJhIjoxfQ.c2ln-_x';

describe('SnsOauthReturnController', () => {
  it('redirects code and state to the app scheme', () => {
    const sent = run({ code: 'AQBx-y_z.1', state: STATE });
    expect(sent.status).toBe(302);
    expect(sent.location).toBe(
      `cora://sns-callback?platform=instagram&code=AQBx-y_z.1&state=${STATE}`,
    );
  });

  it('strips a trailing #_ from the code', () => {
    const sent = run({ code: 'AQBx-y_z.1#_', state: STATE });
    expect(sent.location).toBe(
      `cora://sns-callback?platform=instagram&code=AQBx-y_z.1&state=${STATE}`,
    );
  });

  it('redirects error=denied when instagram sends error=access_denied', () => {
    const sent = run({ error: 'access_denied', state: STATE });
    expect(sent.status).toBe(302);
    expect(sent.location).toBe(DENIED);
  });

  it('redirects error=denied even if code and state are also present with an error', () => {
    expect(
      run({ code: 'abc', state: STATE, error: 'access_denied' }).location,
    ).toBe(DENIED);
  });

  it('redirects error=denied for missing or malformed code or state', () => {
    const cases = [
      {},
      { code: 'abc' },
      { state: STATE },
      { code: '', state: STATE },
      { code: 'abc', state: '' },
      { code: '#_', state: STATE },
      { code: 'a&b=c', state: STATE },
      { code: 'a b', state: STATE },
      { code: 'abc', state: 'bad state!' },
      { code: 'abc', state: 'a+b/c=' },
      { code: 'a'.repeat(1025), state: STATE },
      { code: 'abc', state: 'a'.repeat(2049) },
      { code: ['abc', 'def'], state: STATE },
      { code: 'abc', state: { x: 1 } },
    ];
    for (const query of cases) {
      expect(run(query).location).toBe(DENIED);
    }
  });

  it('accepts the maximum lengths', () => {
    const code = 'a'.repeat(1024);
    const state = 'b'.repeat(2048);
    expect(run({ code, state }).location).toBe(
      `cora://sns-callback?platform=instagram&code=${code}&state=${state}`,
    );
  });

  it('sets no-store and no-referrer headers', () => {
    for (const query of [{ code: 'abc', state: STATE }, { error: 'x' }]) {
      const sent = run(query);
      expect(sent.headers['Cache-Control']).toBe('no-store');
      expect(sent.headers['Referrer-Policy']).toBe('no-referrer');
    }
  });

  it('does not require login', () => {
    const handler = Object.getOwnPropertyDescriptor(
      SnsOauthReturnController.prototype,
      'callback',
    )?.value as object;
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBe(true);
  });
});

describe('SnsOauthReturnController over http', () => {
  it('answers 302 with the app url and no-store headers without any login', async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [SnsOauthReturnController],
    }).compile();
    const app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }),
    );
    await app.init();
    try {
      const res = await request(app.getHttpServer() as Server)
        .get(
          `/sns/oauth/instagram/callback?code=AQBx-y_z.1&state=${STATE}&extra=1`,
        )
        .redirects(0);
      expect(res.status).toBe(302);
      expect(res.headers.location).toBe(
        `cora://sns-callback?platform=instagram&code=AQBx-y_z.1&state=${STATE}`,
      );
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers['referrer-policy']).toBe('no-referrer');
    } finally {
      await app.close();
    }
  });
});
