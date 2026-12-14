import { rewardOf } from './settlement-reward';

const store = {
  id: 's1',
  kind: 'STORE_OFFER' as const,
  terms: {
    format: 'REELS',
    voucherName: null,
    voucherValue: null,
    voucherPeople: null,
    fixedCash: 30000,
    viewRatePerThousand: 2000,
    perViewCap: 60000,
  },
};
const brand = { id: 'b1', kind: 'BRAND_CONTRACT' as const, terms: {} };
const snapshot = (over: Record<string, unknown> = {}) => ({
  version: 2,
  fee: 350000,
  maxCash: 410000,
  pieces: 1,
  format: 'REELS',
  usageRights: 'NONE',
  payoutDays: 14,
  performance: { ratePer1000: 2000, cap: 60000 },
  ...over,
});
const repoWith = (json: unknown) => ({
  findConcludedContractSnapshot: jest.fn().mockResolvedValue(json),
});

describe('rewardOf', () => {
  it('reads a store offer from the terms copy on the collaboration', async () => {
    const repo = repoWith(null);
    await expect(rewardOf(store, repo)).resolves.toEqual({
      fixedCash: 30000,
      viewRatePerThousand: 2000,
      perViewCap: 60000,
      unit: 'VIEW',
    });
    expect(repo.findConcludedContractSnapshot).not.toHaveBeenCalled();
  });

  it('refuses to read the reward of a brand contract', async () => {
    const repo = repoWith(snapshot());
    await expect(rewardOf(brand, repo)).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    expect(repo.findConcludedContractSnapshot).not.toHaveBeenCalled();
  });
});
