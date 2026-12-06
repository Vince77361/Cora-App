import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { Logger } from '@nestjs/common';
import type { SourceLinkKind } from '@prisma/client';
// 같은 연동 폴더 안의 순수 함수다. 블로그 RSS 어댑터가 쓰던 판정(IPv4·IPv6·IPv4 매핑 주소)을 한 곳으로 두려고 그대로 쓴다.
import { isPublicAddress } from '../blog-feed/public-address';
import type { HttpFetch } from '../http/http-fetch';
import { cleanText, readPageMeta } from './open-graph';
import { parseAllowedHosts } from './store-link-hosts';
import {
  SourceLinkInput,
  StoreLinkAnalysisError,
  StoreLinkPort,
  StoreLinkResult,
} from './store-link.port';

// 설계 3.3: 응답은 1MB, 시간은 링크 하나(리다이렉트 전체)에 5초. 재시도하지 않는다.
export const STORE_LINK_MAX_BYTES = 1_000_000;
export const STORE_LINK_TIMEOUT_MS = 5_000;
// 따라가는 리다이렉트는 3번까지다(네이버 단축 주소 한 번이면 보통 충분하다). 네 번째 리다이렉트를 만나면 거절한다.
export const STORE_LINK_MAX_REDIRECTS = 3;

// 가게 이름 칸(PATCH 검증)이 30자까지라, 더 긴 제목은 잘라 쓰지 않고 비워 둔다(잘린 이름은 틀린 이름이다).
const NAME_MAX = 30;
const SUMMARY_MAX = 100;
const USER_AGENT = 'Cora-LinkPreview/1.0';

// 이름은 가게를 가리키는 페이지에서만 읽는다. 후기 글(REVIEW_POST)의 제목은 글 제목이라 이름으로 쓰지 않는다.
const NAME_SOURCE_ORDER: readonly SourceLinkKind[] = [
  'NAVER_MAP',
  'CATCHTABLE',
  'INSTAGRAM',
];

// 제목 끝에 붙는 서비스 이름. 확실한 꼴만 지운다(어긋나면 지우지 않고 그대로 둔다).
const SERVICE_SUFFIXES: readonly RegExp[] = [
  /\s*[:\-|·•]\s*(?:네이버\s*지도|네이버\s*플레이스)\s*$/,
  /\s*[:\-|·•]\s*(?:캐치테이블|CatchTable)\s*$/i,
  // 인스타그램: "이름 (@아이디) • Instagram ..."
  /\s*\(@[A-Za-z0-9._]{1,30}\)\s*[•·]\s*Instagram.*$/i,
];
// 서비스 이름 자체가 제목인 페이지(로그인 벽, 빈 페이지)는 가게 이름이 아니다.
const GENERIC_TITLES = new Set([
  'instagram',
  '네이버 지도',
  '네이버지도',
  '네이버 플레이스',
  '네이버',
  '캐치테이블',
  'catchtable',
]);

export type ResolveHost = (host: string) => Promise<string[]>;

// 운영 기본값. 이름 하나가 여러 주소로 풀릴 수 있어 전부 받아 검사한다.
export const defaultResolveHost: ResolveHost = async (host) =>
  (await lookup(host, { all: true })).map((entry) => entry.address);

export type LinkPreviewStoreLinkOptions = {
  http: HttpFetch;
  resolveHost?: ResolveHost;
  // 비우면 기본 목록(store-link-hosts.ts). 운영은 STORE_LINK_ALLOWED_HOSTS가 정한다.
  allowedHosts?: ReadonlySet<string>;
  timeoutMs?: number;
};

type UnreadableReason =
  | 'url_invalid'
  | 'host_not_allowed'
  | 'dns_failed'
  | 'not_public_ip'
  | 'redirect_limit'
  | 'redirect_invalid'
  | 'bad_status'
  | 'not_html'
  | 'timeout'
  | 'network';

// 한 링크를 읽지 못한 이유. 주소(가게 아이디가 든다)와 응답 본문은 싣지 않고 분류만 남긴다.
class LinkUnreadable extends Error {
  constructor(readonly reason: UnreadableReason) {
    super(reason);
  }
}

type LinkPreview = {
  kind: SourceLinkKind;
  name: string | null;
  description: string | null;
};

// 가게 링크의 공개 페이지에서 Open Graph 제목·설명만 읽는 어댑터(설계 3.3 경우 2, 크롤링·로그인 없음).
// 사장님이 넣은 주소를 서버가 직접 내려받으므로 SSRF 방어가 이 파일의 중심이다:
// https·허용 호스트·기본 포트·사용자 정보 없음, 이름 확인 결과가 모두 공용 주소일 때만 요청하고,
// 리다이렉트는 자동으로 따르지 않고 한 번마다 같은 검사를 다시 한다.
// 남는 위험: 이름을 확인한 시점과 fetch가 연결하는 시점이 달라(TOCTOU) 공격자의 DNS가 그 사이에 답을 바꾸는
// DNS 리바인딩은 막지 못한다. 허용 호스트가 모두 네이버·캐치테이블·인스타그램이라 공격자가 DNS를 쥘 수 없다는 점에 기대고,
// 연결 시점 검사(블로그 RSS의 safeGet처럼 lookup을 끼운 https 에이전트)는 만들지 않았다.
export class LinkPreviewStoreLinkAdapter extends StoreLinkPort {
  private readonly logger = new Logger(LinkPreviewStoreLinkAdapter.name);
  private readonly http: HttpFetch;
  private readonly resolveHost: ResolveHost;
  private readonly allowedHosts: ReadonlySet<string>;
  private readonly timeoutMs: number;

  constructor(options: LinkPreviewStoreLinkOptions) {
    super();
    this.http = options.http;
    this.resolveHost = options.resolveHost ?? defaultResolveHost;
    this.allowedHosts = options.allowedHosts ?? parseAllowedHosts(undefined);
    this.timeoutMs = options.timeoutMs ?? STORE_LINK_TIMEOUT_MS;
  }

  async analyze(links: SourceLinkInput[]): Promise<StoreLinkResult> {
    const previews = await Promise.all(links.map((link) => this.preview(link)));

    let name: string | null = null;
    for (const kind of NAME_SOURCE_ORDER) {
      name =
        previews.find((p) => p?.kind === kind && p.name !== null)?.name ?? null;
      if (name !== null) break;
    }
    // 입력 순서를 지킨다. 설명이 없는 링크는 줄을 만들지 않는다(서비스가 그 링크를 요약 없이 저장한다).
    const linkSummaries = previews.flatMap((p) =>
      p?.description ? [{ kind: p.kind, summary: p.description }] : [],
    );
    if (name === null && linkSummaries.length === 0) {
      throw new StoreLinkAnalysisError();
    }
    return {
      store: {
        name,
        category: null,
        neighborhood: null,
        signatureMenu: null,
        hours: null,
        seats: null,
        bestShootingTime: null,
        // AI 초안은 하지 않기로 했다(2026-12-03). 소개 글은 사장님이 쓴다.
        intro: null,
        industry: null,
        regionSido: null,
        regionSigungu: null,
        reviewCount: null,
        tags: [],
        customerPhrases: [],
      },
      // 사진은 저작권을 확인하기 전까지 가져오지 않는다(설계 3.3). 사장님이 직접 올린다.
      coverPhoto: null,
      linkSummaries,
    };
  }

  // 링크 하나를 읽는다. 실패는 그 링크만 비우고(다른 링크가 이름을 줄 수 있다) 이유 분류만 로그에 남긴다.
  private async preview(link: SourceLinkInput): Promise<LinkPreview | null> {
    try {
      const html = await this.fetchHtml(link.url);
      const meta = readPageMeta(html);
      return {
        kind: link.kind,
        name: storeNameFrom(meta.ogTitle ?? meta.pageTitle),
        description: summaryFrom(meta.ogDescription),
      };
    } catch (error) {
      const reason = error instanceof LinkUnreadable ? error.reason : 'network';
      this.logger.warn(
        `가게 링크를 읽지 못함 kind=${link.kind} reason=${reason}`,
      );
      return null;
    }
  }

  private async fetchHtml(rawUrl: string): Promise<string> {
    // 리다이렉트까지 합쳐 한 번만 재는 시간 제한. 이름 확인과 본문 읽기도 이 안에서 끝나야 한다.
    const signal = AbortSignal.timeout(this.timeoutMs);
    try {
      let url = parseUrl(rawUrl);
      for (let hop = 0; ; hop++) {
        await this.assertSafe(url, signal);
        const res = await this.get(url, signal);
        if (res.status >= 300 && res.status < 400) {
          await res.body?.cancel().catch(() => undefined);
          if (hop >= STORE_LINK_MAX_REDIRECTS) {
            throw new LinkUnreadable('redirect_limit');
          }
          const location = res.headers.get('location');
          if (!location) throw new LinkUnreadable('redirect_invalid');
          // 상대 주소는 지금 주소를 기준으로 푼다. 다음 반복이 목적지를 처음부터 다시 검사한다.
          url = parseUrl(location, url);
          continue;
        }
        if (!res.ok) {
          await res.body?.cancel().catch(() => undefined);
          throw new LinkUnreadable('bad_status');
        }
        if (
          !/^(text\/html|application\/xhtml\+xml)\b/i.test(
            res.headers.get('content-type') ?? '',
          )
        ) {
          await res.body?.cancel().catch(() => undefined);
          throw new LinkUnreadable('not_html');
        }
        return await readCapped(res, signal);
      }
    } catch (error) {
      if (error instanceof LinkUnreadable) throw error;
      throw new LinkUnreadable(signal.aborted ? 'timeout' : 'network');
    }
  }

  private async assertSafe(url: URL, signal: AbortSignal): Promise<void> {
    if (
      url.protocol !== 'https:' ||
      url.port !== '' ||
      url.username !== '' ||
      url.password !== '' ||
      !this.allowedHosts.has(url.hostname) ||
      // 허용 목록에 IP를 적어도 직접 적은 IP 주소로는 가지 않는다.
      isIP(url.hostname.replace(/^\[(.*)\]$/, '$1')) !== 0
    ) {
      throw new LinkUnreadable('host_not_allowed');
    }
    let addresses: string[];
    try {
      addresses = await abortable(this.resolveHost(url.hostname), signal);
    } catch {
      throw new LinkUnreadable(signal.aborted ? 'timeout' : 'dns_failed');
    }
    // 하나라도 공용이 아니면 거절한다: 첫 주소만 보면 나머지 주소로 붙는 경우를 놓친다.
    if (addresses.length === 0 || addresses.some((a) => !isPublicAddress(a))) {
      throw new LinkUnreadable('not_public_ip');
    }
  }

  private get(url: URL, signal: AbortSignal): Promise<Response> {
    return this.http(url.href, {
      method: 'GET',
      // 리다이렉트는 우리가 직접 따라가며 한 번마다 검사한다.
      redirect: 'manual',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml;q=0.9',
        'Accept-Language': 'ko-KR,ko;q=0.9',
      },
      // 쿠키·Referer를 보내지 않는다.
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal,
      timeoutMs: this.timeoutMs,
    });
  }
}

function parseUrl(value: string, base?: URL): URL {
  try {
    return new URL(value, base);
  } catch {
    throw new LinkUnreadable('url_invalid');
  }
}

// 1MB까지만 읽고 멈춘다(연결을 닫아 나머지를 받지 않는다). 메타 태그는 <head>에 있어 앞부분이면 충분하다.
async function readCapped(res: Response, signal: AbortSignal): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return '';
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (total < STORE_LINK_MAX_BYTES) {
      const { done, value } = await abortable(reader.read(), signal);
      if (done) break;
      const room = STORE_LINK_MAX_BYTES - total;
      const part = value.length > room ? value.subarray(0, room) : value;
      chunks.push(Buffer.from(part));
      total += part.length;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return Buffer.concat(chunks, total).toString('utf8');
}

// 시간 제한이 끝나면 기다리던 일도 함께 끝낸다(이름 확인·본문 읽기가 멈춰도 요청이 매달리지 않게).
function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('aborted'));
      return;
    }
    const onAbort = () => reject(new Error('aborted'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => {
      signal.removeEventListener('abort', onAbort);
    });
  });
}

function storeNameFrom(title: string | null): string | null {
  if (title === null) return null;
  let name = title;
  for (const suffix of SERVICE_SUFFIXES) name = name.replace(suffix, '');
  name = cleanText(name) ?? '';
  if (name === '' || GENERIC_TITLES.has(name.toLowerCase())) return null;
  return name.length > NAME_MAX ? null : name;
}

function summaryFrom(description: string | null): string | null {
  if (description === null) return null;
  return description.length > SUMMARY_MAX
    ? `${description.slice(0, SUMMARY_MAX - 1).trimEnd()}…`
    : description;
}
