import { FakeLedgerRepository } from '../../../test/support/fake-ledger.repository';
import {
  postingsForFullRefund,
  postingsForPaymentApproved,
  postingsForSettlement,
} from './ledger-postings';
import { LedgerService } from './ledger.service';

const COLLAB = '33333333-3333-4333-8333-333333333333';
const OTHER = '44444444-4444-4444-8444-444444444444';

function build() {
  const repository = new FakeLedgerRepository();
  return { repository, service: new LedgerService(repository) };
}

// 결제 승인: 상한 60,000원 + 수수료 6,000원(공통 모델 2장: 수수료 = 최대 현금 부담 × 10%).
const FUNDED = postingsForPaymentApproved({ escrow: 60000, fee: 6000 });

describe('LedgerService.post', () => {
  it('writes one batch of rows and moves the paid money into escrow and fee revenue', async () => {
    const { repository, service } = build();

    await expect(service.post(COLLAB, FUNDED, 'payment:p1')).resolves.toBe(
      'posted',
    );

    expect(await service.accountBalances(COLLAB)).toEqual({
      PG_IN: -66000,
      ESCROW: 60000,
      CREATOR_PAYABLE: 0,
      STORE_REFUND: 0,
      FEE_REVENUE: 6000,
    });
    // 한 동작의 줄은 한 묶음(batchId)이다.
    expect(new Set(repository.rows.map((r) => r.batchId)).size).toBe(1);
    expect(repository.locked).toEqual([COLLAB]);
  });

  it('answers duplicate and writes nothing when the same key is posted again', async () => {
    const { repository, service } = build();
    await service.post(COLLAB, FUNDED, 'payment:p1');

    await expect(service.post(COLLAB, FUNDED, 'payment:p1')).resolves.toBe(
      'duplicate',
    );

    expect(repository.rows).toHaveLength(2);
    expect(await service.escrowBalance(COLLAB)).toBe(60000);
  });

  it('writes nothing and keeps no key for a zero-won settlement', async () => {
    const { repository, service } = build();

    // 0원 정산은 줄이 없다(포스팅 함수가 0원 줄을 걸러 낸다).
    const result = await service.post(
      COLLAB,
      postingsForSettlement({ payout: 0, refund: 0 }),
      'settle:c1',
    );

    expect(result).toBe('posted');
    expect(repository.rows).toEqual([]);
  });

  it('drops zero-amount postings from a batch instead of writing zero rows', async () => {
    const { repository, service } = build();

    await service.post(
      COLLAB,
      [
        ...FUNDED,
        { debit: 'PG_IN', credit: 'ESCROW', amount: 0, reason: 'ZERO' },
      ],
      'payment:p1',
    );

    expect(repository.rows.map((r) => r.reason)).toEqual([
      'PAYMENT_ESCROW',
      'PAYMENT_FEE',
    ]);
  });

  it.each([
    ['negative', -1],
    ['fractional', 10.5],
    ['not a number', Number.NaN],
  ])(
    'rejects a %s amount before touching the ledger',
    async (_name, amount) => {
      const { repository, service } = build();

      await expect(
        service.post(
          COLLAB,
          [{ debit: 'PG_IN', credit: 'ESCROW', amount, reason: 'BAD' }],
          'k',
        ),
      ).rejects.toThrow('금액은 0 이상의 정수');

      expect(repository.rows).toEqual([]);
      expect(repository.locked).toEqual([]);
    },
  );

  it('rejects a posting that moves money inside one account', async () => {
    const { service } = build();

    await expect(
      service.post(
        COLLAB,
        [{ debit: 'ESCROW', credit: 'ESCROW', amount: 100, reason: 'SELF' }],
        'k',
      ),
    ).rejects.toThrow('같은 계정끼리');
  });

  it('throws when only some rows of the key were written before', async () => {
    const { repository, service } = build();
    await service.post(COLLAB, FUNDED.slice(0, 1), 'payment:p1');

    // 같은 키로 한 줄은 이미 있고 한 줄은 새 줄이다: 중복이 아니라 호출 오류다.
    await expect(service.post(COLLAB, FUNDED, 'payment:p1')).rejects.toThrow(
      '일부 줄에만 이미 쓰였어요',
    );
    // 자기 트랜잭션이라 이번 호출이 넣은 줄은 함께 되돌아간다.
    expect(repository.rows).toHaveLength(1);
  });

  it('refuses to spend more escrow than was paid in, and rolls its own rows back', async () => {
    const { repository, service } = build();
    await service.post(COLLAB, FUNDED, 'payment:p1');

    // 공통 모델 2장: 지급액 + 환불액 = 상한이다. 상한보다 많이 내보내면 없는 돈을 내보내는 것이다.
    await expect(
      service.post(
        COLLAB,
        postingsForSettlement({ payout: 50000, refund: 20000 }),
        'settle:c1',
      ),
    ).rejects.toThrow('ESCROW 잔액이 음수');

    expect(repository.rows).toHaveLength(2);
    expect(await service.escrowBalance(COLLAB)).toBe(60000);
  });

  it('settles the escrow to zero: payout plus refund equals the cap and the fee stays as revenue', async () => {
    const { service } = build();
    await service.post(COLLAB, FUNDED, 'payment:p1');

    // 12,500회 × 1,000회당 2,000원 = 25,000원 지급, 상한 60,000원이면 환불 35,000원.
    await service.post(
      COLLAB,
      postingsForSettlement({ payout: 25000, refund: 35000 }),
      'settle:c1',
    );

    expect(await service.accountBalances(COLLAB)).toEqual({
      PG_IN: -66000,
      ESCROW: 0,
      CREATOR_PAYABLE: 25000,
      STORE_REFUND: 35000,
      FEE_REVENUE: 6000,
    });
    await expect(
      service.assertCollaborationBalanced(COLLAB),
    ).resolves.toBeUndefined();
  });

  it('gives the whole paid amount back on a full refund, fee included', async () => {
    const { service } = build();
    await service.post(COLLAB, FUNDED, 'payment:p1');

    await service.post(
      COLLAB,
      postingsForFullRefund({ escrow: 60000, fee: 6000 }),
      'unsubmitted:c1',
    );

    const balances = await service.accountBalances(COLLAB);
    expect(balances.STORE_REFUND).toBe(66000);
    expect(balances.ESCROW).toBe(0);
    expect(balances.FEE_REVENUE).toBe(0);
  });

  it('cannot refund the fee twice: a second full refund under a new key is refused', async () => {
    const { service } = build();
    await service.post(COLLAB, FUNDED, 'payment:p1');
    await service.post(
      COLLAB,
      postingsForFullRefund({ escrow: 60000, fee: 6000 }),
      'unsubmitted:c1',
    );

    await expect(
      service.post(
        COLLAB,
        postingsForFullRefund({ escrow: 60000, fee: 6000 }),
        'force-refund:c1',
      ),
    ).rejects.toThrow('잔액이 음수');
  });

  it('runs inside the transaction the caller passes and leaves the rollback to the caller', async () => {
    const { repository, service } = build();
    const tx = {} as never;

    await repository.transaction(async () => {
      await service.post(COLLAB, FUNDED, 'payment:p1', tx);
    });
    await expect(
      repository.transaction(async () => {
        await service.post(
          COLLAB,
          postingsForSettlement({ payout: 1000, refund: 0 }),
          'settle:c1',
          tx,
        );
        // 호출한 쪽의 뒷단계가 실패해 트랜잭션이 되돌아가는 경우.
        throw new Error('뒷단계 실패');
      }),
    ).rejects.toThrow('뒷단계 실패');

    expect(repository.rows).toHaveLength(2);
  });

  it('keeps ledgers of different collaborations apart even with the same key shape', async () => {
    const { service } = build();
    await service.post(COLLAB, FUNDED, 'payment:p1');

    expect(await service.escrowBalance(OTHER)).toBe(0);
    expect(await service.escrowBalances([COLLAB, OTHER])).toEqual(
      new Map([
        [COLLAB, 60000],
        [OTHER, 0],
      ]),
    );
  });
});

describe('LedgerService.checkAll', () => {
  it('reports checked collaborations and collects the broken ones without throwing', async () => {
    const { repository, service } = build();
    await service.post(COLLAB, FUNDED, 'payment:p1');
    // 옛 데이터가 어긋난 경우: 지급 줄만 직접 끼워 넣어 PG_IN에서 나간 합과 맞지 않게 한다.
    repository.rows.push({
      collaborationId: OTHER,
      batchId: 'b',
      debitAccount: 'PG_IN',
      creditAccount: 'ESCROW',
      amount: 1000,
      reason: 'PAYMENT_ESCROW',
      idempotencyKey: 'payment:x',
    });
    repository.rows.push({
      collaborationId: OTHER,
      batchId: 'b',
      debitAccount: 'ESCROW',
      creditAccount: 'CREATOR_PAYABLE',
      amount: 5000,
      reason: 'SETTLEMENT_PAYOUT',
      idempotencyKey: 'settle:x',
    });

    const result = await service.checkAll();

    expect(result.checked).toBe(2);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0].collaborationId).toBe(OTHER);
    expect(result.failures[0].message).toContain('장부 오류');
  });

  it('checks nothing when there is no ledger yet', async () => {
    const { service } = build();

    await expect(service.checkAll()).resolves.toEqual({
      checked: 0,
      failures: [],
    });
  });
});
