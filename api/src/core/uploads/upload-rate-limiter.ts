import { Injectable, Logger } from '@nestjs/common';
import { Clock } from '../common/clock';
import { WindowCounterStore } from '../redis/window-counter-store';

export const UPLOAD_URL_LIMIT = 30;
export const UPLOAD_URL_WINDOW_MS = 60 * 60 * 1000;

// Redis가 안 될 때의 경고 로그는 이 간격에 한 번만 남긴다. 장애 중에는 요청마다 같은 줄이 나가 로그만 불어난다.
export const FAIL_OPEN_WARN_INTERVAL_MS = 60 * 1000;

// 같은 Redis를 쓰는 다른 키와 섞이지 않게 앞에 이름을 붙인다.
export const uploadUrlKey = (userId: string): string =>
  `cora:upload-url:${userId}`;

// 사용자별로 최근 1시간 동안 발급한 업로드 주소 수를 센다(최대 30개).
// 서버가 여러 대여도, 재시작해도 한도가 하나로 지켜지도록 Redis에서 센다(확인과 기록은 한 스크립트로 원자적).
//
// Redis에 닿지 못하면 통과시킨다(fail-open). 이 한도는 저장소 비용·남용을 막는 장치이고 보안 경계가 아니다:
// 경로는 서버가 만들고(남의 경로·임의 경로 불가), 크기·형식·역할 검증은 이 한도 앞에서 끝나며,
// 요청 수 제한(IP·사용자 분당)은 그대로 걸린다. Redis가 잠깐 흔들린다고 모든 사진·영상 올리기를 막는 쪽이 더 큰 피해다.
// 통과시킨 경우는 경고 로그를 남겨 알아챌 수 있게 하되, 1분에 한 번만 남긴다.
@Injectable()
export class UploadRateLimiter {
  private readonly logger = new Logger(UploadRateLimiter.name);
  // 경고를 마지막으로 남긴 시각(ms). 확인 실패와 되돌리기 실패가 하나의 간격을 나눠 쓴다.
  private lastWarnAtMs: number | undefined;

  constructor(
    private readonly store: WindowCounterStore,
    private readonly clock: Clock,
  ) {}

  // 한도 안이면 1건을 센 뒤 true. 확인과 기록을 한 번에 해야 동시에 들어온 요청이 한도를 넘지 못한다.
  async tryAcquire(userId: string): Promise<boolean> {
    try {
      return await this.store.tryAcquire(
        uploadUrlKey(userId),
        this.clock.now().getTime(),
        UPLOAD_URL_LIMIT,
        UPLOAD_URL_WINDOW_MS,
      );
    } catch (error) {
      this.warnThrottled(
        `업로드 발급 한도를 확인하지 못해 통과시켰어요: ${errorName(error)}`,
      );
      return true;
    }
  }

  // 주소 발급이 실패했으면 센 1건을 되돌린다. 한도는 "발급에 성공한 수"만 센다.
  // 되돌리지 못해도 원래 오류를 가리지 않도록 던지지 않는다(1건 더 센 채로 두는 쪽이 안전하다).
  async release(userId: string): Promise<void> {
    try {
      await this.store.release(uploadUrlKey(userId));
    } catch (error) {
      this.warnThrottled(
        `업로드 발급 한도를 되돌리지 못했어요: ${errorName(error)}`,
      );
    }
  }

  private warnThrottled(message: string): void {
    const nowMs = this.clock.now().getTime();
    if (
      this.lastWarnAtMs !== undefined &&
      nowMs - this.lastWarnAtMs < FAIL_OPEN_WARN_INTERVAL_MS
    ) {
      return;
    }
    this.lastWarnAtMs = nowMs;
    this.logger.warn(message);
  }
}

// 로그에는 오류 이름만 남긴다(메시지에 연결 주소가 들어갈 수 있다).
function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'UnknownError';
}
