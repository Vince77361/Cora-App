import { randomInt } from 'node:crypto';

// 헷갈리는 0 O 1 I L을 뺀 대문자·숫자(설계 5-2.3). 크리에이터가 소개글에 옮겨 적을 때 잘못 읽지 않게 한다.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;
const PREFIX = 'CORA-';

// 블로그 본인 확인 코드. 비밀값이 아니다(블로그 소개글에 공개로 적힌다) — 남이 미리 맞혀 둘 수 없을 만큼만 무작위면 된다.
// randomInt는 시험에서 정해진 값을 넣으려고 주입받는다. 받은 상한(알파벳 길이) 미만의 정수를 돌려줘야 한다.
export function newVerifyCode(
  random: (max: number) => number = (max) => randomInt(max),
): string {
  let body = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    body += ALPHABET[random(ALPHABET.length)];
  }
  return PREFIX + body;
}

// 채널 설명(블로그 소개글)에 코드가 있는가. 대소문자는 가리지 않는다(네이버가 소개글을 바꿔 보이지 않더라도
// 크리에이터가 소문자로 옮겨 적을 수 있다). 앞뒤가 영문·숫자면 다른 낱말의 일부로 보고 찾지 않은 것으로 한다.
// 한글이나 문장 부호 바로 옆은 경계로 본다(소개글 끝에 띄어 쓰지 않고 붙여 넣는 경우).
export function containsVerifyCode(
  channelDescription: string,
  code: string,
): boolean {
  if (!code) return false;
  const escaped = code.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');
  return new RegExp(`(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`, 'i').test(
    channelDescription,
  );
}
