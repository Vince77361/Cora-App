import type { Collaboration, CollaborationStage } from '@prisma/client';
import type { CollaborationsRepository } from '../../collaborations/collaborations.repository';
import type { CreatorsService } from '../../creators/creators.service';
import type {
  NotificationsService,
  NotifyInput,
} from '../../notifications/notifications.service';
import type {
  DraftWithParts,
  DraftsRepository,
} from '../drafts/drafts.repository';
import { DraftBrandReminderHandler } from './draft-brand-reminder.handler';

const COLLAB = '00000000-0000-4000-8000-0000000000c1';
const DRAFT = '00000000-0000-4000-8000-0000000000d1';
const NEWER = '00000000-0000-4000-8000-0000000000d2';
const CREATOR = 'creator-1';
const BRAND = 'brand-1';
const SUBMITTED_AT = new Date('2026-11-11T03:00:00.000Z');

function build(
  opts: {
    stage?: CollaborationStage;
    kind?: Collaboration['kind'];
    status?: DraftWithParts['status'];
    latestId?: string;
    approvedAt?: Date | null;
    brandActivityAt?: Date | null;
    noApprovalRow?: boolean;
    otherCollaboration?: boolean;
    noDraft?: boolean;
    noActor?: boolean;
  } = {},
) {
  const sent: NotifyInput[] = [];
  const handler = new DraftBrandReminderHandler(
    {
      findById: () =>
        Promise.resolve({
          id: COLLAB,
          kind: opts.kind ?? 'BRAND_CONTRACT',
          stage: opts.stage ?? 'REVIEWING',
          creatorId: CREATOR,
          commissionerId: BRAND,
        } as Collaboration),
    } as unknown as CollaborationsRepository,
    {
      findById: () =>
        Promise.resolve(
          opts.noDraft
            ? null
            : ({
                id: DRAFT,
                collaborationId: opts.otherCollaboration ? 'other' : COLLAB,
                version: 2,
                status: opts.status ?? 'SUBMITTED',
                submittedAt: SUBMITTED_AT,
                approval: opts.noApprovalRow
                  ? null
                  : {
                      approvedAt: opts.approvedAt ?? null,
                      lastBrandActivityAt: opts.brandActivityAt ?? null,
                    },
              } as unknown as DraftWithParts),
        ),
      latestSubmitted: () =>
        Promise.resolve({ id: opts.latestId ?? DRAFT, version: 2 }),
    } as unknown as DraftsRepository,
    {
      getActor: () =>
        Promise.resolve(
          opts.noActor
            ? null
            : { userId: CREATOR, name: '하루 한 컵', photoPath: 'p.jpg' },
        ),
    } as unknown as CreatorsService,
    {
      notify: (input: NotifyInput) => {
        sent.push(input);
        return Promise.resolve();
      },
    } as unknown as NotificationsService,
  );
  return { handler, sent };
}

const payload = { collaborationId: COLLAB, draftId: DRAFT };

describe('DraftBrandReminderHandler', () => {
  it('reminds the brand once about the latest draft that nobody reacted to', async () => {
    const { handler, sent } = build();
    await handler.run(payload);
    expect(sent).toEqual([
      {
        userId: BRAND,
        role: 'BRAND',
        kind: 'DRAFT_BRAND_REMINDER',
        actor: { userId: CREATOR, name: '하루 한 컵', photoPath: 'p.jpg' },
        params: { version: 2 },
        target: { kind: 'DRAFT_REVIEW', id: DRAFT },
        dedupeKey: `draft-reminder:${DRAFT}`,
      },
    ]);
  });

  it('falls back to a plain creator name when the profile is gone', async () => {
    const { handler, sent } = build({ noActor: true });
    await handler.run(payload);
    expect(sent[0].actor).toEqual({
      userId: CREATOR,
      name: '크리에이터',
      photoPath: null,
    });
  });

  it('counts a brand activity before the submission as no reaction', async () => {
    const { handler, sent } = build({
      brandActivityAt: new Date(SUBMITTED_AT.getTime() - 1000),
    });
    await handler.run(payload);
    expect(sent).toHaveLength(1);
  });

  it('does nothing after a brand comment, ad confirmation or extra allowance since the submission', async () => {
    const { handler, sent } = build({
      brandActivityAt: new Date(SUBMITTED_AT.getTime() + 60_000),
    });
    await handler.run(payload);
    expect(sent).toEqual([]);
  });

  it('does nothing after the publication was approved', async () => {
    const { handler, sent } = build({ approvedAt: SUBMITTED_AT });
    await handler.run(payload);
    expect(sent).toEqual([]);
  });

  it('does nothing when a newer version exists', async () => {
    const { handler, sent } = build({ latestId: NEWER });
    await handler.run(payload);
    expect(sent).toEqual([]);
  });

  it.each<CollaborationStage>([
    'CONTRACTED',
    'GUIDED',
    'APPROVED',
    'PUBLISHED',
    'HALTED',
    'DROPPED',
    'SETTLED',
  ])('does nothing when the stage is %s', async (stage) => {
    const { handler, sent } = build({ stage });
    await handler.run(payload);
    expect(sent).toEqual([]);
  });

  it('does nothing for a store collaboration, a draft that is not submitted, one of another collaboration or a missing one', async () => {
    for (const opts of [
      { kind: 'STORE_OFFER' as const },
      { status: 'ABANDONED' as const },
      { status: 'UPLOADING' as const },
      { otherCollaboration: true },
      { noDraft: true },
    ]) {
      const { handler, sent } = build(opts);
      await handler.run(payload);
      expect(sent).toEqual([]);
    }
  });

  it('fails a job that carries no draft id so the queue shows it', async () => {
    const { handler, sent } = build();
    await expect(handler.run({ collaborationId: COLLAB })).rejects.toThrow(
      'draftId',
    );
    expect(sent).toEqual([]);
  });
});
