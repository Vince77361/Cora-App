import type { Collaboration, CollaborationStage } from '@prisma/client';
import type { CollaborationsRepository } from '../../collaborations/collaborations.repository';
import type { NotifyInput } from '../../notifications/notifications.service';
import type { NotificationsService } from '../../notifications/notifications.service';
import type { DraftsRepository } from '../drafts/drafts.repository';
import { DraftDueReminderHandler } from './draft-due-reminder.handler';

const COLLAB = '00000000-0000-4000-8000-0000000000c1';
const CREATOR = 'creator-1';
const BRAND = 'brand-1';

function build(
  opts: {
    stage?: CollaborationStage;
    kind?: Collaboration['kind'];
    submitted?: number;
    missing?: boolean;
  } = {},
) {
  const sent: NotifyInput[] = [];
  const collaboration = {
    id: COLLAB,
    kind: opts.kind ?? 'BRAND_CONTRACT',
    stage: opts.stage ?? 'CONTRACTED',
    creatorId: CREATOR,
    commissionerId: BRAND,
  } as Collaboration;
  const handler = new DraftDueReminderHandler(
    {
      findById: () => Promise.resolve(opts.missing ? null : collaboration),
    } as unknown as CollaborationsRepository,
    {
      countSubmitted: () => Promise.resolve(opts.submitted ?? 0),
    } as unknown as DraftsRepository,
    {
      notify: (input: NotifyInput) => {
        sent.push(input);
        return Promise.resolve();
      },
    } as unknown as NotificationsService,
  );
  return { handler, sent };
}

describe('DraftDueReminderHandler', () => {
  // CONTRACTED는 기획 가이드(13)를 쓸 수 있는 단계라 13으로, GUIDED는 13이 읽기 전용이라 올리기로 이어지는 협업 진행(07)으로 보낸다.
  it.each<[CollaborationStage, { kind: string; id: string }]>([
    ['CONTRACTED', { kind: 'GUIDE', id: COLLAB }],
    ['GUIDED', { kind: 'COLLABORATION', id: COLLAB }],
  ])(
    'reminds the creator once while the stage is %s and no draft is submitted',
    async (stage, target) => {
      const { handler, sent } = build({ stage });
      await handler.run({ collaborationId: COLLAB });
      expect(sent).toEqual([
        {
          userId: CREATOR,
          role: 'CREATOR',
          kind: 'DRAFT_DUE_REMINDER',
          target,
          dedupeKey: `draft-due:${COLLAB}`,
        },
      ]);
    },
  );

  it('does nothing once a draft is submitted', async () => {
    const { handler, sent } = build({ stage: 'GUIDED', submitted: 1 });
    await handler.run({ collaborationId: COLLAB });
    expect(sent).toEqual([]);
  });

  it.each<CollaborationStage>([
    'REVIEWING',
    'APPROVED',
    'PUBLISHED',
    'HALTED',
    'DROPPED',
    'SETTLED',
    'REFUNDED',
  ])('does nothing when the stage is %s', async (stage) => {
    const { handler, sent } = build({ stage });
    await handler.run({ collaborationId: COLLAB });
    expect(sent).toEqual([]);
  });

  it('does nothing for a store collaboration or a missing one', async () => {
    const store = build({ kind: 'STORE_OFFER' });
    await store.handler.run({ collaborationId: COLLAB });
    const gone = build({ missing: true });
    await gone.handler.run({ collaborationId: COLLAB });
    expect(store.sent).toEqual([]);
    expect(gone.sent).toEqual([]);
  });

  it('fails a job that carries no collaboration id so the queue shows it', async () => {
    const { handler, sent } = build();
    await expect(handler.run({ paymentId: 'p', attempt: 1 })).rejects.toThrow(
      'collaborationId',
    );
    expect(sent).toEqual([]);
  });
});
