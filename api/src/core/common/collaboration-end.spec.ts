import { isEndStage } from './collaboration-end';

describe('isEndStage', () => {
  it('is true for SETTLED, DROPPED, CANCELLED and REFUNDED only', () => {
    for (const stage of [
      'SETTLED',
      'DROPPED',
      'CANCELLED',
      'REFUNDED',
    ] as const) {
      expect(isEndStage('BRAND_CONTRACT', stage)).toBe(true);
    }
    for (const stage of ['FUNDED', 'COUNTING', 'APPROVED', 'HALTED'] as const) {
      expect(isEndStage('STORE_OFFER', stage)).toBe(false);
    }
  });
});
