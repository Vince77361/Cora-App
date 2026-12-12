import {
  Collaboration,
  DeliveryConfirmation,
  Payout,
  Prisma,
  Refund,
  Settlement,
  ViewEvidence,
  ViewSnapshot,
} from '@prisma/client';
import {
  CollaborationPatch,
  CollaborationsRepository,
} from '../../src/collab/collaborations/collaborations.repository';
import { DeliveriesRepository } from '../../src/money/settlements/deliveries.repository';
import {
  NewPayout,
  NewRefund,
  NewSettlement,
  NewSnapshot,
  PayoutWithCreator,
  SettlementsRepository,
} from '../../src/money/settlements/settlements.repository';
import { FakeLedgerRepository } from './fake-ledger.repository';

class RolledBack<R> extends Error {
  constructor(readonly result: R) {
    super('rolled back');
  }
}

let counter = 0;
// UUID 모양의 id. 서비스가 UUID가 아닌 값을 "모르는 id"로 보는 곳이 있어 모양을 맞춘다.
export function uuid(): string {
  counter += 1;
  return `99999999-9999-4999-8999-${String(counter).padStart(12, '0')}`;
}

// 돈 경로 단위 시험이 함께 쓰는 메모리 DB. 협업, 정산·지급·환급, 납품 확인 행, 조회수 스냅샷, 장부를 한 곳에 두고
// 트랜잭션이 되돌아가면 모두 함께 되돌아간다(실제 DB와 같다). 행 잠금·동시성·SQL 조건은 e2e·db 시험이 실제 DB로 확인한다.
export class FakeMoneyDb {
  collaborations = new Map<string, Collaboration>();
  payouts: Payout[] = [];
  refunds: Refund[] = [];
  settlements: Settlement[] = [];
  snapshots: ViewSnapshot[] = [];
  evidence: ViewEvidence[] = [];
  deliveries: DeliveryConfirmation[] = [];
  // payouts에 붙일 크리에이터·맡긴 쪽 정보는 협업 행에서 읽는다.
  readonly ledger = new FakeLedgerRepository();
  readonly settlementsRepository = new FakeSettlementsRepository(this);
  readonly collaborationsRepository = new FakeCollaborationsRepository(this);
  readonly deliveriesRepository = new FakeDeliveriesRepository(this);
  // 단계를 바꾼 기록: 시험이 "어떤 전이가 몇 번 일어났는가"를 본다.
  advances: Array<{ id: string; from: string; to: string }> = [];

  addCollaboration(c: Partial<Collaboration> & { id: string }): Collaboration {
    const row = {
      kind: 'STORE_OFFER',
      stage: 'FUNDED',
      settlementMethod: 'PER_VIEW',
      creatorId: '22222222-2222-4222-8222-222222222222',
      commissionerId: '11111111-1111-4111-8111-111111111111',
      storeId: null,
      terms: {},
      submittedUrl: null,
      submittedAt: null,
      countingEndsAt: null,
      submitDueAt: null,
      fundedAt: null,
      platform: null,
      postKey: null,
      haltedReason: null,
      stageBeforeHalt: null,
      updatedAt: new Date('2026-12-01T00:00:00.000Z'),
      deletedAt: null,
      ...c,
    } as unknown as Collaboration;
    this.collaborations.set(row.id, row);
    return row;
  }

  // 트랜잭션의 한 몸. 던지면 모든 표를 처음으로 되돌린다.
  async atomic<T>(run: () => Promise<T>): Promise<T> {
    const before = this.capture();
    try {
      return await run();
    } catch (error) {
      this.restore(before);
      throw error;
    }
  }

  private capture() {
    return {
      collaborations: new Map(
        [...this.collaborations].map(([id, c]) => [id, { ...c }]),
      ),
      payouts: this.payouts.map((r) => ({ ...r })),
      refunds: this.refunds.map((r) => ({ ...r })),
      settlements: this.settlements.map((r) => ({ ...r })),
      snapshots: this.snapshots.map((r) => ({ ...r })),
      evidence: this.evidence.map((r) => ({ ...r })),
      deliveries: this.deliveries.map((r) => ({ ...r })),
      ledger: this.ledger.rows.map((r) => ({ ...r })),
      advances: [...this.advances],
    };
  }

  private restore(s: ReturnType<FakeMoneyDb['capture']>): void {
    this.collaborations = s.collaborations;
    this.payouts = s.payouts;
    this.refunds = s.refunds;
    this.settlements = s.settlements;
    this.snapshots = s.snapshots;
    this.evidence = s.evidence;
    this.deliveries = s.deliveries;
    this.ledger.rows = s.ledger;
    this.advances = s.advances;
  }
}

export class FakeCollaborationsRepository extends CollaborationsRepository {
  constructor(private readonly db: FakeMoneyDb) {
    super(null as never, null as never);
  }

  override findById(id: string): Promise<Collaboration | null> {
    const row = this.db.collaborations.get(id);
    return Promise.resolve(row ? { ...row } : null);
  }

  override transaction<T>(
    run: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.db.atomic(() => run({} as Prisma.TransactionClient));
  }

  // 같은 게시물(플랫폼과 postKey)을 쓴 다른 협업. 소프트 삭제는 이 가짜에 없어 모두 센다.
  override findOtherByPostKey(
    platform: Collaboration['platform'] & string,
    postKey: string,
    exceptId: string,
  ): Promise<{ id: string } | null> {
    const other = [...this.db.collaborations.values()].find(
      (row) =>
        row.id !== exceptId &&
        row.platform === platform &&
        row.postKey === postKey,
    );
    return Promise.resolve(other ? { id: other.id } : null);
  }

  // 조건부 갱신: 기대한 단계일 때만 바꾼다.
  override advance(
    id: string,
    from: Collaboration['stage'],
    to: Collaboration['stage'],
    patch: CollaborationPatch = {},
  ): Promise<boolean> {
    const row = this.db.collaborations.get(id);
    if (!row || row.stage !== from) return Promise.resolve(false);
    Object.assign(row, patch, { stage: to, updatedAt: new Date() });
    this.db.advances.push({ id, from, to });
    return Promise.resolve(true);
  }
}

export class FakeDeliveriesRepository extends DeliveriesRepository {
  constructor(private readonly db: FakeMoneyDb) {
    super(null as never);
  }

  override find(collaborationId: string): Promise<DeliveryConfirmation | null> {
    const row = this.db.deliveries.find(
      (d) => d.collaborationId === collaborationId,
    );
    return Promise.resolve(row ? { ...row } : null);
  }

  override createPending(
    collaborationId: string,
    confirmDueAt: Date,
  ): Promise<void> {
    if (this.db.deliveries.some((d) => d.collaborationId === collaborationId)) {
      return Promise.reject(new Error('unique violation'));
    }
    this.db.deliveries.push({
      id: uuid(),
      collaborationId,
      status: 'PENDING',
      confirmDueAt,
      confirmedAt: null,
      confirmedBy: null,
      disputeReason: null,
      disputeNote: null,
      disputedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    });
    return Promise.resolve();
  }

  override confirmPending(
    collaborationId: string,
    by: NonNullable<DeliveryConfirmation['confirmedBy']>,
    at: Date,
  ): Promise<boolean> {
    const row = this.db.deliveries.find(
      (d) => d.collaborationId === collaborationId && d.status === 'PENDING',
    );
    if (!row) return Promise.resolve(false);
    Object.assign(row, {
      status: 'CONFIRMED',
      confirmedAt: at,
      confirmedBy: by,
    });
    return Promise.resolve(true);
  }

  override disputePending(
    collaborationId: string,
    input: {
      reason: DeliveryConfirmation['disputeReason'] & string;
      note: string | null;
      at: Date;
    },
  ): Promise<boolean> {
    const row = this.db.deliveries.find(
      (d) => d.collaborationId === collaborationId && d.status === 'PENDING',
    );
    if (!row) return Promise.resolve(false);
    Object.assign(row, {
      status: 'DISPUTED',
      disputeReason: input.reason,
      disputeNote: input.note,
      disputedAt: input.at,
    });
    return Promise.resolve(true);
  }

  override confirmDisputed(
    collaborationId: string,
    at: Date,
  ): Promise<boolean> {
    const row = this.db.deliveries.find(
      (d) => d.collaborationId === collaborationId && d.status === 'DISPUTED',
    );
    if (!row) return Promise.resolve(false);
    Object.assign(row, {
      status: 'CONFIRMED',
      confirmedAt: at,
      confirmedBy: 'OPERATOR',
    });
    return Promise.resolve(true);
  }

  override extendDue(
    collaborationId: string,
    confirmDueAt: Date,
  ): Promise<boolean> {
    const row = this.db.deliveries.find(
      (d) => d.collaborationId === collaborationId && d.status === 'PENDING',
    );
    if (!row) return Promise.resolve(false);
    row.confirmDueAt = confirmDueAt;
    return Promise.resolve(true);
  }

  override listPendingDue(collaborationIds: string[], now: Date) {
    return Promise.resolve(
      this.db.deliveries
        .filter(
          (d) =>
            collaborationIds.includes(d.collaborationId) &&
            d.status === 'PENDING' &&
            d.confirmDueAt.getTime() <= now.getTime(),
        )
        .map((d) => ({
          collaborationId: d.collaborationId,
          status: d.status,
          confirmDueAt: d.confirmDueAt,
          stage: this.db.collaborations.get(d.collaborationId)!.stage,
        })),
    );
  }

  override remove(collaborationId: string): Promise<void> {
    this.db.deliveries = this.db.deliveries.filter(
      (d) => d.collaborationId !== collaborationId,
    );
    return Promise.resolve();
  }
}

export class FakeSettlementsRepository extends SettlementsRepository {
  // 시험이 일부러 실패시킬 때 쓰는 갈고리.
  failMarkPayoutDone = false;

  constructor(private readonly db: FakeMoneyDb) {
    super(null as never);
  }

  override async transaction<T, R>(
    run: (
      tx: Prisma.TransactionClient,
      rollback: (result: R) => never,
    ) => Promise<T>,
  ): Promise<T | R> {
    try {
      return await this.db.atomic(() =>
        run({} as Prisma.TransactionClient, (result: R): never => {
          throw new RolledBack(result);
        }),
      );
    } catch (error) {
      if (error instanceof RolledBack) return error.result as R;
      throw error;
    }
  }

  override lockCollaboration(collaborationId: string): Promise<boolean> {
    return Promise.resolve(this.db.collaborations.has(collaborationId));
  }

  // ---- 조회수 스냅샷 ----
  override findSnapshot(collaborationId: string, dayIndex: number) {
    const row = this.db.snapshots.find(
      (s) => s.collaborationId === collaborationId && s.dayIndex === dayIndex,
    );
    return Promise.resolve(row ? { ...row } : null);
  }

  override listSnapshots(collaborationId: string) {
    return Promise.resolve(
      this.db.snapshots
        .filter((s) => s.collaborationId === collaborationId)
        .sort((a, b) => a.dayIndex - b.dayIndex)
        .map((s) => ({ ...s })),
    );
  }

  override createSnapshotIfAbsent(row: NewSnapshot): Promise<boolean> {
    if (
      this.db.snapshots.some(
        (s) =>
          s.collaborationId === row.collaborationId &&
          s.dayIndex === row.dayIndex,
      )
    ) {
      return Promise.resolve(false);
    }
    this.db.snapshots.push({
      id: uuid(),
      collaborationId: row.collaborationId,
      dayIndex: row.dayIndex,
      views: row.views,
      metrics: row.metrics ?? null,
      takenAt: row.takenAt,
      createdAt: row.takenAt,
      updatedAt: row.takenAt,
      deletedAt: null,
    } as unknown as ViewSnapshot);
    return Promise.resolve(true);
  }

  // ---- 정산 ----
  override findSettlement(collaborationId: string) {
    const row = this.db.settlements.find(
      (s) => s.collaborationId === collaborationId,
    );
    return Promise.resolve(row ? { ...row } : null);
  }

  override createSettlement(row: NewSettlement): Promise<boolean> {
    if (
      this.db.settlements.some((s) => s.collaborationId === row.collaborationId)
    ) {
      return Promise.resolve(false);
    }
    this.db.settlements.push({
      id: uuid(),
      usualViews: null,
      multiplierTenths: null,
      usualReadAt: null,
      evidenceSource: 'CONNECTED_ACCOUNT',
      createdAt: row.calculatedAt,
      updatedAt: row.calculatedAt,
      deletedAt: null,
      ...row,
    } as unknown as Settlement);
    return Promise.resolve(true);
  }

  // 평소 조회수는 처음 한 번만 저장한다(usualReadAt이 비어 있을 때만).
  override saveUsualViews(
    settlementId: string,
    values: {
      usualViews: number | null;
      multiplierTenths: number | null;
      readAt: Date;
    },
  ): Promise<boolean> {
    const row = this.db.settlements.find(
      (s) => s.id === settlementId && s.usualReadAt === null,
    );
    if (!row) return Promise.resolve(false);
    Object.assign(row, {
      usualViews: values.usualViews,
      multiplierTenths: values.multiplierTenths,
      usualReadAt: values.readAt,
    });
    return Promise.resolve(true);
  }

  override findEvidence(collaborationId: string) {
    const row = this.db.evidence.find(
      (e) => e.collaborationId === collaborationId,
    );
    return Promise.resolve(row ? { ...row } : null);
  }

  override findConcludedContractSnapshot(): Promise<unknown> {
    return Promise.resolve(null);
  }

  // ---- 지급 ----
  override createPayoutIfAbsent(row: NewPayout): Promise<void> {
    if (this.db.payouts.some((p) => p.idempotencyKey === row.idempotencyKey)) {
      return Promise.resolve();
    }
    this.db.payouts.push({
      id: uuid(),
      status: 'PENDING',
      externalId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
      ...row,
    });
    return Promise.resolve();
  }

  override findPayoutByKey(idempotencyKey: string) {
    const row = this.db.payouts.find(
      (p) => p.idempotencyKey === idempotencyKey,
    );
    return Promise.resolve(row ? { ...row } : null);
  }

  override findPayoutWithCreator(
    id: string,
  ): Promise<PayoutWithCreator | null> {
    const row = this.db.payouts.find((p) => p.id === id);
    const collaboration =
      row && this.db.collaborations.get(row.collaborationId);
    if (!row || !collaboration) return Promise.resolve(null);
    return Promise.resolve({
      ...row,
      creatorId: collaboration.creatorId,
      commissionerId: collaboration.commissionerId,
      collaborationKind: collaboration.kind,
    });
  }

  override listOverduePendingPayouts(creatorId: string, before: Date) {
    return Promise.resolve(
      this.db.payouts
        .filter(
          (p) =>
            p.status === 'PENDING' &&
            p.scheduledFor.getTime() < before.getTime() &&
            this.db.collaborations.get(p.collaborationId)?.creatorId ===
              creatorId,
        )
        .sort((a, b) => a.scheduledFor.getTime() - b.scheduledFor.getTime())
        .map((p) => ({ ...p })),
    );
  }

  override reschedulePayout(id: string, scheduledFor: Date): Promise<boolean> {
    const row = this.db.payouts.find(
      (p) => p.id === id && p.status === 'PENDING',
    );
    if (!row) return Promise.resolve(false);
    row.scheduledFor = scheduledFor;
    return Promise.resolve(true);
  }

  override markPayoutDone(id: string, externalId: string): Promise<boolean> {
    if (this.failMarkPayoutDone) return Promise.reject(new Error('db down'));
    const row = this.db.payouts.find(
      (p) => p.id === id && p.status === 'PENDING',
    );
    if (!row) return Promise.resolve(false);
    Object.assign(row, { status: 'DONE', externalId });
    return Promise.resolve(true);
  }

  override markPayoutPending(id: string): Promise<boolean> {
    const row = this.db.payouts.find(
      (p) => p.id === id && p.status === 'FAILED',
    );
    if (!row) return Promise.resolve(false);
    row.status = 'PENDING';
    return Promise.resolve(true);
  }

  override markPayoutFailed(id: string): Promise<boolean> {
    const row = this.db.payouts.find(
      (p) => p.id === id && p.status === 'PENDING',
    );
    if (!row) return Promise.resolve(false);
    row.status = 'FAILED';
    return Promise.resolve(true);
  }

  // ---- 환급 ----
  override createRefundIfAbsent(row: NewRefund): Promise<void> {
    if (this.db.refunds.some((r) => r.idempotencyKey === row.idempotencyKey)) {
      return Promise.resolve();
    }
    this.db.refunds.push({
      id: uuid(),
      status: 'PENDING',
      externalId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
      ...row,
    });
    return Promise.resolve();
  }

  override findRefundByKey(idempotencyKey: string) {
    const row = this.db.refunds.find(
      (r) => r.idempotencyKey === idempotencyKey,
    );
    return Promise.resolve(row ? { ...row } : null);
  }

  override findRefundById(id: string) {
    const row = this.db.refunds.find((r) => r.id === id);
    return Promise.resolve(row ? { ...row } : null);
  }

  override markRefundDone(id: string, externalId: string): Promise<boolean> {
    const row = this.db.refunds.find(
      (r) => r.id === id && (r.status === 'PENDING' || r.status === 'FAILED'),
    );
    if (!row) return Promise.resolve(false);
    Object.assign(row, { status: 'DONE', externalId });
    return Promise.resolve(true);
  }
}
