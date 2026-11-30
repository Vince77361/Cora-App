import { Logger } from '@nestjs/common';
import { Clock, SystemClock } from '../../common/clock';
import { AppError } from '../../common/errors/app-error';
import { startOfKstDay } from '../../common/kst';
import { NaverLocalItem, toCandidate } from './naver-place.mapper';
import {
  PlaceCandidate,
  PlaceSearchError,
  PlaceSearchPort,
} from './place-search.port';

const MAX_RESULTS = 5;
const TIMEOUT_MS = 5_000;
// 정상 응답은 5건이라 수 KB다. 이보다 크면 이상한 응답이라 메모리에 올리지 않고 버린다.
const MAX_BODY_BYTES = 1_000_000;
// 네이버 검색 API의 하루 한도는 25,000회로 공통이다. 여유를 1,000회 둔다.
const DEFAULT_DAILY_BUDGET = 24_000;

const ENDPOINTS = {
  openapi: {
    url: 'https://openapi.naver.com/v1/search/local.json',
    idHeader: 'X-Naver-Client-Id',
    secretHeader: 'X-Naver-Client-Secret',
  },
  apihub: {
    url: 'https://naverapihub.apigw.ntruss.com/search/v1/local',
    idHeader: 'X-NCP-APIGW-API-KEY-ID',
    secretHeader: 'X-NCP-APIGW-API-KEY',
  },
} as const;

export type NaverPlaceSearchOptions = {
  clientId: string;
  clientSecret: string;
  api: 'openapi' | 'apihub';
  fetchFn?: typeof fetch;
  clock?: Clock;
  dailyBudget?: number;
};

// 네이버 지역 검색 API로 가게 후보를 찾는다(크롤링 없음). 네이버로 나가는 것은 가게 이름과 동네뿐이다.
export class NaverPlaceSearchAdapter extends PlaceSearchPort {
  private readonly logger = new Logger(NaverPlaceSearchAdapter.name);
  private readonly fetchFn: typeof fetch;
  private readonly clock: Clock;
  private readonly dailyBudget: number;
  // 한국 날짜별 호출 수. 서버 메모리라 서버를 여러 대로 늘리면 대수만큼 한도가 늘어난다(기존 요청 수 제한과 같은 한계).
  private counter = { day: -1, count: 0, warned: false };
  // 키가 빈 채로 부르는 요청마다 같은 줄이 쌓이지 않게 한 번만 남긴다.
  private missingKeysWarned = false;
  // 키 오류(401)는 모든 검색이 같은 이유로 실패하므로 한국 날짜마다 한 번만 남긴다.
  private authWarnedDay = -1;

  constructor(private readonly options: NaverPlaceSearchOptions) {
    super();
    this.fetchFn = options.fetchFn ?? fetch;
    this.clock = options.clock ?? new SystemClock();
    this.dailyBudget = options.dailyBudget ?? DEFAULT_DAILY_BUDGET;
  }

  async search(query: string, area?: string): Promise<PlaceCandidate[]> {
    const { clientId, clientSecret, api } = this.options;
    // 개발에서는 키가 비어도 서버가 시작하므로, 여기서 네이버를 부르기 전에 막는다.
    if (clientId === '' || clientSecret === '') {
      if (this.missingKeysWarned) throw new PlaceSearchError();
      this.missingKeysWarned = true;
      throw this.fail('missing_keys', query);
    }
    this.spendBudget();

    const endpoint = ENDPOINTS[api];
    const q = area ? `${area} ${query}` : query;
    const url = new URL(endpoint.url);
    url.searchParams.set('query', q);
    url.searchParams.set('display', String(MAX_RESULTS));
    url.searchParams.set('start', '1');
    url.searchParams.set('sort', 'random');

    let res: Response;
    try {
      res = await this.fetchFn(url.toString(), {
        method: 'GET',
        // 키는 헤더로만 보낸다. 주소에 넣으면 접근 로그에 남는다.
        headers: {
          [endpoint.idHeader]: clientId,
          [endpoint.secretHeader]: clientSecret,
        },
        // 재시도하지 않는다. 사용자가 다시 누른다.
        signal: AbortSignal.timeout(TIMEOUT_MS),
        redirect: 'error',
      });
    } catch (e) {
      const name = e instanceof Error ? e.name : '';
      const timedOut = name === 'TimeoutError' || name === 'AbortError';
      // 오류 객체의 메시지에는 주소(검색어)가 섞일 수 있어 분류만 남긴다.
      throw this.fail(timedOut ? 'timeout' : 'network', query);
    }

    if (!res.ok) {
      // 응답 본문에는 키나 검색어가 섞일 수 있어 읽지 않고 버린다.
      void res.body?.cancel().catch(() => undefined);
      if (res.status === 401) throw this.failAuth(query);
      throw this.fail(`status=${res.status}`, query);
    }

    const text = await this.readBody(res, query);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw this.fail('invalid_json', query);
    }
    const items =
      typeof body === 'object' && body !== null
        ? (body as { items?: unknown }).items
        : undefined;
    if (!Array.isArray(items)) throw this.fail('invalid_shape', query);

    // 5건 상한과 중복 제거는 여기서 책임진다(네이버가 같은 항목을 두 번 줄 수 있다).
    const candidates: PlaceCandidate[] = [];
    const seen = new Set<string>();
    // 외부 응답이라 객체가 아닌 항목(null, 숫자 등)이 섞일 수 있다. toCandidate가 그런 항목은 null로 돌려 이 항목만 버린다.
    for (const item of items as unknown[]) {
      const candidate = toCandidate(item as NaverLocalItem | null | undefined);
      if (candidate === null || seen.has(candidate.placeKey)) continue;
      seen.add(candidate.placeKey);
      candidates.push(candidate);
      if (candidates.length === MAX_RESULTS) break;
    }
    return candidates;
  }

  // 본문을 한도까지만 읽는다. 넘으면 오류다(헤더의 길이를 믿지 않고 실제로 읽은 바이트를 센다).
  private async readBody(res: Response, query: string): Promise<string> {
    const declared = Number(res.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      void res.body?.cancel().catch(() => undefined);
      throw this.fail('body_too_large', query);
    }
    if (!res.body) return '';
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_BODY_BYTES) {
          void reader.cancel().catch(() => undefined);
          throw this.fail('body_too_large', query);
        }
        chunks.push(value);
      }
    } catch (e) {
      if (e instanceof PlaceSearchError) throw e;
      // 읽는 도중 끊기거나 시간이 초과된 경우. 원인은 분류만 남긴다.
      const name = e instanceof Error ? e.name : '';
      throw this.fail(
        name === 'TimeoutError' || name === 'AbortError'
          ? 'timeout'
          : 'network',
        query,
      );
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  // 호출 전에 센다: 실패한 호출도 네이버 쪽 한도에는 들어가기 때문이다.
  private spendBudget(): void {
    const day = startOfKstDay(this.clock.now()).getTime();
    if (this.counter.day !== day) {
      this.counter = { day, count: 0, warned: false };
    }
    if (this.counter.count >= this.dailyBudget) {
      // 한도에 닿은 뒤의 모든 시도마다 남기면 로그가 넘치므로 그날 한 번만 남긴다.
      if (!this.counter.warned) {
        this.counter.warned = true;
        this.logger.warn('네이버 지역 검색 하루 한도에 닿았어요.');
      }
      throw new AppError(
        'RATE_LIMITED',
        '오늘은 네이버 검색을 더 할 수 없어요. 내일 다시 시도해 주세요.',
      );
    }
    this.counter.count += 1;
  }

  // 401은 키가 틀렸거나 키 종류(NAVER_SEARCH_API)가 발급처와 다를 때 난다. 매 검색마다 같은 줄이 쌓이지 않게 그날 한 번만 남긴다.
  private failAuth(query: string): PlaceSearchError {
    const day = startOfKstDay(this.clock.now()).getTime();
    if (this.authWarnedDay === day) return new PlaceSearchError();
    this.authWarnedDay = day;
    this.logger.warn(
      `네이버 지역 검색 실패: status=401 (검색어 ${query.length}자). 키가 틀렸거나 NAVER_SEARCH_API(openapi | apihub)가 키 발급처와 다른지 확인하세요. 오늘은 이 줄을 한 번만 남겨요.`,
    );
    return new PlaceSearchError();
  }

  // 원인은 분류(상태 코드 등)와 검색어 길이만 로그에 남긴다. 키·검색어·응답 본문은 남기지 않는다.
  private fail(reason: string, query: string): PlaceSearchError {
    this.logger.warn(
      `네이버 지역 검색 실패: ${reason} (검색어 ${query.length}자)`,
    );
    return new PlaceSearchError();
  }
}
