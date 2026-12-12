import { Clock } from '../../common/clock';
import { safeGet, SafeGetError } from '../blog-feed/safe-get';
import { ExternalServiceError } from '../http/external-service-error';
import { forService, type HttpFetch } from '../http/http-fetch';
import { readJson } from '../http/read-json';
import { SnsPersonalAccountError } from '../platform-metrics';
import { toPortError } from './instagram-errors';

const SERVICE = 'instagram';

// 그래프 API 버전은 여기 한 곳에서만 정한다.
export const INSTAGRAM_GRAPH_VERSION = 'v27.0';
// 소유 확인이 게시물 목록을 넘겨 볼 쪽 수와 쪽 크기. 협업 게시물은 수락 뒤에 올린 최근 글이라 약 500건이면 닿는다.
export const INSTAGRAM_MEDIA_PAGE_LIMIT = 10;
export const INSTAGRAM_MEDIA_PAGE_SIZE = 50;
// 지표 읽기에 필요한 권한만 요청한다.
export const INSTAGRAM_SCOPES = [
  'instagram_business_basic',
  'instagram_business_manage_insights',
];

const AUTHORIZE_URL = 'https://www.instagram.com/oauth/authorize';
const CODE_EXCHANGE_URL = 'https://api.instagram.com/oauth/access_token';
const GRAPH_HOST = 'https://graph.instagram.com';
const GRAPH_URL = `${GRAPH_HOST}/${INSTAGRAM_GRAPH_VERSION}`;
const MEDIA_FIELDS = 'id,shortcode,permalink,media_type,timestamp';
const INSIGHT_METRICS = [
  'views',
  'reach',
  'likes',
  'comments',
  'saved',
  'shares',
] as const;
// 포트폴리오 가져오기 목록이 읽는 필드. 앨범은 children에서 첫 장을 고른다.
// 앨범 자체에는 thumbnail_url이 없어서, 첫 장이 영상이면 그 장의 thumbnail_url이 있어야 목록에서 빠지지 않는다.
const PORTFOLIO_MEDIA_FIELDS =
  'id,media_type,caption,media_url,thumbnail_url,permalink,timestamp,children{media_type,media_url,thumbnail_url}';
const SINGLE_MEDIA_FIELDS =
  'id,media_type,caption,media_url,thumbnail_url,children{media_type,media_url,thumbnail_url}';
// 파일은 인스타그램 CDN에서만 받는다. 점으로 시작해 `cdninstagram.com` 자체나 `evilcdninstagram.com`을 거른다.
const MEDIA_HOST_SUFFIXES = ['.cdninstagram.com', '.fbcdn.net'];
// 공통 모델 16장: 영상은 100MB까지만 가져온다. 이를 넘는 응답은 읽는 도중 끊는다.
export const INSTAGRAM_MEDIA_MAX_BYTES = 100 * 1024 * 1024;
const MEDIA_TIMEOUT_MS = 60_000;
// 가져올 수 있는 파일 형식. 서비스가 받는 사진(jpeg·png·heic)과 영상(mp4)이다.
const MEDIA_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/heic',
  'video/mp4',
];
// 프로페셔널 계정만 연결할 수 있다.
const PROFESSIONAL_ACCOUNT_TYPES = ['business', 'media_creator'];

export interface InstagramLoginConfig {
  appId: string;
  appSecret: string;
  redirectUri: string;
}

export type InstagramInsights = Partial<
  Record<(typeof INSIGHT_METRICS)[number], number>
>;

// 포트폴리오 가져오기가 쓰는 게시물 한 개. 앨범은 첫 장만 담는다.
export interface InstagramMediaItem {
  id: string;
  kind: 'PHOTO' | 'VIDEO';
  caption: string | null;
  // 사진·영상 파일 주소(서명이 든 CDN 주소라 로그·오류에 싣지 않는다).
  mediaUrl: string;
  // 격자에 보일 그림. 사진은 파일 자체, 영상은 첫 화면 그림이다.
  thumbnailUrl: string;
}

type Json = Record<string, unknown>;

const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const invalidResponse = () =>
  new ExternalServiceError(SERVICE, 'INVALID_RESPONSE', 200);

// 응답이 `{data:[{…}]}`로 감싸져 오든 평면 객체로 오든 안쪽 객체를 꺼낸다
// (공식 예시는 감싸져 있고 실제 응답은 확인 전이라 두 모양을 모두 받는다).
function unwrap(body: Json): Json {
  const { data } = body;
  if (Array.isArray(data) && data.length > 0 && isRecord(data[0])) {
    return data[0];
  }
  return body;
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

function idString(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return nonEmptyString(value);
}

// 목록 항목 하나를 가져오기용 게시물로 바꾼다. 쓸 수 없으면 null이다:
// media_url이 없는 것(저작권 음원 영상 등), 사진·영상이 아닌 것, 첫 화면 그림이 없는 영상.
function toMediaItem(raw: unknown): InstagramMediaItem | null {
  if (!isRecord(raw)) return null;
  const id = idString(raw.id);
  if (id === null) return null;
  let source: Json = raw;
  if (raw.media_type === 'CAROUSEL_ALBUM') {
    const children = isRecord(raw.children) ? raw.children.data : undefined;
    const first: unknown = Array.isArray(children) ? children[0] : undefined;
    if (!isRecord(first)) return null;
    source = first;
  }
  const mediaUrl = nonEmptyString(source.media_url);
  if (mediaUrl === null) return null;
  const caption = nonEmptyString(raw.caption);
  if (source.media_type === 'IMAGE') {
    return { id, kind: 'PHOTO', caption, mediaUrl, thumbnailUrl: mediaUrl };
  }
  if (source.media_type === 'VIDEO') {
    // 앨범 자식 영상은 자식의 그림이 목록에 없을 수 있어 게시물 쪽 그림을 쓴다.
    const thumbnailUrl = nonEmptyString(
      source.thumbnail_url ?? raw.thumbnail_url,
    );
    if (thumbnailUrl === null) return null;
    return { id, kind: 'VIDEO', caption, mediaUrl, thumbnailUrl };
  }
  return null;
}

// https, 기본 포트, 사용자 정보 없음, 그리고 허용 접미사 호스트일 때만 받는다.
function parseMediaUrl(value: string): URL | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (
    url.protocol !== 'https:' ||
    url.port !== '' ||
    url.username !== '' ||
    url.password !== '' ||
    !MEDIA_HOST_SUFFIXES.some((suffix) => url.hostname.endsWith(suffix))
  ) {
    return null;
  }
  return url;
}

function withQuery(base: string, params: Record<string, string>): string {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

// 미디어 permalink(`/p/{code}/`, `/reel/{code}/`, `/tv/{code}/`)에서 shortcode를 뽑는다.
function shortcodeOfPermalink(permalink: string): string | null {
  try {
    const segments = new URL(permalink).pathname.split('/').filter(Boolean);
    const index = segments.findIndex((s) =>
      ['p', 'reel', 'reels', 'tv'].includes(s),
    );
    return index >= 0 ? (segments[index + 1] ?? null) : null;
  } catch {
    return null;
  }
}

// 다음 쪽 주소. 응답이 준 주소로 토큰을 보내므로 인스타그램 그래프 호스트일 때만 따르고,
// 주소에 딸려 온 access_token은 지운다(토큰은 헤더로만 보낸다).
function safeNextUrl(next: unknown): string | null {
  if (typeof next !== 'string') return null;
  try {
    const url = new URL(next);
    if (url.protocol !== 'https:' || url.host !== 'graph.instagram.com') {
      return null;
    }
    url.searchParams.delete('access_token');
    return url.toString();
  } catch {
    return null;
  }
}

// Instagram Login(graph.instagram.com) HTTP만 한다. 오류 메시지에는 요청 주소·본문·토큰을 싣지 않는다.
export class InstagramLoginClient {
  private readonly http: HttpFetch;
  private readonly clock: Clock;
  private readonly config: InstagramLoginConfig;

  private readonly safeGetFn: typeof safeGet;

  // safeGetFn은 파일 내려받기에만 쓰고, 시험은 네트워크 없이 손으로 쓴 함수를 넣는다.
  constructor(deps: {
    http: HttpFetch;
    clock: Clock;
    config: InstagramLoginConfig;
    safeGetFn?: typeof safeGet;
  }) {
    this.http = forService(SERVICE, deps.http);
    this.clock = deps.clock;
    this.config = deps.config;
    this.safeGetFn = deps.safeGetFn ?? safeGet;
  }

  // 모바일에서는 이미 로그인된 다른 계정이 자동으로 쓰이지 않게 force_reauth를 켠다.
  authorizeUrl(state: string): string {
    return withQuery(AUTHORIZE_URL, {
      client_id: this.config.appId,
      redirect_uri: this.config.redirectUri,
      response_type: 'code',
      scope: INSTAGRAM_SCOPES.join(','),
      state,
      force_reauth: 'true',
    });
  }

  async exchangeCode(code: string): Promise<{ shortToken: string }> {
    const body = await this.send(CODE_EXCHANGE_URL, {
      method: 'POST',
      body: new URLSearchParams({
        client_id: this.config.appId,
        client_secret: this.config.appSecret,
        grant_type: 'authorization_code',
        redirect_uri: this.config.redirectUri,
        code,
      }),
    });
    const shortToken = nonEmptyString(unwrap(body).access_token);
    if (shortToken === null) throw invalidResponse();
    return { shortToken };
  }

  // 앱 시크릿이 들어가므로 서버에서만 부른다. 문서가 쿼리 access_token만 적고 있어 그대로 따른다.
  exchangeLongLived(
    shortToken: string,
  ): Promise<{ accessToken: string; expiresAt: Date }> {
    return this.readToken(
      withQuery(`${GRAPH_HOST}/access_token`, {
        grant_type: 'ig_exchange_token',
        client_secret: this.config.appSecret,
        access_token: shortToken,
      }),
    );
  }

  refresh(
    accessToken: string,
  ): Promise<{ accessToken: string; expiresAt: Date }> {
    return this.readToken(
      withQuery(`${GRAPH_HOST}/refresh_access_token`, {
        grant_type: 'ig_refresh_token',
        access_token: accessToken,
      }),
    );
  }

  async me(accessToken: string): Promise<{
    userId: string;
    username: string;
    accountType: string;
    followers: number | null;
  }> {
    const body = await this.graph(
      withQuery(`${GRAPH_URL}/me`, {
        fields: 'user_id,username,account_type,followers_count',
      }),
      accessToken,
    );
    const profile = unwrap(body);
    // 미디어 조회의 {ig-user-id}는 id가 아니라 user_id다.
    const userId = idString(profile.user_id);
    const username = nonEmptyString(profile.username);
    const accountType = nonEmptyString(profile.account_type);
    if (userId === null || username === null || accountType === null) {
      throw invalidResponse();
    }
    if (!PROFESSIONAL_ACCOUNT_TYPES.includes(accountType.toLowerCase())) {
      throw new SnsPersonalAccountError();
    }
    const followers =
      typeof profile.followers_count === 'number' &&
      Number.isFinite(profile.followers_count)
        ? profile.followers_count
        : null;
    return { userId, username, accountType, followers };
  }

  // 공식 문서에 shortcode로 media id를 바로 찾는 엔드포인트가 없어서 목록을 넘기며 비교한다.
  // 쪽 수를 제한해 게시물이 아주 많아도 무한히 넘기지 않는다(못 찾으면 null = 내 게시물 아님).
  async findMediaByShortcode(
    accessToken: string,
    userId: string,
    shortcode: string,
  ): Promise<{ id: string } | null> {
    const firstUrl = withQuery(
      `${GRAPH_URL}/${encodeURIComponent(userId)}/media`,
      { fields: MEDIA_FIELDS, limit: String(INSTAGRAM_MEDIA_PAGE_SIZE) },
    );
    let url: string | null = firstUrl;
    for (
      let page = 0;
      page < INSTAGRAM_MEDIA_PAGE_LIMIT && url !== null;
      page++
    ) {
      const body = await this.graph(url, accessToken);
      const { data, paging } = body;
      // 목록이 아닌 200은 모양이 틀린 응답이다. "내 게시물 아님"으로 보면 크리에이터가 엉뚱한 것을 고치므로 장애로 올린다.
      if (!Array.isArray(data)) throw invalidResponse();
      if (data.length === 0) return null;
      for (const item of data as unknown[]) {
        if (!isRecord(item)) continue;
        const id = idString(item.id);
        if (id === null) continue;
        const itemCode =
          nonEmptyString(item.shortcode) ??
          (typeof item.permalink === 'string'
            ? shortcodeOfPermalink(item.permalink)
            : null);
        if (itemCode === shortcode) return { id };
      }
      url = this.nextPageUrl(firstUrl, url, paging);
    }
    return null;
  }

  // 포트폴리오 가져오기용 최근 게시물. 한 쪽만 읽고 limit개까지만 돌려준다(쪽을 넘기지 않는다).
  async listMedia(
    accessToken: string,
    userId: string,
    limit: number,
  ): Promise<InstagramMediaItem[]> {
    const body = await this.graph(
      withQuery(`${GRAPH_URL}/${encodeURIComponent(userId)}/media`, {
        fields: PORTFOLIO_MEDIA_FIELDS,
        limit: String(limit),
      }),
      accessToken,
    );
    if (!Array.isArray(body.data)) throw invalidResponse();
    const items: InstagramMediaItem[] = [];
    for (const raw of body.data as unknown[]) {
      const item = toMediaItem(raw);
      if (item !== null) items.push(item);
    }
    return items.slice(0, limit);
  }

  // 게시물 하나의 파일 주소. 서명된 CDN 주소는 오래 쓰지 못해서 내려받기 직전에 새로 읽는다. 쓸 수 없으면 null이다.
  async getMedia(
    accessToken: string,
    mediaId: string,
  ): Promise<InstagramMediaItem | null> {
    const body = await this.graph(
      withQuery(`${GRAPH_URL}/${encodeURIComponent(mediaId)}`, {
        fields: SINGLE_MEDIA_FIELDS,
      }),
      accessToken,
    );
    return toMediaItem(body);
  }

  // 인스타그램 CDN에서 파일을 받는다. 호스트 허용 목록·https·리다이렉트 거부·크기 상한·공용 IP 검사는 safeGet이 한다.
  // 토큰은 보내지 않는다(서명이 주소에 들어 있다). 오류에는 주소를 싣지 않는다(서명 쿼리가 든다).
  async download(url: string): Promise<{ bytes: Buffer; contentType: string }> {
    const target = parseMediaUrl(url);
    if (target === null) throw invalidResponse();
    let res;
    try {
      res = await this.safeGetFn(target, {
        // 위에서 접미사로 통과시킨 이 호스트 하나만 허용한다(safeGet은 정확히 같은 이름만 비교한다).
        allowedHosts: new Set([target.hostname]),
        maxBytes: INSTAGRAM_MEDIA_MAX_BYTES,
        timeoutMs: MEDIA_TIMEOUT_MS,
        accept: 'image/*,video/mp4',
      });
    } catch (error) {
      throw mediaFetchError(error);
    }
    if (res.status < 200 || res.status >= 300) {
      throw new ExternalServiceError(
        SERVICE,
        mediaStatusKind(res.status),
        res.status,
      );
    }
    const contentType = (res.contentType ?? '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    if (!MEDIA_CONTENT_TYPES.includes(contentType) || res.body.length === 0) {
      throw invalidResponse();
    }
    return { bytes: res.body, contentType };
  }

  // 없는 지표는 결과에 넣지 않는다(플랫폼은 없는 데이터를 0이 아니라 빈 값으로 준다).
  async insights(
    accessToken: string,
    mediaId: string,
  ): Promise<InstagramInsights> {
    const body = await this.graph(
      withQuery(`${GRAPH_URL}/${encodeURIComponent(mediaId)}/insights`, {
        metric: INSIGHT_METRICS.join(','),
      }),
      accessToken,
    );
    const { data } = body;
    if (data === undefined) return {};
    if (!Array.isArray(data)) throw invalidResponse();
    const result: InstagramInsights = {};
    for (const item of data as unknown[]) {
      if (!isRecord(item) || !Array.isArray(item.values)) continue;
      const first: unknown = item.values[0];
      if (!isRecord(first) || typeof first.value !== 'number') continue;
      const name = INSIGHT_METRICS.find((m) => m === item.name);
      if (name !== undefined) result[name] = first.value;
    }
    return result;
  }

  // 목록이 준 다음 쪽 주소를 쓰고, 없으면 같은 목록 주소에 after 커서를 붙인다.
  private nextPageUrl(
    firstUrl: string,
    currentUrl: string,
    paging: unknown,
  ): string | null {
    if (!isRecord(paging)) return null;
    const next = safeNextUrl(paging.next);
    if (next !== null && next !== currentUrl) return next;
    const after = isRecord(paging.cursors)
      ? nonEmptyString(paging.cursors.after)
      : null;
    if (after === null) return null;
    const url = withQuery(firstUrl, { after });
    return url === currentUrl ? null : url;
  }

  private async readToken(
    url: string,
  ): Promise<{ accessToken: string; expiresAt: Date }> {
    // 이 주소에는 토큰·시크릿이 쿼리로 들어 있어 오류에 싣지 않는다(send가 주소를 던지지 않는다).
    const body = await this.send(url, { method: 'GET' });
    const accessToken = nonEmptyString(body.access_token);
    const expiresIn = body.expires_in;
    if (
      accessToken === null ||
      typeof expiresIn !== 'number' ||
      !Number.isFinite(expiresIn)
    ) {
      throw invalidResponse();
    }
    return {
      accessToken,
      expiresAt: new Date(this.clock.now().getTime() + expiresIn * 1000),
    };
  }

  // 그래프 호출은 토큰을 쿼리가 아니라 Authorization 헤더로 보낸다(주소가 로그에 찍혀도 토큰이 새지 않는다).
  private graph(url: string, accessToken: string): Promise<Json> {
    return this.send(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  }

  private async send(
    url: string,
    init: {
      method: string;
      headers?: Record<string, string>;
      body?: URLSearchParams;
    },
  ): Promise<Json> {
    const res = await this.http(url, init);
    if (!res.ok) throw await portErrorOf(res);
    return readJson(SERVICE, res, isRecord);
  }
}

function mediaStatusKind(
  status: number,
): 'REJECTED' | 'UNAVAILABLE' | 'INVALID_RESPONSE' {
  if (status >= 400 && status < 500) return 'REJECTED';
  if (status >= 500) return 'UNAVAILABLE';
  return 'INVALID_RESPONSE';
}

// safeGet의 실패를 서비스 오류로 바꾼다. 원인(주소가 든 메시지)은 붙이지 않는다.
function mediaFetchError(error: unknown): ExternalServiceError {
  if (error instanceof SafeGetError) {
    if (error.kind === 'timeout') {
      return new ExternalServiceError(SERVICE, 'TIMEOUT');
    }
    if (error.kind === 'network') {
      return new ExternalServiceError(SERVICE, 'UNAVAILABLE');
    }
    // 허용 밖 호스트·내부망 주소·리다이렉트·한도 초과는 우리가 받으면 안 되는 응답이다.
    return invalidResponse();
  }
  return new ExternalServiceError(SERVICE, 'UNAVAILABLE');
}

async function portErrorOf(res: Response): Promise<Error> {
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    // 본문이 JSON이 아니면 상태 코드만으로 판단한다.
    body = undefined;
  }
  return toPortError(body, res.status, res.headers);
}
