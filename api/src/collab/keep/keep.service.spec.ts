import { AppError } from '../../core/common/errors/app-error';
import { ContentDraftPort } from '../../core/integrations/content-draft/content-draft.port';
import { FakeClock } from '../../../test/support/fake-clock';
import { KeepContextService } from './keep-context.service';
import { DAILY_GREETING_LIMIT, KeepService } from './keep.service';
import { KeepEntryWithCollaboration, KeepRepository } from './keep.repository';

const OWNER = '00000000-0000-4000-8000-0000000000a1';
const ENTRY = '00000000-0000-4000-8000-0000000000e1';
const COLLAB = '00000000-0000-4000-8000-0000000000c1';
const ROOM = '00000000-0000-4000-8000-0000000000d1';
const NOW = new Date('2026-11-11T03:00:00.000Z');

function build(
  opts: {
    claim?: boolean;
    roomStatus?: 'OPEN' | 'CLOSED' | null;
    port?: () => Promise<string>;
  } = {},
) {
  const calls = { claims: [] as unknown[][], releases: [] as unknown[][] };
  const row = {
    id: ENTRY,
    ownerId: OWNER,
    collaborationId: COLLAB,
    kind: 'COMPLETED',
    collaboration: { id: COLLAB, kind: 'STORE_OFFER' },
  } as unknown as KeepEntryWithCollaboration;
  const repository = {
    findOwned: (ownerId: string, id: string) =>
      Promise.resolve(ownerId === OWNER && id === ENTRY ? row : null),
    rooms: () =>
      Promise.resolve(
        opts.roomStatus === null
          ? new Map()
          : new Map([
              [COLLAB, { id: ROOM, status: opts.roomStatus ?? 'OPEN' }],
            ]),
      ),
    claimGreeting: (...args: unknown[]) => {
      calls.claims.push(args);
      return Promise.resolve(opts.claim ?? true);
    },
    releaseGreeting: (...args: unknown[]) => {
      calls.releases.push(args);
      return Promise.resolve();
    },
  } as unknown as KeepRepository;
  const context = {
    contextsFor: () =>
      Promise.resolve(
        new Map([
          [
            COLLAB,
            {
              myName: '하루 한 컵',
              counterpart: { name: '모카' },
              contextLabel: '여름 룩북',
              step: null,
            },
          ],
        ]),
      ),
  } as unknown as KeepContextService;
  const port = {
    generateGreeting: opts.port ?? (() => Promise.resolve('안녕하세요')),
  } as unknown as ContentDraftPort;
  const service = new KeepService(
    repository,
    context,
    port,
    new FakeClock(NOW),
  );
  return { service, calls };
}

const refusal = async (promise: Promise<unknown>): Promise<AppError> => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) return error;
    throw error;
  }
  throw new Error('거절되지 않았어요.');
};

describe('KeepService greeting', () => {
  it('claims one of the ten daily tries by the Korean date before writing', async () => {
    const t = build();
    expect(await t.service.createGreeting(OWNER, ENTRY)).toEqual({
      conversationId: ROOM,
      text: '안녕하세요',
    });
    expect(t.calls.claims).toEqual([
      [OWNER, ENTRY, '2026-11-11', NOW, DAILY_GREETING_LIMIT],
    ]);
    expect(t.calls.releases).toEqual([]);
  });

  it('cuts a long greeting to 300 characters and trims the ends', async () => {
    const t = build({ port: () => Promise.resolve(`  ${'가'.repeat(450)}  `) });
    const { text } = await t.service.createGreeting(OWNER, ENTRY);
    expect(Array.from(text)).toHaveLength(300);
    expect(text.startsWith('가')).toBe(true);
  });

  it('counts a character outside the basic plane as one', async () => {
    const t = build({ port: () => Promise.resolve('😀'.repeat(310)) });
    expect(
      Array.from((await t.service.createGreeting(OWNER, ENTRY)).text),
    ).toHaveLength(300);
  });

  it('answers 429 without writing when the daily tries are used up', async () => {
    const t = build({ claim: false });
    const error = await refusal(t.service.createGreeting(OWNER, ENTRY));
    expect(error.code).toBe('RATE_LIMITED');
    expect(error.message).toBe('오늘은 더 만들 수 없어요.');
    expect(t.calls.releases).toEqual([]);
  });

  it('answers 409 and gives the try back when the port fails or writes nothing', async () => {
    for (const port of [
      () => Promise.reject(new Error('down')),
      () => Promise.resolve('   '),
    ]) {
      const t = build({ port });
      const error = await refusal(t.service.createGreeting(OWNER, ENTRY));
      expect(error.code).toBe('CONFLICT');
      expect(error.message).toBe(
        '메시지를 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.',
      );
      expect(t.calls.releases).toEqual([[ENTRY, OWNER, '2026-11-11', NOW]]);
    }
  });

  it('refuses a closed or missing conversation before using a try', async () => {
    for (const roomStatus of ['CLOSED', null] as const) {
      const t = build({ roomStatus });
      const error = await refusal(t.service.createGreeting(OWNER, ENTRY));
      expect(error.code).toBe('CONFLICT');
      expect(error.message).toBe('대화가 종료돼 메시지를 만들 수 없어요.');
      expect(t.calls.claims).toEqual([]);
    }
  });

  it('answers 404 for another user entry and a malformed id', async () => {
    const t = build();
    const other = '00000000-0000-4000-8000-0000000000b2';
    expect((await refusal(t.service.createGreeting(other, ENTRY))).code).toBe(
      'NOT_FOUND',
    );
    expect((await refusal(t.service.createGreeting(OWNER, 'nope'))).code).toBe(
      'NOT_FOUND',
    );
    expect(t.calls.claims).toEqual([]);
  });
});
