import { OpsError } from './ops-error';
import { OpsService } from './ops.service';

const ID = '11111111-1111-4111-8111-111111111111';
const actor = { operator: '김운영', reason: '확인 후 처리' };

// 입력 검사는 DB·큐·PG에 닿기 전에 끝나야 한다: 무엇이든 건드리면 던지는 가짜로 확인한다.
function untouchable(): never {
  throw new Error('입력 검사 전에 의존성을 건드렸어요.');
}
const trap = new Proxy({}, { get: untouchable });
const service = new OpsService(
  trap as never,
  trap as never,
  trap as never,
  trap as never,
  trap as never,
  trap as never,
  trap as never,
  trap as never,
  trap as never,
  trap as never,
  trap as never,
  trap as never,
  trap as never,
  trap as never,
  trap as never,
  trap as never,
);

describe('OpsService input checks', () => {
  it.each([
    ['halt', () => service.halt(ID, { operator: '', reason: '확인' })],
    ['resume', () => service.resume(ID, { operator: '김운영', reason: '  ' })],
    [
      'force-refund',
      () => service.forceRefund(ID, { operator: '김운영', reason: '' }),
    ],
    [
      'retry-payout',
      () => service.retryPayout(ID, { operator: '', reason: '' }),
    ],
    [
      'refund-payment',
      () => service.refundPayment(ID, { operator: ' ', reason: '확인' }),
    ],
  ])(
    'refuses %s without operator and reason before touching anything',
    async (_name, run) => {
      await expect(run()).rejects.toBeInstanceOf(OpsError);
    },
  );

  it('refuses over-long operator and reason text', async () => {
    await expect(
      service.halt(ID, { operator: 'a'.repeat(101), reason: '확인' }),
    ).rejects.toThrow(/operator/);
    await expect(
      service.halt(ID, { operator: '김운영', reason: 'a'.repeat(1001) }),
    ).rejects.toThrow(/reason/);
  });

  it('refuses ids that are not UUIDs and amounts that are not whole won', async () => {
    await expect(service.halt('abc', actor)).rejects.toThrow(/id 형식/);
    await expect(service.show('abc')).rejects.toThrow(/id 형식/);
    await expect(service.forcePayout(ID, 1.5, actor)).rejects.toThrow(/정수/);
    await expect(service.forcePayout(ID, -1, actor)).rejects.toThrow(/정수/);
    await expect(service.forcePayout(ID, 0, actor)).rejects.toThrow(
      /force-refund/,
    );
    await expect(service.resumeSettlement(ID, -5, actor)).rejects.toThrow(
      /정수/,
    );
    await expect(service.resolveDispute(ID, -1, actor)).rejects.toThrow(/정수/);
    await expect(service.resolveDispute(ID, 1.5, actor)).rejects.toThrow(
      /정수/,
    );
  });

  it('refuses resolve-delivery without operator and reason or with an unknown decision before touching anything', async () => {
    await expect(
      service.resolveDelivery(ID, 'confirm', { operator: '', reason: '확인' }),
    ).rejects.toBeInstanceOf(OpsError);
    await expect(
      service.resolveDelivery(ID, 'reject', {
        operator: '김운영',
        reason: ' ',
      }),
    ).rejects.toBeInstanceOf(OpsError);
    await expect(
      service.resolveDelivery(ID, 'approve' as never, actor),
    ).rejects.toThrow(/confirm/);
    await expect(
      service.resolveDelivery('abc', 'confirm', actor),
    ).rejects.toThrow(/id 형식/);
  });

  it('refuses the evidence and dispute commands without operator and reason', async () => {
    await expect(
      service.confirmEvidence(ID, { operator: '', reason: '확인' }),
    ).rejects.toBeInstanceOf(OpsError);
    await expect(
      service.resolveDispute(ID, undefined, {
        operator: '김운영',
        reason: ' ',
      }),
    ).rejects.toBeInstanceOf(OpsError);
  });

  it('refuses an operator note without operator and reason, with an empty, over-long or control-character text before touching anything', async () => {
    await expect(
      service.postNote(ID, '안내', { operator: '', reason: '확인' }),
    ).rejects.toBeInstanceOf(OpsError);
    await expect(service.postNote('abc', '안내', actor)).rejects.toThrow(
      /id 형식/,
    );
    await expect(service.postNote(ID, '   ', actor)).rejects.toThrow(/1자/);
    // 글자 수는 코드 포인트로 센다: 이모지 500개는 받고 501개는 거절한다.
    await expect(service.postNote(ID, '😀'.repeat(501), actor)).rejects.toThrow(
      /500자/,
    );
    await expect(service.postNote(ID, '안내\u0000', actor)).rejects.toThrow(
      /제어 문자/,
    );
  });

  it('refuses the operator account commands without operator and reason before touching anything', async () => {
    const add = { login: 'kim.ops', name: '김운영', role: 'ADMIN' };
    await expect(
      service.addOperator(add, { operator: '', reason: '확인' }),
    ).rejects.toBeInstanceOf(OpsError);
    await expect(
      service.disableOperator('kim.ops', { operator: '김운영', reason: ' ' }),
    ).rejects.toBeInstanceOf(OpsError);
    await expect(
      service.resetOperator('kim.ops', { operator: ' ', reason: '확인' }),
    ).rejects.toBeInstanceOf(OpsError);
  });
});

// 돈 명령이 가게 오퍼가 아닌 협업(소프트 삭제되지 않고 남은 옛 행)에 닿으면 돈을 움직이지 않고 거절해야 한다.
// 거절이 확인되도록 나머지 의존성은 돈 길을 끝까지 갈 수 있게 답한다(장부 줄을 쓰면 기록된다).
describe('OpsService forced endings on a collaboration that is not a store offer', () => {
  const HALTED_BRAND = {
    id: ID,
    kind: 'BRAND_CONTRACT',
    stage: 'HALTED',
    stageBeforeHalt: 'PUBLISHED',
    haltedReason: 'OPERATOR_HALT',
    deletedAt: null,
  };

  function build(collaboration: Record<string, unknown>) {
    const moneyMoves: string[] = [];
    const tx = {};
    const repository = {
      transaction: (run: (t: unknown) => Promise<unknown>) => run(tx),
      lockCollaboration: () => Promise.resolve(true),
      writeAudit: () => Promise.resolve(),
    };
    const collaborations = {
      findById: () => Promise.resolve(collaboration),
      advance: () => Promise.resolve(true),
    };
    const ledger = {
      accountBalances: () =>
        Promise.resolve({ ESCROW: 100000, FEE_REVENUE: 10000 }),
      escrowBalance: () => Promise.resolve(100000),
      post: (_id: string, postings: unknown[]) => {
        moneyMoves.push(...postings.map(() => 'ledger'));
        return Promise.resolve('posted');
      },
      assertCollaborationBalanced: () => Promise.resolve(),
    };
    const settlements = {
      settleForced: () => {
        moneyMoves.push('settle-forced');
        return Promise.resolve({ payout: 50000, refund: 50000 });
      },
      finishSettlementOf: () => Promise.resolve(),
    };
    const settlementsRepository = {
      findSettlement: () => Promise.resolve(null),
    };
    const refunds = {
      request: () => {
        moneyMoves.push('refund');
        return Promise.resolve({ id: 'refund-1' });
      },
      retry: () => Promise.resolve(),
    };
    const jobs = { cancel: () => Promise.resolve() };
    const endings = { onEnded: () => Promise.resolve() };
    const clock = { now: () => new Date('2026-12-01T03:00:00.000Z') };
    const ops = new OpsService(
      repository as never,
      collaborations as never,
      ledger as never,
      jobs as never,
      trap as never,
      settlements as never,
      settlementsRepository as never,
      trap as never,
      refunds as never,
      clock,
      trap as never,
      trap as never,
      endings as never,
      trap as never,
      trap as never,
      trap as never,
    );
    return { ops, moneyMoves };
  }

  it('refuses force-refund on a brand contract collaboration', async () => {
    const { ops, moneyMoves } = build(HALTED_BRAND);
    await expect(ops.forceRefund(ID, actor)).rejects.toBeInstanceOf(OpsError);
    expect(moneyMoves).toEqual([]);
  });

  it('refuses force-payout on a brand contract collaboration', async () => {
    const { ops, moneyMoves } = build({
      ...HALTED_BRAND,
      stage: 'PUBLISHED',
      stageBeforeHalt: null,
      haltedReason: null,
    });
    await expect(ops.forcePayout(ID, 50000, actor)).rejects.toBeInstanceOf(
      OpsError,
    );
    expect(moneyMoves).toEqual([]);
  });
});
