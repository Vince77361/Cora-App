import * as dns from 'node:dns';
import type { LookupAddress, LookupAllOptions } from 'node:dns';
import type { IncomingMessage } from 'node:http';
import * as https from 'node:https';
import type { RequestOptions } from 'node:https';
import { isIP, type LookupFunction } from 'node:net';
import { isPublicAddress } from './public-address';

export type SafeGetErrorKind =
  | 'host_not_allowed'
  | 'not_public_ip'
  | 'redirect'
  | 'too_large'
  | 'timeout'
  | 'network';

// 바깥 GET이 실패한 분류. 메시지에는 분류만 넣는다 — 주소에는 블로그 아이디가 들어 있어 로그로 새면 안 된다.
export class SafeGetError extends Error {
  constructor(readonly kind: SafeGetErrorKind) {
    super(`바깥 요청 실패: ${kind}`);
    this.name = 'SafeGetError';
  }
}

export type SafeGetOptions = {
  allowedHosts: ReadonlySet<string>;
  maxBytes: number;
  timeoutMs: number;
  accept: string;
};

export type SafeGetResult = {
  status: number;
  contentType: string | null;
  body: Buffer;
};

// 시험에서 node:https를 부르지 않도록 주입받는 두 함수. 기본값은 https.request와 dns.lookup이다.
// 요청 객체는 여기서 쓰는 세 메서드만 요구한다(ClientRequest가 그대로 맞고, 시험은 작은 가짜로 채운다).
export interface OutgoingRequest {
  on(event: 'error', listener: (err: Error) => void): unknown;
  end(): unknown;
  destroy(error?: Error): unknown;
}

export type RequestFn = (
  options: RequestOptions,
  callback: (res: IncomingMessage) => void,
) => OutgoingRequest;

export type LookupAllFn = (
  hostname: string,
  options: LookupAllOptions,
  callback: (
    err: NodeJS.ErrnoException | null,
    addresses: LookupAddress[],
  ) => void,
) => void;

export type SafeGetDeps = { requestFn?: RequestFn; lookupFn?: LookupAllFn };

const USER_AGENT = 'Cora/1.0';

// 고정 호스트로만 가는 바깥 GET(설계 Ruling 25). 기본 fetch는 이름 확인을 바꿀 수 없어서,
// node:https에 검사하는 lookup을 넣어 연결 시점의 IP가 공용일 때만 붙는다(DNS 리바인딩 대비).
// 리다이렉트는 따르지 않고, 본문은 실제로 읽은 바이트로 센다. 재시도하지 않는다.
export function safeGet(
  url: URL,
  opts: SafeGetOptions,
  deps: SafeGetDeps = {},
): Promise<SafeGetResult> {
  const requestFn: RequestFn = deps.requestFn ?? https.request;
  const lookupFn: LookupAllFn = deps.lookupFn ?? dns.lookup;

  if (!isAllowedUrl(url, opts.allowedHosts)) {
    return Promise.reject(new SafeGetError('host_not_allowed'));
  }
  // IPv6 주소는 URL에서 대괄호에 싸여 온다. 연결용 이름에서는 벗긴다.
  const hostname = url.hostname.replace(/^\[(.*)\]$/, '$1');
  // IP를 그대로 적은 주소는 Node가 lookup을 건너뛰므로 여기서 직접 검사한다.
  if (isIP(hostname) !== 0 && !isPublicAddress(hostname)) {
    return Promise.reject(new SafeGetError('not_public_ip'));
  }

  return new Promise<SafeGetResult>((resolve, reject) => {
    let settled = false;
    // requestFn이 돌아오기 전에 끝나는 경우(동기 콜백)에도 안전하게, 처음엔 비워 둔다.
    let req: OutgoingRequest | undefined = undefined;
    // 성공·실패·시간 초과가 겹쳐도 한 번만 끝낸다. 실패면 연결을 끊어 더 읽지 않는다.
    const finish = (err: SafeGetError | null, result?: SafeGetResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err !== null || result === undefined) {
        req?.destroy();
        reject(err ?? new SafeGetError('network'));
      } else {
        resolve(result);
      }
    };
    // 연결·응답 머리·본문을 합친 전체 시간. 소켓 유휴 시간만 재면 조금씩 흘려보내는 서버를 못 끊는다.
    const timer = setTimeout(
      () => finish(new SafeGetError('timeout')),
      opts.timeoutMs,
    );

    req = requestFn(
      {
        protocol: 'https:',
        hostname,
        port: 443,
        path: `${url.pathname}${url.search}`,
        method: 'GET',
        // 쿠키·Referer·인증 헤더는 보내지 않는다. 압축도 받지 않는다(읽은 바이트 = 실제 크기).
        headers: {
          'User-Agent': USER_AGENT,
          Accept: opts.accept,
          'Accept-Encoding': 'identity',
        },
        lookup: guardedLookup(lookupFn),
        // 전역 에이전트를 쓰지 않는다: 소켓 재사용·환경 프록시를 타지 않고 매번 lookup 검사를 거친다.
        agent: false,
      },
      (res) => {
        if (settled) {
          res.destroy();
          return;
        }
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          res.destroy();
          finish(new SafeGetError('redirect'));
          return;
        }
        // 헤더의 길이는 믿지 않지만, 한도보다 크다고 스스로 밝히면 읽기 전에 끊는다.
        const declared = Number(res.headers['content-length']);
        if (Number.isFinite(declared) && declared > opts.maxBytes) {
          res.destroy();
          finish(new SafeGetError('too_large'));
          return;
        }
        const chunks: Buffer[] = [];
        let total = 0;
        res.on('data', (chunk: Buffer) => {
          if (settled) return;
          total += chunk.length;
          if (total > opts.maxBytes) {
            res.destroy();
            finish(new SafeGetError('too_large'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () =>
          finish(null, {
            status,
            contentType: headerValue(res.headers['content-type']),
            body: Buffer.concat(chunks, total),
          }),
        );
        // 원래 오류에는 호스트가 섞일 수 있어 분류만 남긴다. 'end' 없이 닫히면 중간에 끊긴 것이다.
        res.on('error', () => finish(new SafeGetError('network')));
        res.on('close', () => finish(new SafeGetError('network')));
      },
    );
    req.on('error', (e: Error) =>
      finish(e instanceof SafeGetError ? e : new SafeGetError('network')),
    );
    req.end();
  });
}

// https:, 허용 목록과 정확히 같은 호스트, 기본 포트(443), 사용자 정보 없음일 때만 통과한다.
function isAllowedUrl(url: URL, allowedHosts: ReadonlySet<string>): boolean {
  return (
    url.protocol === 'https:' &&
    url.port === '' &&
    url.username === '' &&
    url.password === '' &&
    allowedHosts.has(url.hostname)
  );
}

// Node가 연결 전에 부르는 lookup. 이름 확인 결과를 전부 받아 하나라도 공용이 아니면 연결하지 않는다
// (첫 주소만 보면 나머지 주소로 붙는 경우를 놓친다). Node는 options.all에 따라 두 모양의 콜백을 기대한다.
function guardedLookup(lookupFn: LookupAllFn): LookupFunction {
  return (hostname, options, callback) => {
    lookupFn(hostname, { ...options, all: true }, (err, addresses) => {
      if (err) {
        callback(err, '', 0);
        return;
      }
      if (
        addresses.length === 0 ||
        addresses.some((a) => !isPublicAddress(a.address))
      ) {
        callback(new SafeGetError('not_public_ip'), '', 0);
        return;
      }
      if (options.all) {
        callback(null, addresses);
      } else {
        callback(null, addresses[0].address, addresses[0].family);
      }
    });
  };
}

function headerValue(v: string | string[] | undefined): string | null {
  if (v === undefined) return null;
  return Array.isArray(v) ? (v[0] ?? null) : v;
}
