import { isIP } from 'node:net';

// 바깥 호출이 내부망·메타데이터 서버로 새지 않게, 이름 확인 결과가 공용 인터넷 주소인지만 본다(SSRF 방어, 설계 Ruling 25).
// 형식이 틀리거나 판단할 수 없는 값은 모두 공용이 아니라고 본다(거부 쪽으로 실패).
export function isPublicAddress(ip: string): boolean {
  // 영역 표시(%eth0)가 붙은 주소는 링크로컬에만 쓰인다. isIP가 받아 주더라도 거부한다.
  if (ip.includes('%')) return false;
  const version = isIP(ip);
  if (version === 4) {
    const octets = parseIPv4(ip);
    return octets !== null && isPublicIPv4(octets);
  }
  if (version === 6) {
    const bytes = parseIPv6(ip);
    return bytes !== null && isPublicIPv6(bytes);
  }
  return false;
}

// [첫 옥텟, 둘째 옥텟 하한, 둘째 옥텟 상한]. 둘째 옥텟 범위로 /8~/16 대역을 모두 적을 수 있다.
const BLOCKED_IPV4: ReadonlyArray<readonly [number, number, number]> = [
  [0, 0, 255], // 0/8 "이 네트워크"
  [10, 0, 255], // 10/8 사설
  [100, 64, 127], // 100.64/10 CGNAT
  [127, 0, 255], // 127/8 루프백
  [169, 254, 254], // 169.254/16 링크로컬(클라우드 메타데이터 169.254.169.254 포함)
  [172, 16, 31], // 172.16/12 사설
  [192, 168, 168], // 192.168/16 사설
  [198, 18, 19], // 198.18/15 벤치마크
];

function isPublicIPv4(o: readonly number[]): boolean {
  const [a, b, c] = o;
  // 224/4 멀티캐스트와 그 위(240/4 예약, 255.255.255.255 방송)는 모두 거부한다.
  if (a >= 224) return false;
  // 192.0.0/24 IETF 프로토콜 할당.
  if (a === 192 && b === 0 && c === 0) return false;
  return !BLOCKED_IPV4.some(
    ([first, lo, hi]) => a === first && b >= lo && b <= hi,
  );
}

function isPublicIPv6(bytes: readonly number[]): boolean {
  const zeroPrefix = (n: number) => bytes.slice(0, n).every((x) => x === 0);
  // ::ffff:a.b.c.d(IPv4 매핑)는 실제로 IPv4로 연결되므로 IPv4 규칙을 따른다.
  if (zeroPrefix(10) && bytes[10] === 0xff && bytes[11] === 0xff) {
    return isPublicIPv4(bytes.slice(12));
  }
  // ::/96 안(::, ::1, 폐기된 IPv4 호환 주소)은 모두 거부한다.
  if (zeroPrefix(12)) return false;
  const [b0, b1] = bytes;
  if ((b0 & 0xfe) === 0xfc) return false; // fc00::/7 고유 로컬
  // fe80::/10 링크로컬과 바로 뒤의 폐기된 사이트로컬 fec0::/10을 함께(fe80::/9) 거부한다.
  if (b0 === 0xfe && (b1 & 0x80) === 0x80) return false;
  if (b0 === 0xff) return false; // ff00::/8 멀티캐스트
  return true;
}

function parseIPv4(ip: string): number[] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const octets = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  return octets.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)
    ? octets
    : null;
}

// isIP가 6이라고 한 문자열을 16바이트로 편다(:: 생략과 끝의 IPv4 표기 포함).
function parseIPv6(ip: string): number[] | null {
  let text = ip.toLowerCase();
  const lastColon = text.lastIndexOf(':');
  const last = text.slice(lastColon + 1);
  if (last.includes('.')) {
    const v4 = parseIPv4(last);
    if (v4 === null) return null;
    // 끝의 IPv4 표기를 16비트 묶음 둘로 바꿔, 아래에서 한 가지 방식으로만 편다.
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    text = `${text.slice(0, lastColon + 1)}${hi}:${lo}`;
  }
  const halves = text.split('::');
  if (halves.length > 2) return null;
  const toGroups = (s: string) => (s === '' ? [] : s.split(':'));
  const head = toGroups(halves[0]);
  let groups = head;
  if (halves.length === 2) {
    const rest = toGroups(halves[1]);
    const missing = 8 - head.length - rest.length;
    if (missing < 1) return null;
    groups = [...head, ...Array<string>(missing).fill('0'), ...rest];
  }
  if (groups.length !== 8) return null;
  const bytes: number[] = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    const v = parseInt(g, 16);
    bytes.push(v >> 8, v & 0xff);
  }
  return bytes;
}
