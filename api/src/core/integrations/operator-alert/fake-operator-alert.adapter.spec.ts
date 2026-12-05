import {
  operatorAlertContract,
  type OperatorAlertHarness,
} from '../../../../test/support/port-contracts/operator-alert.contract';
import { Logger } from '@nestjs/common';
import { FakeOperatorAlertAdapter } from './fake-operator-alert.adapter';

describe('FakeOperatorAlertAdapter', () => {
  it('logs only the subject, never the body', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    await new FakeOperatorAlertAdapter().alert({
      subject: '조회수 집계 멈춤',
      body: '010-0000-0001 협업 abc',
    });
    const logged = log.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged).toContain('조회수 집계 멈춤');
    expect(logged).not.toContain('010-0000-0001');
    log.mockRestore();
  });
});

describe('FakeOperatorAlertAdapter port contract', () => {
  afterEach(() => jest.restoreAllMocks());

  // 가짜는 제목만 로그에 남긴다. 그 로그가 "운영자에게 닿은 알림"이고, 본문은 보이지 않아 null이다.
  operatorAlertContract(() => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    const harness: OperatorAlertHarness = {
      port: new FakeOperatorAlertAdapter(),
      delivered: () =>
        Promise.resolve(
          log.mock.calls.flatMap(([line]) => {
            const m = /subject=(.*)$/.exec(String(line));
            return m ? [{ subject: m[1], body: null }] : [];
          }),
        ),
    };
    return Promise.resolve(harness);
  });
});
