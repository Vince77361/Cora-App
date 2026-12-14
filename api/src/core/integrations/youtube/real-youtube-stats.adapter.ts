import { ExternalServiceError } from '../http/external-service-error';
import { forService, type HttpFetch } from '../http/http-fetch';
import {
  YoutubeQuotaError,
  YoutubeStatsPort,
  YoutubeVideoNotFoundError,
  type YoutubeVideoStats,
} from './youtube-stats.port';
import { YOUTUBE_VIDEO_ID_PATTERN } from './youtube-video-id';

const SERVICE = 'youtube';
const VIDEOS_URL = 'https://www.googleapis.com/youtube/v3/videos';
// 할당량 소진을 뜻하는 이유 값들. 그 밖의 403(권한·키 제한)은 다시 시도해도 같아서 할당량 오류로 보지 않는다.
const QUOTA_REASONS = new Set([
  'quotaExceeded',
  'dailyLimitExceeded',
  'rateLimitExceeded',
  'userRateLimitExceeded',
]);

type Json = Record<string, unknown>;
const isRecord = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

// YouTube Data API v3 videos.list(part=statistics,snippet)로 읽는다. 호출 한 번이 할당량 1이다.
// API 키는 쿼리에 실려 나가므로 오류에 요청 주소·원인(cause)·본문을 싣지 않는다.
// 시간 제한은 다른 외부 어댑터와 같은 기본값(http-fetch의 DEFAULT_HTTP_TIMEOUT_MS)을 쓴다.
export class RealYoutubeStatsAdapter extends YoutubeStatsPort {
  private readonly http: HttpFetch;
  private readonly apiKey: string;

  constructor(deps: { http: HttpFetch; apiKey: string }) {
    super();
    this.http = forService(SERVICE, deps.http);
    this.apiKey = deps.apiKey;
  }

  async readVideo(videoId: string): Promise<YoutubeVideoStats> {
    // 모양이 틀린 id는 있을 수 없는 영상이다. 할당량을 쓰지 않고 바로 답한다.
    if (!YOUTUBE_VIDEO_ID_PATTERN.test(videoId)) {
      throw new YoutubeVideoNotFoundError();
    }
    const query = new URLSearchParams({
      part: 'statistics,snippet',
      id: videoId,
      key: this.apiKey,
    });
    const res = await this.http(`${VIDEOS_URL}?${query.toString()}`, {
      method: 'GET',
    });
    if (!res.ok) throw await this.failure(res);
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      throw invalidResponse();
    }
    return parseVideo(body);
  }

  private async failure(res: Response): Promise<Error> {
    if (res.status >= 500 || res.status === 429) {
      await res.body?.cancel().catch(() => undefined);
      return new YoutubeQuotaError();
    }
    if (res.status === 403 && (await hasQuotaReason(res))) {
      return new YoutubeQuotaError();
    }
    await res.body?.cancel().catch(() => undefined);
    return new ExternalServiceError(
      SERVICE,
      res.status >= 400 && res.status < 500 ? 'REJECTED' : 'INVALID_RESPONSE',
      res.status,
    );
  }
}

async function hasQuotaReason(res: Response): Promise<boolean> {
  try {
    const body: unknown = await res.json();
    if (!isRecord(body) || !isRecord(body.error)) return false;
    const { errors } = body.error;
    return (
      Array.isArray(errors) &&
      errors.some(
        (e) =>
          isRecord(e) &&
          typeof e.reason === 'string' &&
          QUOTA_REASONS.has(e.reason),
      )
    );
  } catch {
    return false;
  }
}

const invalidResponse = () =>
  new ExternalServiceError(SERVICE, 'INVALID_RESPONSE', 200);

// API는 숫자를 문자열로 준다. 숫자 모양이 아니면 조용히 0으로 두지 않고 잘못된 응답으로 본다.
function count(value: unknown): number {
  if (typeof value !== 'string' || !/^\d{1,15}$/.test(value)) {
    throw invalidResponse();
  }
  return Number(value);
}

function optionalCount(value: unknown): number | null {
  return value === undefined ? null : count(value);
}

function parseVideo(body: unknown): YoutubeVideoStats {
  if (!isRecord(body) || !Array.isArray(body.items)) throw invalidResponse();
  // 없거나 비공개인 영상은 items가 빈 배열로 온다.
  if (body.items.length === 0) throw new YoutubeVideoNotFoundError();
  const item: unknown = body.items[0];
  if (
    !isRecord(item) ||
    !isRecord(item.snippet) ||
    !isRecord(item.statistics)
  ) {
    throw invalidResponse();
  }
  const { channelId, publishedAt } = item.snippet;
  if (typeof channelId !== 'string' || typeof publishedAt !== 'string') {
    throw invalidResponse();
  }
  const published = new Date(publishedAt);
  if (Number.isNaN(published.getTime())) throw invalidResponse();
  const { viewCount, likeCount, commentCount } = item.statistics;
  return {
    channelId,
    views: count(viewCount),
    likes: optionalCount(likeCount),
    comments: optionalCount(commentCount),
    publishedAt: published,
  };
}
