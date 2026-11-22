import { FakeJobScheduler } from '../../test/support/fake-job-scheduler';
import { JobHandlerRegistry } from '../jobs/job-handler-registry';
import {
  draftBrandReminderRunAt,
  draftDueJobKey,
  draftDueRunAt,
  scheduleDraftDueReminder,
  submissionDeadlineJobKeys,
  submissionDeadlineJobs,
} from './collaboration-jobs';

describe('submissionDeadlineJobs', () => {
  // 2026-12-15 12:00 KST가 제출 기한이다.
  const due = new Date('2026-12-15T03:00:00.000Z');

  it('refunds at the due time and reminds at 10:00 KST three and one days before', () => {
    const jobs = submissionDeadlineJobs('c1', due);
    expect(jobs).toEqual([
      {
        name: 'refund-unsubmitted',
        payload: { collaborationId: 'c1' },
        runAt: due,
        jobKey: 'refund-unsubmitted:c1',
      },
      {
        name: 'submit-reminder',
        payload: { collaborationId: 'c1', daysLeft: 3 },
        // 12-12 10:00 KST
        runAt: new Date('2026-12-12T01:00:00.000Z'),
        jobKey: 'submit-reminder:c1:3',
      },
      {
        name: 'submit-reminder',
        payload: { collaborationId: 'c1', daysLeft: 1 },
        // 12-14 10:00 KST
        runAt: new Date('2026-12-14T01:00:00.000Z'),
        jobKey: 'submit-reminder:c1:1',
      },
    ]);
  });

  it('uses the korean date of the due time, not the utc date', () => {
    // 기한 2026-12-15 08:00 KST는 UTC로는 12-14 23:00이다. 3일 전은 한국 날짜로 12-12다.
    const early = submissionDeadlineJobs(
      'c1',
      new Date('2026-12-14T23:00:00.000Z'),
    );
    expect(early[1].runAt).toEqual(new Date('2026-12-12T01:00:00.000Z'));
  });

  it('lists the same keys no matter the due time', () => {
    expect(submissionDeadlineJobKeys('c1')).toEqual([
      'refund-unsubmitted:c1',
      'submit-reminder:c1:3',
      'submit-reminder:c1:1',
    ]);
  });
});

describe('draftDueRunAt', () => {
  it('runs at 10:00 Korea time on the day 14 days after the start date', () => {
    // 제작 시작일 2026-11-20 00:00 KST + 14일 = 12-04, 그날 10:00 KST = 12-04 01:00 UTC
    expect(draftDueRunAt('2026-11-20')).toEqual(
      new Date('2026-12-04T01:00:00.000Z'),
    );
  });

  it('counts calendar days across a month and a year boundary', () => {
    expect(draftDueRunAt('2026-12-25')).toEqual(
      new Date('2027-01-08T01:00:00.000Z'),
    );
  });
});

describe('draftBrandReminderRunAt', () => {
  it('runs at 10:00 Korea time on the day 3 days after the submission', () => {
    // 11-11 12:00 KST 제출 → 11-14 10:00 KST
    expect(
      draftBrandReminderRunAt(new Date('2026-11-11T03:00:00.000Z')),
    ).toEqual(new Date('2026-11-14T01:00:00.000Z'));
  });

  it('uses the Korean date of the submission, not the UTC date', () => {
    // 11-11 23:30 KST는 UTC로 11-11 14:30. 3일 뒤 한국 날짜는 11-14다.
    expect(
      draftBrandReminderRunAt(new Date('2026-11-11T14:30:00.000Z')),
    ).toEqual(new Date('2026-11-14T01:00:00.000Z'));
    // 11-12 00:30 KST는 UTC로 11-11 15:30. 한국 날짜가 하루 뒤라 11-15다.
    expect(
      draftBrandReminderRunAt(new Date('2026-11-11T15:30:00.000Z')),
    ).toEqual(new Date('2026-11-15T01:00:00.000Z'));
  });
});

describe('scheduleDraftDueReminder', () => {
  it('registers one draft-due-reminder job keyed by the collaboration', async () => {
    const jobs = new FakeJobScheduler(new JobHandlerRegistry());
    await scheduleDraftDueReminder(jobs, 'c1', '2026-11-20');
    await scheduleDraftDueReminder(jobs, 'c1', '2026-11-20');
    expect(draftDueJobKey('c1')).toBe('draft-due:c1');
    expect(jobs.jobs).toEqual([
      {
        name: 'draft-due-reminder',
        payload: { collaborationId: 'c1' },
        runAt: new Date('2026-12-04T01:00:00.000Z'),
        jobKey: 'draft-due:c1',
        status: 'pending',
      },
    ]);
  });
});
