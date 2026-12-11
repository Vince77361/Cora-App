import { sanitizeAlertBody, sanitizeAlertSubject } from './sanitize-alert-body';

const UUID = '3f2b8c1e-5d4a-4e7b-9a10-2c6d8e0f1a23';
// 형태만 JWT인 가짜 값이다(서명 없음, 내용은 {"alg":"none"}·{"sub":"user-1"}).
const FAKE_JWT =
  'eyJhbGciOiJub25lIn0.eyJzdWIiOiJ1c2VyLTEifQ.c2lnbmF0dXJlLXZhbHVlLXRlc3Q';

describe('sanitizeAlertBody', () => {
  it('masks phone numbers and tokens in alert bodies', () => {
    const body = [
      '신고자 연락처 010-0000-0001, 붙여 쓰면 01000000002, +82 10-0000-0003, +82100000004',
      `토큰 ${FAKE_JWT}`,
      'Authorization: Bearer abcdefghijklmnop1234',
      'api_key=short1',
      `기기 ${'aB3'.repeat(15)}`,
    ].join('\n');

    const out = sanitizeAlertBody(body);

    for (const secret of [
      '010-0000-0001',
      '01000000002',
      '0000-0003',
      '+82100000004',
      FAKE_JWT,
      'abcdefghijklmnop1234',
      'short1',
      'aB3'.repeat(15),
    ]) {
      expect(out).not.toContain(secret);
    }
    expect(out).toContain('[전화번호 가림]');
    expect(out).toContain('[토큰 가림]');
    expect(out).toContain('api_key=[가림]');
  });

  it.each([
    '010-0000-0001',
    '010 0000 0001',
    '010.0000.0001',
    '01000000001',
    '011-123-4567',
    '02-123-4567',
    '02-1234-5678',
    '031-123-4567',
    '070-1234-5678',
    '080-123-4567',
    '+82 10-0000-0001',
    '+82-10-0000-0001',
    '+8210-0000-0001',
    '+82100000001',
    '+82 (0)2-123-4567',
    '+82 2 1234 5678',
    // 공용 함수(phone-mask)가 가리는 변형. 알림 본문에서도 새지 않아야 한다.
    '010 - 0000 - 0001',
    '010 -0000- 0001',
    '(010) 0000-0001',
    '+82 10 0000 0001',
    '+82 (0)10-0000-0001',
  ])('masks the phone form %s', (phone) => {
    expect(sanitizeAlertBody(`연락처: ${phone} 입니다`)).toBe(
      '연락처: [전화번호 가림] 입니다',
    );
  });

  it('masks a phone number glued to Korean text', () => {
    expect(sanitizeAlertBody('전화010-0000-0001로')).toBe(
      '전화[전화번호 가림]로',
    );
  });

  it('keeps dates, amounts and long numeric ids that only look a little like phone numbers', () => {
    const body =
      '2026-12-11 10:30 결제 1,234,567원 / 12000원 / 번호 1765000000000';
    expect(sanitizeAlertBody(body)).toBe(body);
  });

  it('keeps UUIDs, ISO times, operator commands and short ids so operators can still find the case', () => {
    const body = [
      `협업 ID: ${UUID}`,
      '확인 기한: 2026-12-06T03:00:00.000Z',
      `  yarn ops unhide-content --post ${UUID} --operator <이름> --reason <사유>`,
      '작업: settle\n키: settle:c1',
      '금액 12000원, 1765000000000',
    ].join('\n');
    expect(sanitizeAlertBody(body)).toBe(body);
  });

  it('masks email addresses and resident registration numbers', () => {
    expect(
      sanitizeAlertBody('신고자 someone@example.com, 900101-1234567'),
    ).toBe('신고자 [이메일 가림], [주민등록번호 가림]');
  });

  it('masks the values behind secret-looking names including the Korean ones', () => {
    expect(
      sanitizeAlertBody('인증번호: 123456 / password=hunter2 / 토큰: abc'),
    ).toBe('인증번호: [가림] / password=[가림] / 토큰: [가림]');
  });

  it('does not mask long words made only of letters or only of digits', () => {
    const letters = 'a'.repeat(40);
    const digits = '1'.repeat(40);
    expect(sanitizeAlertBody(`${letters} ${digits}`)).toBe(
      `${letters} ${digits}`,
    );
  });

  it('is idempotent so a body masked at enqueue time is unchanged when masked again before sending', () => {
    const once = sanitizeAlertBody(
      `010-0000-0001 ${FAKE_JWT} a@b.co api_key=x1`,
    );
    expect(sanitizeAlertBody(once)).toBe(once);
  });

  it('cuts a body that is far too long', () => {
    expect(sanitizeAlertBody('가'.repeat(20_000)).length).toBeLessThan(10_100);
  });
});

describe('sanitizeAlertSubject', () => {
  it('masks like the body and keeps the subject on one line', () => {
    expect(sanitizeAlertSubject('신고\r\n010-0000-0001\n끝')).toBe(
      '신고 [전화번호 가림] 끝',
    );
  });

  it('keeps an ordinary subject as it is', () => {
    expect(sanitizeAlertSubject('[Cora] 신고 접수 · 협업 멈춤')).toBe(
      '[Cora] 신고 접수 · 협업 멈춤',
    );
  });
});
