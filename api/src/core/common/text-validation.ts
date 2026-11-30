// 줄바꿈(\n \r)과 탭을 뺀 제어 문자(NUL 포함). NUL이 섞이면 Postgres 저장에서 500이 되므로 입력 단계에서 400으로 먼저 막는다.
// eslint-disable-next-line no-control-regex
const UNSAFE_CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

// 댓글·블로그 본문·장면 이름처럼 여러 줄이 올 수 있는 글에서, 저장하면 안 되는 제어 문자가 들어 있는가.
export function hasUnsafeControlChars(text: string): boolean {
  return UNSAFE_CONTROL_CHARS.test(text);
}

// class-validator의 @Matches에 쓰는 "제어 문자가 없다" 패턴(줄바꿈·탭은 허용).
export const NO_UNSAFE_CONTROL_CHARS =
  // eslint-disable-next-line no-control-regex
  /^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]*$/;
