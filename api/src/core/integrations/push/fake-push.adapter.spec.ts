import { Logger } from '@nestjs/common';
import { pushContract } from '../../../../test/support/port-contracts/push.contract';
import { FakePushAdapter } from './fake-push.adapter';

describe('FakePushAdapter', () => {
  afterEach(() => jest.restoreAllMocks());

  it('logs the title but never the body', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    await new FakePushAdapter().send({
      userId: 'user-1',
      title: '새 제안이 왔어요',
      body: '010-0000-0001 협업 abc',
    });
    const logged = log.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged).toContain('새 제안이 왔어요');
    expect(logged).not.toContain('010-0000-0001');
  });

  describe('port contract', () => {
    // 가짜는 기기가 없고 보낸 사용자를 로그로만 남긴다. 그래서 "보낸 사용자의 기기는 모두 닿았다"로 보고한다.
    pushContract(() => {
      const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
      const devices = new Map<string, number>();
      return Promise.resolve({
        port: new FakePushAdapter(),
        addDevices: (userId: string, count: number) => {
          devices.set(userId, count);
          return Promise.resolve();
        },
        deliveredDeviceCount: (userId: string) =>
          Promise.resolve(
            log.mock.calls.some((c) =>
              String(c[0]).includes(`userId=${userId} `),
            )
              ? (devices.get(userId) ?? 0)
              : 0,
          ),
      });
    });
  });
});
