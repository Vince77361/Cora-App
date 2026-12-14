import { Clock } from '../../common/clock';
import {
  YoutubeStatsPort,
  YoutubeVideoNotFoundError,
  type YoutubeVideoStats,
} from './youtube-stats.port';

const DAY_MS = 24 * 60 * 60 * 1000;
const VIEWS_PER_DAY = 1000;

// 가짜 유튜브 통계. 시나리오 문법:
// - setVideo로 등록한 id는 등록한 값 그대로 돌려준다. removeVideo로 지운 id는 "영상 없음"이다(지운 뒤에는 다시 시나리오를 만들지 않는다).
// - 등록하지 않은 id는 처음 읽은 시각을 그 영상의 기준 시각으로 삼아 값을 만든다.
//   채널 = `UC_fake_<id 앞 4자>`, 조회수 = 1000 × (기준 시각 이후 지난 온전한 날 + 1), 좋아요·댓글 = null, 올린 시각 = 기준 시각.
// 읽기 함수는 영상 id만 받아 제출 시각을 모른다. 그래서 "제출 뒤 지난 날"을 첫 읽기 시각으로 갈음해,
// 시험 시계를 하루씩 밀면 조회수가 1000씩 늘고 하루 안에서는 같은 값이 나온다.
export class FakeYoutubeStatsAdapter extends YoutubeStatsPort {
  private readonly videos = new Map<string, YoutubeVideoStats>();
  private readonly removed = new Set<string>();
  private readonly origins = new Map<string, Date>();

  constructor(private readonly clock: Clock) {
    super();
  }

  setVideo(videoId: string, stats: YoutubeVideoStats): void {
    this.removed.delete(videoId);
    this.videos.set(videoId, stats);
  }

  removeVideo(videoId: string): void {
    this.videos.delete(videoId);
    this.removed.add(videoId);
  }

  readVideo(videoId: string): Promise<YoutubeVideoStats> {
    const registered = this.videos.get(videoId);
    if (registered) return Promise.resolve(registered);
    if (this.removed.has(videoId)) {
      return Promise.reject(new YoutubeVideoNotFoundError());
    }
    const now = this.clock.now();
    let origin = this.origins.get(videoId);
    if (!origin) {
      origin = now;
      this.origins.set(videoId, origin);
    }
    const days = Math.max(
      0,
      Math.floor((now.getTime() - origin.getTime()) / DAY_MS),
    );
    return Promise.resolve({
      channelId: `UC_fake_${videoId.slice(0, 4)}`,
      views: VIEWS_PER_DAY * (days + 1),
      likes: null,
      comments: null,
      publishedAt: origin,
    });
  }
}
