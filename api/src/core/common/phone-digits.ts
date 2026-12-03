// 전화번호를 숫자만 남긴 비교용 문자열로 바꾼다. 가게 모듈, 장소 검색 매퍼, 게시글 판정이 같은 규칙을 써야
// "+82 2-1234-5678"과 "02-1234-5678"이 같은 번호로 맞는다.
const MIN_DIGITS = 9;
const MAX_DIGITS = 12;

export function phoneDigits(raw: string | null): string | null {
  if (raw === null) return null;
  let digits = raw.replace(/\D/g, '');
  // 국가번호 82는 국내 번호의 맨 앞 0을 대신한다. "+82 (0)2…"처럼 0이 남아 있으면 겹쳐 붙이지 않는다.
  if (digits.startsWith('82')) {
    const rest = digits.slice(2);
    digits = rest.startsWith('0') ? rest : `0${rest}`;
  }
  return digits.length >= MIN_DIGITS && digits.length <= MAX_DIGITS
    ? digits
    : null;
}
