import { Logger } from '@nestjs/common';
import { pushContract } from '../../../../test/support/port-contracts/push.contract';
import { FakePushDeviceStore } from '../../../../test/support/fake-push-device-store';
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

  it('logs the number of devices it would send to but never their tokens', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    const devices = new FakePushDeviceStore();
    devices.add('user-1', 'secret-token-1');
    devices.add('user-1', 'secret-token-2');
    await new FakePushAdapter(devices).send({
      userId: 'user-1',
      title: '제목',
      body: '본문',
    });
    const logged = log.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged).toContain('devices=2');
    expect(logged).not.toContain('secret-token');
  });

  describe('port contract', () => {
    // 가짜는 보내지 않고 로그만 남긴다. 그래서 로그에 적은 "보낼 기기 수"를 합쳐 닿은 기기 수로 본다.
    pushContract(() => {
      const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
      const devices = new FakePushDeviceStore();
      return Promise.resolve({
        port: new FakePushAdapter(devices),
        addDevices: (userId: string, count: number) => {
          for (let i = 0; i < count; i += 1) {
            devices.add(userId, `token-${userId}-${i}`);
          }
          return Promise.resolve();
        },
        deliveredDeviceCount: (userId: string) =>
          Promise.resolve(
            log.mock.calls
              .map((c) => /userId=(\S+) devices=(\d+)/.exec(String(c[0])))
              .filter((m) => m?.[1] === userId)
              .reduce((sum, m) => sum + Number(m?.[2]), 0),
          ),
      });
    });
  });
});
