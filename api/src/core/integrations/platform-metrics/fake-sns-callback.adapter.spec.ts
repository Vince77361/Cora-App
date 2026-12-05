import { FakeSnsCallbackAdapter } from './fake-sns-callback.adapter';
import { SnsCallbackPort } from './sns-callback.port';

describe('FakeSnsCallbackAdapter', () => {
  const adapter: SnsCallbackPort = new FakeSnsCallbackAdapter();
  const signed = { 'x-fake-sns-signature': 'fake-signed' };

  it('accepts a signed request whose body names an account', async () => {
    await expect(
      adapter.verify('TIKTOK', 'DEAUTHORIZE', {
        rawBody: JSON.stringify({ externalAccountId: 'acc-1' }),
        headers: signed,
      }),
    ).resolves.toEqual({ externalAccountId: 'acc-1' });
  });

  it('rejects a request without the signature header or with another value', async () => {
    const rawBody = JSON.stringify({ externalAccountId: 'acc-1' });
    await expect(
      adapter.verify('THREADS', 'DATA_DELETION', { rawBody, headers: {} }),
    ).resolves.toBeNull();
    await expect(
      adapter.verify('THREADS', 'DATA_DELETION', {
        rawBody,
        headers: { 'x-fake-sns-signature': 'nope' },
      }),
    ).resolves.toBeNull();
  });

  it.each([
    ['not json', 'not json'],
    ['an array', '[]'],
    ['no account', '{}'],
    ['a non-string account', JSON.stringify({ externalAccountId: 7 })],
    ['an empty account', JSON.stringify({ externalAccountId: '' })],
  ])('rejects a signed request with %s', async (_name, rawBody) => {
    await expect(
      adapter.verify('TIKTOK', 'DEAUTHORIZE', { rawBody, headers: signed }),
    ).resolves.toBeNull();
  });
});
