import { createHmac } from 'crypto';
import { InstagramCallbackAdapter } from './instagram-callback.adapter';

const SECRET = 'instagram-app-secret';

// 시험 안에서 Meta와 같은 방식(payload를 HMAC-SHA256)으로 서명한다.
function signedRequest(
  payload: Record<string, unknown>,
  secret = SECRET,
): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${sig}.${encoded}`;
}

const GOOD = { algorithm: 'HMAC-SHA256', user_id: '17841400000000000' };

function form(fields: Record<string, string>): string {
  return new URLSearchParams(fields).toString();
}

describe('InstagramCallbackAdapter', () => {
  // INSTAGRAM은 포트의 ConnectPlatform에 아직 없어(4번 작업이 더한다) 구현 타입으로 부른다.
  const adapter = new InstagramCallbackAdapter({ appSecret: SECRET });

  it('accepts a valid signed_request form body and returns user_id', async () => {
    const rawBody = form({ signed_request: signedRequest(GOOD) });
    await expect(
      adapter.verify('INSTAGRAM', 'DEAUTHORIZE', { rawBody, headers: {} }),
    ).resolves.toEqual({ externalAccountId: '17841400000000000' });
    await expect(
      adapter.verify('INSTAGRAM', 'DATA_DELETION', { rawBody, headers: {} }),
    ).resolves.toEqual({ externalAccountId: '17841400000000000' });
  });

  it('returns null for a bad signature, missing field or other secret', async () => {
    const good = signedRequest(GOOD);
    const [, payload] = good.split('.');
    const cases = [
      form({ signed_request: signedRequest(GOOD, 'other-secret') }),
      form({ signed_request: `AAAA.${payload}` }),
      form({ other: good }),
      form({ signed_request: '' }),
      '',
      'not a form {',
    ];
    for (const rawBody of cases) {
      await expect(
        adapter.verify('INSTAGRAM', 'DEAUTHORIZE', { rawBody, headers: {} }),
      ).resolves.toBeNull();
    }
  });

  it('returns null for platforms other than INSTAGRAM', async () => {
    const rawBody = form({ signed_request: signedRequest(GOOD) });
    await expect(
      adapter.verify('THREADS', 'DEAUTHORIZE', { rawBody, headers: {} }),
    ).resolves.toBeNull();
  });
});
