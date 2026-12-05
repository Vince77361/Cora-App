import { Logger } from '@nestjs/common';
import { FakeSmsAdapter } from './fake-sms.adapter';
import type { SmsPort } from './sms.port';

describe('FakeSmsAdapter', () => {
  afterEach(() => jest.restoreAllMocks());

  it('resolves without sending anything and logs neither the number nor the code', async () => {
    const lines: string[] = [];
    for (const level of ['log', 'warn', 'error', 'debug', 'verbose'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation((m: unknown) => {
        lines.push(String(m));
      });
    }

    const adapter: SmsPort = new FakeSmsAdapter();
    await expect(
      adapter.send({
        phoneE164: '+821000000001',
        text: '[Cora] 인증번호 123456',
      }),
    ).resolves.toBeUndefined();

    expect(lines.length).toBeGreaterThan(0);
    const all = lines.join('\n');
    expect(all).not.toContain('821000000001');
    expect(all).not.toContain('123456');
  });
});
