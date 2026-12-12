import { Clock } from '../../common/clock';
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

  constructor(deps: {
    http: HttpFetch;
    clock: Clock;
    config: InstagramLoginConfig;
  }) {
    this.http = forService(SERVICE, deps.http);
    this.clock = deps.clock;
    this.config = deps.config;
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
      if (!Array.isArray(data) || data.length === 0) return null;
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
