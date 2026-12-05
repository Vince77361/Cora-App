import { parseSendSmsPayload, verificationText } from './send-sms-payload';

const body = (phone: unknown, otp: unknown) =>
  JSON.stringify({ user: { phone }, sms: { otp } });

describe('parseSendSmsPayload', () => {
  it('reads the phone and the six digit code', () => {
    expect(parseSendSmsPayload(body('+821000000001', '123456'))).toEqual({
      ok: true,
      payload: { phoneE164: '+821000000001', otp: '123456' },
    });
  });

  it('adds the plus sign when Supabase sends the number without it', () => {
    expect(parseSendSmsPayload(body('821000000001', '123456'))).toEqual({
      ok: true,
      payload: { phoneE164: '+821000000001', otp: '123456' },
    });
  });

  it('ignores the rest of the Supabase user object', () => {
    const raw = JSON.stringify({
      user: { id: 'u', email: 'a@example.com', phone: '+821000000001' },
      sms: { otp: '000000' },
    });
    expect(parseSendSmsPayload(raw)).toEqual({
      ok: true,
      payload: { phoneE164: '+821000000001', otp: '000000' },
    });
  });

  it.each([
    ['not json', 'BAD_JSON'],
    ['[]', 'BAD_SHAPE'],
    ['{}', 'BAD_SHAPE'],
    [JSON.stringify({ user: {}, sms: {} }), 'BAD_SHAPE'],
    [body('+821000000001', '12345'), 'BAD_SHAPE'],
    [body('+821000000001', '1234567'), 'BAD_SHAPE'],
    [body('+821000000001', '12345a'), 'BAD_SHAPE'],
    [body('+821000000001', 123456), 'BAD_SHAPE'],
    [body(821000000001, '123456'), 'BAD_SHAPE'],
  ])('rejects %p with %s', (raw, reason) => {
    expect(parseSendSmsPayload(raw)).toEqual({ ok: false, reason });
  });

  it.each([
    '+14155550100',
    '+8210000000',
    '+82100000000012',
    '+82110000000001',
    '+8221234567',
    '01000000001',
    '',
  ])(
    'refuses the number %p that is not a Korean 010 mobile number',
    (phone) => {
      expect(parseSendSmsPayload(body(phone, '123456'))).toEqual({
        ok: false,
        reason: 'PHONE_NOT_ALLOWED',
      });
    },
  );
});

describe('verificationText', () => {
  it('puts the code into the proposed message', () => {
    expect(verificationText('123456')).toBe('[Cora] 인증번호 123456');
  });
});
