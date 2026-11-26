import { BlockList, isIP } from 'node:net';

// 관리자 웹 IP 허용 목록(설계 3.6). 새 패키지 없이 Node 내장 BlockList로 IP·CIDR을 검사한다.
export type AllowedIps =
  { kind: 'all' } | { kind: 'list'; blockList: BlockList };

const KEY = 'ADMIN_WEB_ALLOWED_IPS';

// 설정 실수가 요청을 받을 때가 아니라 시작할 때 드러나도록, 틀린 항목은 조용히 버리지 않고 던진다.
// 항목은 IP일 뿐 비밀값이 아니라서, 어느 항목이 틀렸는지 오류 문구에 그대로 적는다.
function malformed(entry: string): Error {
  return new Error(`${KEY}의 "${entry}" 항목이 올바른 IP나 CIDR이 아니에요.`);
}

function addEntry(list: BlockList, entry: string): void {
  const parts = entry.split('/');
  if (parts.length > 2) throw malformed(entry);
  const [address, prefixText] = parts;
  const version = isIP(address);
  if (version === 0) throw malformed(entry);
  const type = version === 4 ? 'ipv4' : 'ipv6';
  if (prefixText === undefined) {
    list.addAddress(address, type);
    return;
  }
  // Number('')가 0이 되어 '10.0.0.0/'가 "모두"로 바뀌지 않도록 숫자만 받는다.
  if (!/^\d{1,3}$/.test(prefixText)) throw malformed(entry);
  const prefix = Number(prefixText);
  if (prefix > (version === 4 ? 32 : 128)) throw malformed(entry);
  list.addSubnet(address, prefix, type);
}

// 빈 값을 개발에서 모두 허용으로 보는 건 로컬에서 목록 없이 바로 쓰기 위해서다.
// 운영에서는 loadEnv가 켜짐+빈 목록을 먼저 거부하지만, 호출하는 쪽이 production을 넘기면 여기서도 한 번 더 막는다.
export function parseAllowedIps(
  raw: string | undefined,
  options: { production?: boolean } = {},
): AllowedIps {
  const text = (raw ?? '').trim();
  if (text === '') {
    if (options.production) {
      throw new Error(
        `${KEY}가 비어 있어요. 운영에서 모두 허용하려면 *를 직접 적어야 해요.`,
      );
    }
    return { kind: 'all' };
  }
  if (text === '*') return { kind: 'all' };

  const blockList = new BlockList();
  for (const piece of text.split(',')) {
    const entry = piece.trim();
    // 빈 항목(,,)이나 다른 항목과 섞인 *는 뜻이 모호해 오타일 가능성이 크다.
    if (entry === '' || entry === '*') throw malformed(entry);
    addEntry(blockList, entry);
  }
  return { kind: 'list', blockList };
}

// 듀얼 스택 서버는 IPv4 요청을 ::ffff:1.2.3.4 모양으로 받는다. IPv4 목록과 맞춰 보려면 IPv4로 되돌려야 한다.
const IPV4_MAPPED = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i;

export function isAllowed(list: AllowedIps, ip: string): boolean {
  if (list.kind === 'all') return true;
  const mapped = IPV4_MAPPED.exec(ip);
  const address = mapped && isIP(mapped[1]) === 4 ? mapped[1] : ip;
  const version = isIP(address);
  // 주소로 읽히지 않는 값(빈 값 등)은 허용할 근거가 없으니 막는다.
  if (version === 0) return false;
  return list.blockList.check(address, version === 4 ? 'ipv4' : 'ipv6');
}
