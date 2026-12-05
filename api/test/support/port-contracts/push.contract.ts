import type { PushPort } from '../../../src/core/integrations/push/push.port';

// 푸시를 받는 기기는 서버 밖에 있어서 어댑터마다 확인하는 길이 다르다.
// 가짜는 기기가 없고 로그만 남기므로 "보낸 사용자의 기기 수"만큼 닿았다고 보고하게 하고,
// 실제 어댑터의 spec은 FakeHttpFetch로 기록한 전송 요청의 수로 보고한다.
export interface PushHarness {
  port: PushPort;
  // 이 사용자의 기기를 count대로 만든다.
  addDevices: (userId: string, count: number) => Promise<void>;
  // 지금까지 이 사용자의 기기 중 알림이 닿은 기기 수.
  deliveredDeviceCount: (userId: string) => Promise<number>;
}

export function pushContract(make: () => Promise<PushHarness>): void {
  it('reaches every device of the user and no other user', async () => {
    const { port, addDevices, deliveredDeviceCount } = await make();
    await addDevices('user-1', 2);
    await addDevices('user-2', 1);

    await port.send({ userId: 'user-1', title: '제목', body: '본문' });

    await expect(deliveredDeviceCount('user-1')).resolves.toBe(2);
    await expect(deliveredDeviceCount('user-2')).resolves.toBe(0);
  });

  it('accepts a notification with and without data', async () => {
    const { port, addDevices, deliveredDeviceCount } = await make();
    await addDevices('user-1', 1);

    await port.send({
      userId: 'user-1',
      title: '제목',
      body: '본문',
      data: {
        notificationId: 'n-1',
        targetKind: 'COLLABORATION',
        targetId: 'c-1',
        role: 'STORE',
      },
    });

    await expect(deliveredDeviceCount('user-1')).resolves.toBe(1);
  });
}
