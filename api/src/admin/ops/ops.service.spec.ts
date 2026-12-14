import { Prisma } from '@prisma/client';
import { FakeClock } from '../../../test/support/fake-clock';
import { AppError } from '../../core/common/errors/app-error';
import { PlaceLinksService } from '../../matching/place-links/place-links.service';
import { OpsError } from './ops-error';
import { NewAuditRow, OpsRepository } from './ops.repository';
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

  it('refuses the featured post content commands without operator and reason or with a bad id before touching anything', async () => {
    const commands = [
      (a: typeof actor, id = ID) => service.unhideContent(id, a),
      (a: typeof actor, id = ID) => service.deleteContent(id, a),
      (a: typeof actor, id = ID) => service.resolveContentReports(id, a),
    ];
    for (const run of commands) {
      await expect(
        run({ operator: '', reason: '확인' }),
      ).rejects.toBeInstanceOf(OpsError);
      await expect(
        run({ operator: '김운영', reason: ' ' }),
      ).rejects.toBeInstanceOf(OpsError);
      await expect(run(actor, 'abc')).rejects.toThrow(/id 형식/);
    }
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
      trap as never,
      trap as never,
      trap as never,
      trap as never,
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
    // 멈춘(HALTED) 행이어야 단계 검사가 아니라 종류 검사가 막는 것을 본다(HALTED는 가게 오퍼라면 강제 지급이 열리는 단계다).
    const { ops, moneyMoves } = build(HALTED_BRAND);
    await expect(ops.forcePayout(ID, 50000, actor)).rejects.toBeInstanceOf(
      OpsError,
    );
    expect(moneyMoves).toEqual([]);
  });
});

// 연결 줄 규칙은 PlaceLinksService 시험이 본다. 여기서는 운영 명령이 입력을 거르고, 서비스를 같은 트랜잭션에서 부르고,
// 감사 기록 한 줄을 남기고, 서비스의 거절을 운영자 문구(OpsError)로 바꾸는 것만 본다.
describe('OpsService place link commands', () => {
  const LINK = '33333333-3333-4333-8333-333333333333';
  const STORE = '44444444-4444-4444-8444-444444444444';
  const TX = { marker: 'tx' } as unknown as Prisma.TransactionClient;

  class FakeOpsRepository extends OpsRepository {
    readonly audits: NewAuditRow[] = [];

    constructor() {
      super(null as never);
    }

    transaction<T>(
      run: (tx: Prisma.TransactionClient) => Promise<T>,
    ): Promise<T> {
      return run(TX);
    }

    writeAudit(row: NewAuditRow): Promise<void> {
      this.audits.push(row);
      return Promise.resolve();
    }
  }

  class FakePlaceLinks {
    readonly calls: unknown[][] = [];
    failure: AppError | null = null;

    private run(...args: unknown[]): Promise<void> {
      this.calls.push(args);
      return this.failure ? Promise.reject(this.failure) : Promise.resolve();
    }

    revokeByOperator(linkId: string, tx: unknown) {
      return this.run('revoke', linkId, tx);
    }

    linkByOperator(
      storeId: string,
      source: string,
      externalId: string,
      tx: unknown,
    ) {
      return this.run('link', storeId, source, externalId, tx);
    }
  }

  function setup() {
    const repository = new FakeOpsRepository();
    const placeLinks = new FakePlaceLinks();
    const ops = new OpsService(
      repository,
      trap as never,
      trap as never,
      trap as never,
      trap as never,
      trap as never,
      trap as never,
      trap as never,
      trap as never,
      new FakeClock(new Date('2026-12-03T03:00:00.000Z')),
      trap as never,
      trap as never,
      trap as never,
      trap as never,
      trap as never,
      trap as never,
      placeLinks as unknown as PlaceLinksService,
      trap as never,
      trap as never,
      trap as never,
      trap as never,
      trap as never,
      trap as never,
    );
    return { ops, repository, placeLinks };
  }

  it('revokes a place link and writes an audit row', async () => {
    const { ops, repository, placeLinks } = setup();
    const result = await ops.revokePlaceLink(LINK, actor);
    expect(placeLinks.calls).toEqual([['revoke', LINK, TX]]);
    expect(repository.audits).toEqual([
      {
        command: 'place-link-revoke',
        collaborationId: null,
        operator: '김운영',
        operatorId: null,
        reason: '확인 후 처리',
        detail: { linkId: LINK },
        createdAt: new Date('2026-12-03T03:00:00.000Z'),
      },
    ]);
    expect(result.warnings).toEqual([]);
    expect(result.lines.join(' ')).toContain(LINK);
  });

  it('links a place for a store and writes an audit row without the external id', async () => {
    const { ops, repository, placeLinks } = setup();
    await ops.linkPlace(
      STORE,
      'POST_URL',
      ' https://blog.naver.com/a/1 ',
      actor,
    );
    // 외부 ID는 앞뒤 공백만 지우고 넘긴다(대소문자는 그대로).
    expect(placeLinks.calls).toEqual([
      ['link', STORE, 'POST_URL', 'https://blog.naver.com/a/1', TX],
    ]);
    expect(repository.audits).toHaveLength(1);
    expect(repository.audits[0]).toMatchObject({
      command: 'place-link-link',
      collaborationId: null,
      detail: { storeId: STORE, source: 'POST_URL' },
    });
    // 글 주소는 감사 기록에 옮겨 적지 않는다.
    expect(JSON.stringify(repository.audits[0].detail)).not.toContain('blog');
  });

  it('refuses to link a place already linked to another store and writes no audit row', async () => {
    const { ops, repository, placeLinks } = setup();
    placeLinks.failure = new AppError(
      'CONFLICT',
      '다른 가게에 이미 연결된 곳이에요.',
    );
    await expect(
      ops.linkPlace(STORE, 'NAVER_PLACE', '1001', actor),
    ).rejects.toThrow(new OpsError('다른 가게에 이미 연결된 곳이에요.'));
    await expect(
      ops.linkPlace(STORE, 'NAVER_PLACE', '1001', actor),
    ).rejects.toBeInstanceOf(OpsError);
    expect(repository.audits).toEqual([]);
  });

  it('accepts an external id of exactly 500 characters and passes it on', async () => {
    const { ops, placeLinks } = setup();
    const external = 'a'.repeat(500);
    await ops.linkPlace(STORE, 'NAVER_PLACE', external, actor);
    expect(placeLinks.calls).toEqual([
      ['link', STORE, 'NAVER_PLACE', external, TX],
    ]);
  });

  it('tells the operator when a post url cannot be normalized and writes no audit row', async () => {
    // POST_URL 정규화는 연결 모듈이 한다. 알아볼 수 없는 주소의 거절은 운영자 문구로 그대로 전해진다.
    const { ops, repository, placeLinks } = setup();
    placeLinks.failure = new AppError(
      'CONFLICT',
      '게시글 주소를 알아볼 수 없어요. 네이버 블로그나 티스토리 글 주소를 넣어 주세요.',
    );
    await expect(
      ops.linkPlace(STORE, 'POST_URL', 'https://example.com/a/1', actor),
    ).rejects.toThrow(
      new OpsError(
        '게시글 주소를 알아볼 수 없어요. 네이버 블로그나 티스토리 글 주소를 넣어 주세요.',
      ),
    );
    expect(repository.audits).toEqual([]);
  });

  it('turns a refusal of the link service into an operator message for revoke too', async () => {
    const { ops, repository, placeLinks } = setup();
    placeLinks.failure = new AppError('NOT_FOUND', '연결을 찾을 수 없어요.');
    await expect(ops.revokePlaceLink(LINK, actor)).rejects.toBeInstanceOf(
      OpsError,
    );
    expect(repository.audits).toEqual([]);
  });

  it('refuses both commands without operator and reason or with bad input before touching anything', async () => {
    const noWho = { operator: '', reason: '확인' };
    await expect(ops0().revokePlaceLink(LINK, noWho)).rejects.toBeInstanceOf(
      OpsError,
    );
    await expect(
      ops0().linkPlace(STORE, 'NAVER_PLACE', '1', {
        operator: '김운영',
        reason: ' ',
      }),
    ).rejects.toBeInstanceOf(OpsError);
    await expect(ops0().revokePlaceLink('abc', actor)).rejects.toThrow(
      /id 형식/,
    );
    await expect(
      ops0().linkPlace('abc', 'NAVER_PLACE', '1', actor),
    ).rejects.toThrow(/id 형식/);
    await expect(ops0().linkPlace(STORE, 'NAVER', '1', actor)).rejects.toThrow(
      /NAVER_PLACE/,
    );
    await expect(
      ops0().linkPlace(STORE, 'NAVER_PLACE', '   ', actor),
    ).rejects.toThrow(/--external/);
    await expect(
      ops0().linkPlace(STORE, 'NAVER_PLACE', 'a'.repeat(501), actor),
    ).rejects.toThrow(/--external/);
  });

  // 입력 검사만 보는 시험이라 모든 의존성이 함정이다.
  function ops0(): OpsService {
    return service;
  }
});

describe('OpsService unbind-channel', () => {
  const CREATOR = '55555555-5555-4555-8555-555555555555';
  const TX = { marker: 'tx' } as unknown as Prisma.TransactionClient;
  const NOW = new Date('2026-12-15T03:00:00.000Z');

  class FakeOpsRepository extends OpsRepository {
    readonly audits: NewAuditRow[] = [];
    transactions = 0;

    constructor() {
      super(null as never);
    }

    transaction<T>(
      run: (tx: Prisma.TransactionClient) => Promise<T>,
    ): Promise<T> {
      this.transactions += 1;
      return run(TX);
    }

    writeAudit(row: NewAuditRow): Promise<void> {
      this.audits.push(row);
      return Promise.resolve();
    }
  }

  class FakeCreators {
    readonly calls: unknown[][] = [];
    bound = true;

    unbindChannel(creatorId: string, platform: string, tx: unknown) {
      this.calls.push([creatorId, platform, tx]);
      const changed = this.bound;
      this.bound = false;
      return Promise.resolve(changed);
    }
  }

  function setup() {
    const repository = new FakeOpsRepository();
    const creators = new FakeCreators();
    const ops = new OpsService(
      repository,
      trap as never,
      trap as never,
      trap as never,
      trap as never,
      trap as never,
      trap as never,
      trap as never,
      trap as never,
      new FakeClock(NOW),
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
      creators as never,
    );
    return { ops, repository, creators };
  }

  it('unbinds the channel and writes an audit row in the same transaction', async () => {
    const { ops, repository, creators } = setup();
    const result = await ops.unbindChannel(CREATOR, 'YOUTUBE', {
      ...actor,
      operatorId: 'op-1',
    });
    expect(creators.calls).toEqual([[CREATOR, 'YOUTUBE', TX]]);
    expect(repository.transactions).toBe(1);
    expect(repository.audits).toEqual([
      {
        command: 'unbind-channel',
        collaborationId: null,
        operator: '김운영',
        operatorId: 'op-1',
        reason: '확인 후 처리',
        detail: { creatorId: CREATOR, platform: 'YOUTUBE', unbound: true },
        createdAt: NOW,
      },
    ]);
    expect(result.warnings).toEqual([]);
    expect(result.lines.join('\n')).toContain('채널 묶기를 풀었어요');
  });

  it('says nothing was bound and still records the attempt', async () => {
    const { ops, repository, creators } = setup();
    creators.bound = false;
    const result = await ops.unbindChannel(CREATOR, 'YOUTUBE', actor);
    expect(result.lines.join('\n')).toContain('묶인 채널이 없어요');
    expect(repository.audits).toHaveLength(1);
    expect(repository.audits[0].detail).toMatchObject({ unbound: false });
  });

  it('keeps the channel id out of the audit row', async () => {
    const { ops, repository } = setup();
    await ops.unbindChannel(CREATOR, 'YOUTUBE', actor);
    expect(JSON.stringify(repository.audits[0].detail)).not.toMatch(/UC/);
  });

  it('refuses a bad id, another platform, or a missing operator or reason before touching anything', async () => {
    const { ops, repository, creators } = setup();
    await expect(ops.unbindChannel('abc', 'YOUTUBE', actor)).rejects.toThrow(
      /id 형식/,
    );
    await expect(
      ops.unbindChannel(CREATOR, 'INSTAGRAM', actor),
    ).rejects.toThrow(/YOUTUBE/);
    await expect(
      ops.unbindChannel(CREATOR, 'YOUTUBE', { operator: '', reason: '확인' }),
    ).rejects.toBeInstanceOf(OpsError);
    await expect(
      ops.unbindChannel(CREATOR, 'YOUTUBE', {
        operator: '김운영',
        reason: ' ',
      }),
    ).rejects.toBeInstanceOf(OpsError);
    expect(repository.transactions).toBe(0);
    expect(creators.calls).toEqual([]);
    expect(repository.audits).toEqual([]);
  });
});
