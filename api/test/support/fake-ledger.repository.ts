import { LedgerAccount, Prisma } from '@prisma/client';
import { EntryAmounts } from '../../src/money/ledger/ledger-postings';
import {
  LedgerRepository,
  NewLedgerRow,
} from '../../src/money/ledger/ledger.repository';

export type FakeLedgerRow = EntryAmounts & {
  collaborationId: string;
  batchId: string;
  reason: string;
  idempotencyKey: string;
};

// 장부 저장소의 메모리 구현. 실제 DB의 유일 제약((중복 방지 키, 나가는 계정, 들어오는 계정))과
// "트랜잭션이 던지면 넣은 줄도 되돌아간다"만 흉내 낸다. 잠금과 동시성은 e2e가 실제 DB로 확인한다.
export class FakeLedgerRepository extends LedgerRepository {
  rows: FakeLedgerRow[] = [];
  // 시험이 잠금이 어느 협업에 잡혔는지 볼 수 있게 남긴다.
  locked: string[] = [];

  constructor() {
    super(null as never);
  }

  override async transaction<T>(
    run: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    const before = this.rows.map((r) => ({ ...r }));
    try {
      return await run({} as Prisma.TransactionClient);
    } catch (error) {
      this.rows = before;
      throw error;
    }
  }

  override lockCollaboration(collaborationId: string): Promise<void> {
    this.locked.push(collaborationId);
    return Promise.resolve();
  }

  override insertRows(
    collaborationId: string,
    idempotencyKey: string,
    rows: NewLedgerRow[],
  ): Promise<number> {
    let count = 0;
    for (const row of rows) {
      const taken = this.rows.some(
        (r) =>
          r.idempotencyKey === idempotencyKey &&
          r.debitAccount === row.debitAccount &&
          r.creditAccount === row.creditAccount,
      );
      if (taken) continue;
      this.rows.push({ ...row, collaborationId, idempotencyKey });
      count += 1;
    }
    return Promise.resolve(count);
  }

  override listAmounts(collaborationId: string): Promise<EntryAmounts[]> {
    return Promise.resolve(
      this.rows
        .filter((r) => r.collaborationId === collaborationId)
        .map(({ debitAccount, creditAccount, amount }) => ({
          debitAccount,
          creditAccount,
          amount,
        })),
    );
  }

  override listAllAmountsByCollaboration(): Promise<
    Map<string, EntryAmounts[]>
  > {
    const all = new Map<string, EntryAmounts[]>();
    for (const r of this.rows) {
      const list = all.get(r.collaborationId) ?? [];
      list.push({
        debitAccount: r.debitAccount,
        creditAccount: r.creditAccount,
        amount: r.amount,
      });
      all.set(r.collaborationId, list);
    }
    return Promise.resolve(all);
  }

  override escrowBalance(collaborationId: string): Promise<number> {
    return Promise.resolve(this.accountSum(collaborationId, 'ESCROW'));
  }

  override escrowBalances(
    collaborationIds: string[],
  ): Promise<Map<string, number>> {
    return Promise.resolve(
      new Map(
        collaborationIds.map((id) => [id, this.accountSum(id, 'ESCROW')]),
      ),
    );
  }

  // 들어온 합 − 나간 합.
  accountSum(collaborationId: string, account: LedgerAccount): number {
    let sum = 0;
    for (const r of this.rows) {
      if (r.collaborationId !== collaborationId) continue;
      if (r.creditAccount === account) sum += r.amount;
      if (r.debitAccount === account) sum -= r.amount;
    }
    return sum;
  }
}
