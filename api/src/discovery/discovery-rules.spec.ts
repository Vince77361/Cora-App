import { planDecisionWrite, StoredDecision } from './discovery-rules';

const stored = (over: Partial<StoredDecision> = {}): StoredDecision => ({
  id: 'd1',
  decision: 'LIKE',
  passReason: null,
  note: null,
  contentTitle: null,
  contentPhotoPath: null,
  proposedFee: null,
  proposedProductProvided: null,
  proposedPerfRate: null,
  proposedPerfCap: null,
  ...over,
});

describe('planDecisionWrite', () => {
  it('copies no content when the like has no note', () => {
    const write = planDecisionWrite(null, {
      decision: 'LIKE',
      card: { headline: '한 줄', photoPath: 'x' },
    });
    expect(write).toMatchObject({
      kind: 'create',
      data: { note: null, contentTitle: null, contentPhotoPath: null },
    });
  });

  it('copies the content even without a note when asked to (store hearts)', () => {
    const write = planDecisionWrite(null, {
      decision: 'LIKE',
      card: { headline: '한 줄', photoPath: 'x' },
      copyCard: true,
    });
    expect(write).toMatchObject({
      kind: 'create',
      data: { note: null, contentTitle: '한 줄', contentPhotoPath: 'x' },
    });
  });

  it('starts a saved decision over as a heart with the copy and no leftovers', () => {
    const write = planDecisionWrite(stored({ decision: 'HOLD' }), {
      decision: 'LIKE',
      card: { headline: '한 줄', photoPath: 'x' },
      copyCard: true,
    });
    expect(write).toMatchObject({
      kind: 'update',
      data: { decision: 'LIKE', contentTitle: '한 줄', contentPhotoPath: 'x' },
    });
  });

  it('only refreshes the time for the same hold and writes nothing for the same pass', () => {
    expect(
      planDecisionWrite(stored({ decision: 'HOLD' }), { decision: 'HOLD' }),
    ).toEqual({ kind: 'update', data: {} });
    expect(
      planDecisionWrite(stored({ decision: 'PASS', passReason: 'FEE' }), {
        decision: 'PASS',
      }),
    ).toEqual({ kind: 'none' });
  });

  it('writes nothing for a plain like on a like', () => {
    expect(
      planDecisionWrite(stored({ proposedFee: 1 }), { decision: 'LIKE' }),
    ).toEqual({ kind: 'none' });
  });

  it('starts over when the decision changes', () => {
    const write = planDecisionWrite(
      stored({ decision: 'PASS', passReason: 'MOOD' }),
      { decision: 'LIKE' },
    );
    expect(write).toEqual({
      kind: 'update',
      data: {
        decision: 'LIKE',
        passReason: null,
        note: null,
        contentTitle: null,
        contentPhotoPath: null,
        proposedFee: null,
        proposedProductProvided: null,
        proposedPerfRate: null,
        proposedPerfCap: null,
      },
    });
    const toPass = planDecisionWrite(
      stored({ proposedFee: 450000, note: '글' }),
      { decision: 'PASS' },
    );
    expect(toPass).toMatchObject({
      kind: 'update',
      data: { decision: 'PASS', note: null, proposedFee: null },
    });
  });
});
