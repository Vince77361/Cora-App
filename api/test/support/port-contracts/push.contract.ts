import type { PushPort } from '../../../src/core/integrations/push/push.port';

// 푸시를 받는 기기는 서버 밖에 있어서 어댑터마다 확인하는 길이 다르다. 어댑터는 기기 목록을 PushDeviceStore에서 읽으므로,
// 하니스가 사용자별 기기를 만들어 그 저장소에 넣고, "기기 하나에 몇 번 보냈는지"를 어댑터마다 자기 방식으로 센다.
// 가짜 어댑터는 로그의 기기 수로, 실제 어댑터는 FakeHttpFetch가 기록한 발송 요청 수로 센다.
export interface PushHarness {
  port: PushPort;
  // 이 사용자의 기기를 count대로 만든다.
  addDevices: (userId: string, count: number) => Promise<void>;
  // 지금까지 이 사용자의 기기로 나간 발송의 수(기기 하나에 한 번이면 기기 수와 같다).
  deliveredDeviceCount: (userId: string) => Promise<number>;
}

export function pushContract(make: () => Promise<PushHarness>): void {
  it('sends once to every device of the user and to no other user', async () => {
    const { port, addDevices, deliveredDeviceCount } = await make();
    await addDevices('user-1', 2);
    await addDevices('user-2', 1);

    await port.send({ userId: 'user-1', title: '제목', body: '본문' });

    // 정확히 2: 기기를 빠뜨리지도, 같은 기기에 두 번 보내지도 않는다.
    await expect(deliveredDeviceCount('user-1')).resolves.toBe(2);
    await expect(deliveredDeviceCount('user-2')).resolves.toBe(0);
  });

  it('sends nothing for a user without devices', async () => {
    const { port, addDevices, deliveredDeviceCount } = await make();
    await addDevices('user-2', 1);

    await expect(
      port.send({ userId: 'user-1', title: '제목', body: '본문' }),
    ).resolves.toBeUndefined();

    await expect(deliveredDeviceCount('user-1')).resolves.toBe(0);
    await expect(deliveredDeviceCount('user-2')).resolves.toBe(0);
  });

  it('accepts a notification with and without data', async () => {
    const { port, addDevices, deliveredDeviceCount } = await make();
    await addDevices('user-1', 1);

    await port.send({ userId: 'user-1', title: '제목', body: '본문' });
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

    await expect(deliveredDeviceCount('user-1')).resolves.toBe(2);
  });
}
