import { CollaborationStage } from '@prisma/client';
import { AppError } from '../../core/common/errors/app-error';
import { FakeClock } from '../../../test/support/fake-clock';
import type {
  AdminReadRepository,
  CollaborationPageQuery,
  CollaborationRecord,
  PageCursor,
  ReportRecord,
} from './admin-read.repository';
import {
  AdminReadService,
  decodeCursor,
  dueAtOf,
  encodeCursor,
  HIDDEN_TEXT,
  maskContacts,
  stageLabelOf,
  stagesOf,
} from './admin-read.service';
import type { OpsRunner } from '../ops/ops.runner';
import type { AdminOperator } from './admin-session.guard';

const T0 = new Date('2026-12-01T03:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const ID = '0b6f1c2e-3a4d-4e5f-8a9b-0c1d2e3f4a5b';

function record(over: Partial<CollaborationRecord> = {}): CollaborationRecord {
  return {
    id: ID,
    kind: 'STORE_OFFER',
    stage: 'FUNDED',
    haltedReason: null,
    submitDueAt: new Date(T0.getTime() + 14 * DAY),
    countingEndsAt: null,
    updatedAt: T0,
    offerId: null,
    storeName: '하루 한 컵',
    delivery: null,
    escrowAmount: null,
    ...over,
  };
}

const operatorOf = (role: AdminOperator['role']): AdminOperator => ({
  id: 'op-1',
  login: 'ops.kim',
  displayName: '김운영',
  role,
});

// 서비스가 부르는 읽기만 흉내 낸다. 받은 질의를 남겨 서비스가 저장소에 무엇을 넘겼는지 본다.
class FakeAdminReadRepository {
  collaborations: CollaborationRecord[] = [];
  reports: ReportRecord[] = [];
  pageQueries: CollaborationPageQuery[] = [];

  collaborationPage(
    query: CollaborationPageQuery,
  ): Promise<CollaborationRecord[]> {
    this.pageQueries.push(query);
    return Promise.resolve(this.collaborations.slice(0, query.take));
  }

  collaboration(id: string): Promise<CollaborationRecord | null> {
    return Promise.resolve(
      this.collaborations.find((c) => c.id === id) ?? null,
    );
  }

  auditOfCollaboration() {
    return Promise.resolve([]);
  }

  conversationOf() {
    return Promise.resolve(null);
  }

  disputeReasons: string[] = [];
  disputeReasonCalls = 0;
  disputeReasonsOf(): Promise<string[]> {
    this.disputeReasonCalls += 1;
    // DB에서 읽은 것처럼 그때의 사본이다(뒤에 생긴 사유는 들어 있지 않다).
    return Promise.resolve([...this.disputeReasons]);
  }

  reportPage(query: { take: number }): Promise<ReportRecord[]> {
    return Promise.resolve(this.reports.slice(0, query.take));
  }
}

class FakeOpsRunner {
  output = ['협업 줄'];
  calls: string[][] = [];
  // show가 도는 사이(출력을 만들기 직전) 일어난 일을 흉내 낸다.
  during: (() => void) | null = null;
  execute(command: {
    spec: { name: string };
    values: Record<string, unknown>;
  }) {
    this.calls.push([command.spec.name, String(command.values.collaboration)]);
    return Promise.resolve().then(() => {
      this.during?.();
      return { exitCode: 0, output: this.output };
    });
  }
}

describe('AdminReadService', () => {
  let repository: FakeAdminReadRepository;
  let runner: FakeOpsRunner;
  let service: AdminReadService;

  beforeEach(() => {
    repository = new FakeAdminReadRepository();
    runner = new FakeOpsRunner();
    service = new AdminReadService(
      repository as unknown as AdminReadRepository,
      runner as unknown as OpsRunner,
      new FakeClock(T0),
    );
  });

  it('labels a counting collaboration waiting for delivery confirmation and uses the confirm due time', () => {
    const confirmDueAt = new Date(T0.getTime() + 3 * DAY);
    const r = record({
      stage: 'COUNTING',
      countingEndsAt: null,
      delivery: { status: 'PENDING', confirmDueAt },
    });
    expect(stageLabelOf(r)).toBe('집계 중 · 납품 확인 대기');
    expect(dueAtOf(r)).toEqual(confirmDueAt);
  });

  it('uses the counting end while counting and the submit due time before that', () => {
    const countingEndsAt = new Date(T0.getTime() + 7 * DAY);
    const counting = record({
      stage: 'COUNTING',
      countingEndsAt,
      delivery: { status: 'CONFIRMED', confirmDueAt: T0 },
    });
    expect(stageLabelOf(counting)).toBe('집계 중');
    expect(dueAtOf(counting)).toEqual(countingEndsAt);
    expect(dueAtOf(record())).toEqual(record().submitDueAt);
    // 끝났거나 멈춘 협업에는 기한이 없다.
    expect(dueAtOf(record({ stage: 'SETTLED' }))).toBeNull();
    expect(dueAtOf(record({ stage: 'HALTED' }))).toBeNull();
  });

  it('gives every stage a Korean label', () => {
    for (const stage of Object.values(CollaborationStage)) {
      expect(stageLabelOf(record({ stage }))).toMatch(/[가-힣]/);
    }
  });

  it('maps the stage filters to stages', () => {
    expect(stagesOf('all')).toBeNull();
    expect(stagesOf('halted')).toEqual(['HALTED']);
    expect(stagesOf('ended')!.sort()).toEqual(
      ['CANCELLED', 'DROPPED', 'REFUNDED', 'SETTLED'].sort(),
    );
    const active = stagesOf('active')!;
    expect(active).toContain('FUNDED');
    expect(active).toContain('NEGOTIATING');
    expect(active).not.toContain('HALTED');
    expect(active).not.toContain('SETTLED');
  });

  it('round trips a cursor and rejects a broken one', () => {
    const cursor: PageCursor = { at: T0, id: ID };
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
    for (const bad of [
      'not-a-cursor',
      Buffer.from('2026-12-01T03:00:00.000Z|x').toString('base64url'),
      Buffer.from(`yesterday|${ID}`).toString('base64url'),
    ]) {
      expect(() => decodeCursor(bad)).toThrow(AppError);
    }
  });

  it('masks phone numbers, emails and account numbers in the reporter note', () => {
    expect(
      maskContacts(
        '번호 010-0000-1234, 메일 a.b@example.com, 계좌 110 123 456789 로',
      ),
    ).toBe('번호 [연락처 가림], 메일 [연락처 가림], 계좌 [연락처 가림] 로');
    // 짧은 숫자(금액·날짜)는 그대로 둔다.
    expect(maskContacts('3만 원을 12월 3일에')).toBe('3만 원을 12월 3일에');
    // 괄호로 지역 번호를 묶어 써도 하나의 번호로 본다.
    expect(maskContacts('전화 (010) 1234-5678 주세요')).toBe(
      '전화 [연락처 가림] 주세요',
    );
  });

  it('gives the reporter note only to operators and admins', async () => {
    repository.reports = [
      {
        id: 'r1',
        createdAt: T0,
        targetKind: 'USER',
        reason: 'ABUSE',
        detail: '010-0000-1234로 연락하래요',
        collaborationId: null,
        conversationId: null,
      },
    ];
    const viewer = await service.reports(
      { resolved: 'false' },
      operatorOf('VIEWER'),
    );
    expect(viewer.items[0].detail).toBeNull();
    const operator = await service.reports({}, operatorOf('OPERATOR'));
    expect(operator.items[0].detail).toBe('[연락처 가림]로 연락하래요');
  });

  it('returns the next cursor only when there is another page', async () => {
    repository.collaborations = Array.from({ length: 51 }, (_, i) =>
      record({
        id: `0b6f1c2e-3a4d-4e5f-8a9b-${String(i).padStart(12, '0')}`,
        updatedAt: new Date(T0.getTime() - i * 1000),
      }),
    );
    const page = await service.collaborations({ stage: 'halted', q: 'AB12' });
    expect(page.items).toHaveLength(50);
    expect(decodeCursor(page.nextCursor!)).toEqual({
      at: new Date(page.items[49].updatedAt),
      id: page.items[49].id,
    });
    // 한 개 더 읽어 다음 쪽이 있는지 안다. id 검색은 소문자로 맞춘다.
    expect(repository.pageQueries[0]).toMatchObject({
      take: 51,
      stages: ['HALTED'],
      idPrefix: 'ab12',
      after: null,
    });

    repository.collaborations = repository.collaborations.slice(0, 3);
    expect((await service.collaborations({})).nextCursor).toBeNull();
  });

  it('titles a collaboration by the store name only, never by a campaign or brand name', async () => {
    // 저장소가 옛 캠페인·브랜드 값을 실어 보내도(지금은 읽지 않는다) 제목에 쓰지 않는다.
    const oldNames = { campaignHeadline: '여름 캠페인', brandName: '모아브' };
    repository.collaborations = [
      record({ ...(oldNames as object) }),
      record({
        id: '0b6f1c2e-3a4d-4e5f-8a9b-000000000002',
        kind: 'BRAND_CONTRACT',
        storeName: null,
        ...(oldNames as object),
      }),
    ];
    const page = await service.collaborations({});
    expect(page.items.map((r) => r.title)).toEqual(['하루 한 컵', '가게']);
  });

  it('answers not found for a missing collaboration without running show', async () => {
    await expect(
      service.collaboration(ID, operatorOf('VIEWER')),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(runner.calls).toEqual([]);
    repository.collaborations = [
      record({ stage: 'HALTED', haltedReason: 'X' }),
    ];
    const detail = await service.collaboration(ID, operatorOf('VIEWER'));
    expect(runner.calls).toEqual([['show', ID]]);
    expect(detail).toMatchObject({ haltedReason: 'X', showLines: ['협업 줄'] });
    // 멈추지 않은 협업의 지난 사유는 내지 않는다(웹이 납품 이의 버튼을 잘못 그리지 않게).
    repository.collaborations = [
      record({ stage: 'FUNDED', haltedReason: 'X' }),
    ];
    expect(
      (await service.collaboration(ID, operatorOf('VIEWER'))).haltedReason,
    ).toBeNull();
  });

  it('hides settlement dispute reasons in the show lines from a viewer only', async () => {
    repository.collaborations = [record({ stage: 'COUNTING' })];
    repository.disputeReasons = ['010-0000-1234로 연락 주세요', '연락'];
    runner.output = [
      `협업 ${ID}`,
      '  2026-12-01 12:00 KST 사유: 010-0000-1234로 연락 주세요 / 처리 전',
      '  2026-12-01 13:00 KST 사유: 연락 / 처리 전',
    ];
    const viewer = await service.collaboration(ID, operatorOf('VIEWER'));
    expect(viewer.showLines).toEqual([
      `협업 ${ID}`,
      `  2026-12-01 12:00 KST 사유: ${HIDDEN_TEXT} / 처리 전`,
      `  2026-12-01 13:00 KST 사유: ${HIDDEN_TEXT} / 처리 전`,
    ]);
    for (const role of ['OPERATOR', 'ADMIN'] as const) {
      const calls = repository.disputeReasonCalls;
      const seen = await service.collaboration(ID, operatorOf(role));
      expect(seen.showLines).toEqual(runner.output);
      // 운영자에게는 사유를 읽지도 않는다.
      expect(repository.disputeReasonCalls).toBe(calls);
    }
  });

  it('reads the dispute reasons after show so a reason filed meanwhile is still hidden from a viewer', async () => {
    repository.collaborations = [record({ stage: 'COUNTING' })];
    // show가 도는 사이 이의가 새로 들어와 show 출력에 실렸다.
    runner.during = () => {
      repository.disputeReasons = ['010-0000-5678로 전화 주세요'];
    };
    runner.output = [
      `협업 ${ID}`,
      '  2026-12-01 12:00 KST 사유: 010-0000-5678로 전화 주세요 / 처리 전',
    ];
    const viewer = await service.collaboration(ID, operatorOf('VIEWER'));
    expect(viewer.showLines).toEqual([
      `협업 ${ID}`,
      `  2026-12-01 12:00 KST 사유: ${HIDDEN_TEXT} / 처리 전`,
    ]);
  });
});
