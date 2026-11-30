import {
  createHash,
  createHmac,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from 'node:crypto';

// 운영자 암호·TOTP·세션 토큰을 다루는 순수 함수(설계 3.2). 새 패키지 없이 Node 내장 crypto만 쓴다.
// 시각은 호출하는 쪽이 Clock에서 받아 넘기고, 무작위 값은 시험에서 바꿀 수 있게 주입받는다.

export type RandomSource = (size: number) => Buffer;

// ---------------------------------------------------------------------------
// 암호(scrypt)
// ---------------------------------------------------------------------------

// OWASP 암호 저장 권고의 scrypt 값. 형식 문자열에 로그2(N)·r·p를 적어 두어 나중에 값을 올려도
// 옛 행을 알아볼 수 있게 한다.
const SCRYPT_LOG_N = 17;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SALT_BYTES = 16;
const KEY_BYTES = 32;
// N=2^17, r=8이면 128 * N * r = 128MB가 필요하다. Node 기본 maxmem(32MB)으로는 계산을 거부해서 늘린다.
const SCRYPT_MAXMEM = 256 * 1024 * 1024;
const SCRYPT_PREFIX = `scrypt$${SCRYPT_LOG_N}$${SCRYPT_R}$${SCRYPT_P}$`;

function scryptKey(plain: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      plain,
      salt,
      KEY_BYTES,
      {
        N: 2 ** SCRYPT_LOG_N,
        r: SCRYPT_R,
        p: SCRYPT_P,
        maxmem: SCRYPT_MAXMEM,
      },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });
}

export async function hashPassword(
  plain: string,
  random: RandomSource = randomBytes,
): Promise<string> {
  const salt = random(SALT_BYTES);
  const key = await scryptKey(plain, salt);
  return `${SCRYPT_PREFIX}${salt.toString('base64')}$${key.toString('base64')}`;
}

// Buffer.from(…, 'base64')는 틀린 글자를 조용히 버리므로, 다시 인코딩해 같은 문자열인지로 엄격하게 읽는다.
function strictBase64(text: string, bytes: number): Buffer | null {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return null;
  const decoded = Buffer.from(text, 'base64');
  if (decoded.length !== bytes) return null;
  if (decoded.toString('base64') !== text) return null;
  return decoded;
}

// 저장된 값이 모르는 형식이거나 망가졌으면 던지지 않고 false다. 로그인 경로가 500이 아니라
// "아이디나 암호가 틀렸어요"로 끝나야 하기 때문이다.
// 매개변수(N·r·p)는 저장된 값을 믿지 않고 우리 값과 정확히 같을 때만 계산한다. DB 행이 고쳐져
// 큰 N을 요구해도 서버가 메모리·CPU를 쓰지 않게 하려는 것이다.
export async function verifyPassword(
  plain: string,
  stored: string,
): Promise<boolean> {
  try {
    if (typeof plain !== 'string' || typeof stored !== 'string') return false;
    if (!stored.startsWith(SCRYPT_PREFIX)) return false;
    const rest = stored.slice(SCRYPT_PREFIX.length).split('$');
    if (rest.length !== 2) return false;
    const salt = strictBase64(rest[0], SALT_BYTES);
    const expected = strictBase64(rest[1], KEY_BYTES);
    if (salt === null || expected === null) return false;
    const actual = await scryptKey(plain, salt);
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// TOTP(RFC 6238: SHA-1, 30초, 6자리)
// ---------------------------------------------------------------------------

const TOTP_PERIOD_SEC = 30;
const TOTP_DIGITS = 6;
const TOTP_SECRET_BYTES = 20;
// 휴대폰과 서버 시계가 조금 어긋나도 받도록 앞뒤 한 칸(±30초)까지 본다.
const TOTP_WINDOW = 1;

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

// 인증 앱의 "설정 키 직접 입력"은 RFC 4648 base32를 받는다. 덧붙임(=)은 빼서 입력할 글자를 줄인다.
function base32Encode(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

// 사람이 옮겨 적은 키도 읽도록 공백·소문자·끝의 덧붙임은 받는다. 그 밖의 글자가 있으면 null이다.
function base32Decode(text: string): Buffer | null {
  const clean = text.replace(/\s+/g, '').toUpperCase().replace(/=+$/, '');
  if (clean === '' || !/^[A-Z2-7]+$/.test(clean)) return null;
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    value = ((value << 5) | BASE32_ALPHABET.indexOf(char)) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function newTotpSecret(random: RandomSource = randomBytes): string {
  return base32Encode(random(TOTP_SECRET_BYTES));
}

function hotp(key: Buffer, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', key).update(counter).digest();
  // RFC 4226 5.3의 동적 잘라내기.
  const offset = mac[mac.length - 1] & 0x0f;
  const binary = mac.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0');
}

function isValidStep(step: number): boolean {
  return Number.isSafeInteger(step) && step >= 0;
}

// 설정 화면의 첫 코드 확인과 시험에서 쓴다. 비밀값이나 칸 번호가 틀리면 프로그래밍 실수라 던진다.
export function totpAt(secret: string, step: number): string {
  const key = base32Decode(secret);
  if (key === null) throw new Error('TOTP 비밀값이 base32가 아니에요.');
  if (!isValidStep(step))
    throw new Error('TOTP 시간 칸 번호가 올바르지 않아요.');
  return hotp(key, step);
}

export type TotpResult = { ok: true; step: number } | { ok: false };

// lastStep은 operators.totp_last_step이다. 그 칸 이하는 이미 쓴 코드라 거절해 같은 코드를 두 번 못 쓰게 한다.
// 맞은 칸 번호를 돌려주면 호출하는 쪽이 조건부 갱신(setTotpStep)으로 저장한다.
// 사용자 입력과 DB 값에서 오므로 무엇이 와도 던지지 않고 { ok: false }다.
export function verifyTotp(
  secret: string,
  code: string,
  now: Date,
  lastStep: number | null,
): TotpResult {
  try {
    // \d는 다른 문자 체계의 숫자까지 받을 수 있어 ASCII 숫자만 적는다.
    if (typeof code !== 'string' || !/^[0-9]{6}$/.test(code)) {
      return { ok: false };
    }
    const key = base32Decode(secret);
    if (key === null) return { ok: false };
    const current = Math.floor(now.getTime() / 1000 / TOTP_PERIOD_SEC);
    if (!isValidStep(current)) return { ok: false };

    const given = Buffer.from(code, 'ascii');
    let matched: number | null = null;
    // 어느 칸에서 맞았는지가 시간으로 드러나지 않게 세 칸을 모두 계산하고 비교한다.
    for (let delta = -TOTP_WINDOW; delta <= TOTP_WINDOW; delta += 1) {
      const step = current + delta;
      if (!isValidStep(step)) continue;
      const same = timingSafeEqual(
        Buffer.from(hotp(key, step), 'ascii'),
        given,
      );
      const fresh = lastStep === null || step > lastStep;
      if (same && fresh && matched === null) matched = step;
    }
    return matched === null ? { ok: false } : { ok: true, step: matched };
  } catch {
    return { ok: false };
  }
}

// ---------------------------------------------------------------------------
// 세션 토큰
// ---------------------------------------------------------------------------

// 쿠키에 넣는 무작위 32바이트. DB에는 원문 대신 sha256Hex만 둔다(설계 3.4).
export function newOpaqueToken(random: RandomSource = randomBytes): string {
  return random(32).toString('base64url');
}

export function sha256Hex(s: string): string {
  return createHash('sha256').update(s, 'utf8').digest('hex');
}
