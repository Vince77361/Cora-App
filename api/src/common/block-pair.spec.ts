import { blockPairLockKey } from './block-pair';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

describe('blockPairLockKey', () => {
  it('is the same key whichever user comes first', () => {
    expect(blockPairLockKey(A, B)).toBe(blockPairLockKey(B, A));
    expect(blockPairLockKey(A, B)).toBe(`block-pair:${A}:${B}`);
  });

  it('differs for a different pair', () => {
    expect(blockPairLockKey(A, B)).not.toBe(blockPairLockKey(A, A));
  });
});
