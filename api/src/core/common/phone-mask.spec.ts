import { maskPhoneNumbers } from './phone-mask';

const MASK = '[가림]';
const mask = (text: string) => maskPhoneNumbers(text, MASK);

describe('maskPhoneNumbers', () => {
  it.each([
    // 기본 꼴
    '010-0000-0001',
    '010 0000 0001',
    '010.0000.0001',
    '01000000001',
    '0100000001',
    // 구분 앞뒤에 공백이 낀 꼴(G29에서 새던 것)
    '010 - 0000 - 0001',
    '010 -0000- 0001',
    '010- 0000 -0001',
    '010 . 0000 . 0001',
    '010 – 0000 – 0001',
    // 지역번호를 괄호로 싼 꼴
    '(010) 0000-0001',
    '(010)0000-0001',
    '(010)-0000-0001',
    '(02) 123-4567',
    // 지역·인터넷전화·수신자부담
    '011-123-4567',
    '02-123-4567',
    '02-1234-5678',
    '031-123-4567',
    '070-1234-5678',
    '080-123-4567',
    // +82 꼴
    '+82 10-0000-0001',
    '+82-10-0000-0001',
    '+8210-0000-0001',
    '+82100000001',
    '+82 10 0000 0001',
    '+82 10 - 0000 - 0001',
    '+82 (0)10-0000-0001',
    '+82 010-0000-0001',
    '(+82) 10-0000-0001',
    '0082 10 0000 0001',
    '+82 (0)2-123-4567',
    '+82 2 1234 5678',
  ])('masks the form %s', (phone) => {
    expect(mask(`연락처: ${phone} 입니다`)).toBe(`연락처: ${MASK} 입니다`);
  });

  it('masks several numbers in one text and keeps the words between them', () => {
    expect(
      mask('A 010-0000-0001 / B 010 - 0000 - 0002, C +82 10 0000 0003'),
    ).toBe(`A ${MASK} / B ${MASK}, C ${MASK}`);
  });

  it('masks a number glued to Korean text or following a Korean label and a hyphen', () => {
    expect(mask('전화010-0000-0001로')).toBe(`전화${MASK}로`);
    expect(mask('연락처-010-0000-0001')).toBe(`연락처-${MASK}`);
  });

  it('masks a number at the end of a sentence', () => {
    expect(mask('문의는 010-0000-0001.')).toBe(`문의는 ${MASK}.`);
  });

  it('masks a number inside a url query', () => {
    expect(mask('/otp?phone=01000000001&x=1')).toBe(`/otp?phone=${MASK}&x=1`);
  });

  it('is idempotent', () => {
    const once = mask('010 - 0000 - 0001 / +82 10 0000 0002');
    expect(mask(once)).toBe(once);
  });

  // 반대 시험: 번호가 아닌 숫자를 지나치게 가리지 않는다.
  it.each([
    '2026-12-11',
    '2026.12.11',
    '2026-12-11T03:00:00.000Z',
    '2026-12-11 10:30:00',
    '12000원',
    '1,000,000원',
    '1,234,567,890원',
    '1765000000000',
    '010',
    '010-0000',
    '02-12',
    '0.5',
    '3f2b8c1e-5d4a-4e7b-9a10-2c6d8e0f1a23',
    '9876543210',
    '100-2000-3000',
    '12345678901234567890',
    'ab010-0000-0001',
    '010-0000-00012',
    '010-0000-0001-9',
    '+82',
    '+82 10',
  ])('does not touch the non-phone text %s', (text) => {
    expect(mask(`값 ${text} 끝`)).toBe(`값 ${text} 끝`);
  });

  it('does not join numbers across a line break', () => {
    const text = '코드 010\n0000\n0001';
    expect(mask(text)).toBe(text);
  });
});
