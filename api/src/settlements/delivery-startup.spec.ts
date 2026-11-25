import { deliveryStartupWarnings } from './delivery-startup';

describe('deliveryStartupWarnings', () => {
  it('warns at startup when delivery confirmation is switched off', () => {
    const warnings = deliveryStartupWarnings({
      DELIVERY_CONFIRMATION_ENABLED: false,
    });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('DELIVERY_CONFIRMATION_ENABLED');
  });

  it('says nothing at startup when delivery confirmation is on', () => {
    expect(
      deliveryStartupWarnings({ DELIVERY_CONFIRMATION_ENABLED: true }),
    ).toEqual([]);
  });
});
