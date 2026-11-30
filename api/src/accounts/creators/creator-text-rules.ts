import { AppError } from '../../core/common/errors/app-error';
import { hasUnsafeControlChars } from '../../core/common/text-validation';

export const MAX_BIO_CHARS = 100;

const BLOG_ID = /^[a-z0-9_-]{4,20}$/;
const URL_LIKE = /https?:\/\/|www\./i;
// '@'와 '.'가 든 낱말은 이메일로 본다.
const EMAIL_LIKE = /\S+@\S+\.\S+/;
// 사이의 '-'·공백·'.'를 건너뛰며 이어지는 숫자 덩어리(전화번호가 이런 모양이다).
const DIGIT_RUN = /\d(?:[-\s.]*\d)*/g;
const PHONE_MIN_DIGITS = 9;

function invalid(message: string): never {
  throw new AppError('VALIDATION_FAILED', message);
}

// 공통 10장 "앱은 전화번호와 이메일을 보여 주는 기능이 없다"를 소개 글로 우회하지 못하게, 연락처·주소 모양을 막는다.
// 완벽한 판별이 아니라 흔한 모양을 거르는 것이고, 놓친 것은 신고와 운영 명령이 받친다.
function looksLikeContact(text: string): boolean {
  if (URL_LIKE.test(text) || EMAIL_LIKE.test(text)) return true;
  return (text.match(DIGIT_RUN) ?? []).some(
    (run) => run.replace(/\D/g, '').length >= PHONE_MIN_DIGITS,
  );
}

// 앞뒤 공백을 지우고 빈 값은 null. 글자 수는 코드 포인트 기준이다(이모지가 둘로 세어지지 않게).
export function normalizeBio(raw?: string | null): string | null {
  const text = raw?.trim();
  if (!text) return null;
  if (hasUnsafeControlChars(text)) {
    invalid('소개에 쓸 수 없는 글자가 들어 있어요.');
  }
  if (Array.from(text).length > MAX_BIO_CHARS) {
    invalid(`소개는 ${MAX_BIO_CHARS}자까지 쓸 수 있어요.`);
  }
  if (looksLikeContact(text)) {
    invalid('소개에는 연락처나 주소를 넣을 수 없어요.');
  }
  return text;
}

// 주소가 아니라 아이디만 받는다: 앱이 다른 사이트를 열 수 없게 하려는 것이다.
export function normalizeBlogId(raw?: string | null): string | null {
  const id = raw?.trim().toLowerCase();
  if (!id) return null;
  if (!BLOG_ID.test(id)) invalid('블로그 아이디를 확인해 주세요.');
  return id;
}

export function blogUrlOf(id: string | null): string | null {
  return id ? `https://m.blog.naver.com/${id}` : null;
}
