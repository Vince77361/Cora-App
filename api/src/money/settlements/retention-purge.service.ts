import { Injectable, Logger } from '@nestjs/common';
import { TrackingLinksService } from '../../collab/tracking-links';
import { RETENTION_DAYS } from '../../core/common/views-purged';
import { SettlementsRepository } from './settlements.repository';

const DAY_MS = 24 * 60 * 60 * 1000;
// 한 번에 비우는 협업 수. 한 쿼리의 IN 목록과 트랜잭션이 커지지 않게 한다.
const CHUNK = 200;

export interface RetentionPurgeResult {
  youtubeCleared: number;
  clicksDeleted: number;
}

// 정산이 확정된 지(또는 정산 없이 끝난 지) 30일 지난 협업의 수치를 정리한다(설계 "30일 규칙").
// - 쇼츠: 스냅샷의 조회수·지표와 정산의 최종 조회수를 null로 만든다. 지급액·환급액·장부는 우리 데이터라 남긴다.
// - 블로그: 클릭 행(기기 지문)을 지운다. 누적 클릭 수는 스냅샷과 정산에 남는다.
// 정산 없이 환급·취소로 끝난 협업도 끝난 지 30일이 지나면 같은 정리를 받는다(대상 고르기는 retentionTargets 참고).
// 확정 전(UNCONFIRMED·DISPUTED)은 건드리지 않는다. 이미 비운 협업은 대상에서 빠지므로 매일 돌려도 안전하다.
@Injectable()
export class RetentionPurgeService {
  private readonly logger = new Logger(RetentionPurgeService.name);

  constructor(
    private readonly repository: SettlementsRepository,
    private readonly trackingLinks: TrackingLinksService,
  ) {}

  async run(now: Date): Promise<RetentionPurgeResult> {
    const cutoff = new Date(now.getTime() - RETENTION_DAYS * DAY_MS);
    const targets = await this.repository.retentionTargets(cutoff);

    // 두 정리는 서로 기다리지 않는다: 한쪽이 실패해도 다른 쪽의 기간 약속은 지킨다. 실패는 끝에 던져 큐가 다시 돌리게 한다.
    const failures: unknown[] = [];
    let youtubeCleared = 0;
    let clicksDeleted = 0;
    try {
      for (let i = 0; i < targets.youtube.length; i += CHUNK) {
        youtubeCleared += await this.repository.clearYoutubeStats(
          targets.youtube.slice(i, i + CHUNK),
        );
      }
    } catch (error) {
      failures.push(error);
    }
    try {
      for (let i = 0; i < targets.blog.length; i += CHUNK) {
        clicksDeleted += await this.trackingLinks.purgeClicksBefore(
          targets.blog.slice(i, i + CHUNK),
        );
      }
    } catch (error) {
      failures.push(error);
    }

    if (youtubeCleared > 0 || clicksDeleted > 0) {
      this.logger.log(
        `보관 기간이 지난 수치를 정리했어요. 쇼츠 협업 ${youtubeCleared}건, 클릭 기록 ${clicksDeleted}건`,
      );
    }
    if (failures.length > 0) {
      // 던지는 것은 첫 오류 하나라 둘째 오류가 묻히지 않게 남겨 둔다(원인이 서로 다를 수 있다).
      for (const extra of failures.slice(1)) {
        this.logger.error(
          `다른 정리도 실패했어요: ${extra instanceof Error ? extra.message : 'unknown'}`,
        );
      }
      throw failures[0];
    }
    return { youtubeCleared, clicksDeleted };
  }
}
