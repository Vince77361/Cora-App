import type { OperatorAlertPort } from '../../../src/core/integrations/operator-alert/operator-alert.port';

export interface OperatorAlertHarness {
  port: OperatorAlertPort;
  // 운영자에게 닿은 알림. body는 어댑터가 본문을 남기지 않으면(개인정보가 섞일 수 있어 가짜는 제목만 로그에 둔다) null이다.
  delivered: () => Promise<{ subject: string; body: string | null }[]>;
}

export function operatorAlertContract(
  make: () => Promise<OperatorAlertHarness>,
): void {
  it('delivers the subject and, where the adapter exposes it, the body', async () => {
    const { port, delivered } = await make();

    await port.alert({
      subject: '조회수 집계 멈춤',
      body: '협업 abc 확인 필요',
    });

    const [alert] = await delivered();
    expect(alert.subject).toBe('조회수 집계 멈춤');
    if (alert.body !== null) expect(alert.body).toBe('협업 abc 확인 필요');
  });

  it('delivers one alert per call', async () => {
    const { port, delivered } = await make();

    await port.alert({ subject: '하나', body: 'a' });
    await port.alert({ subject: '둘', body: 'b' });

    expect((await delivered()).map((a) => a.subject)).toEqual(['하나', '둘']);
  });
}
