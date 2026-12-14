// 유튜브 쇼츠 한 편의 공개 통계. 조회수 수당 계산과 "내 채널 영상인지" 확인에 쓴다.
export interface YoutubeVideoStats {
  // 영상을 올린 채널의 id. 크리에이터가 연결한 채널과 같은지 가른다.
  channelId: string;
  views: number;
  // 올린 사람이 숨기면 API가 값을 주지 않는다. 0과 구별하려고 null이다.
  likes: number | null;
  comments: number | null;
  publishedAt: Date;
}

// 영상이 없거나 비공개·삭제됨. 다시 읽어도 같은 결과라 재시도 대상이 아니다.
export class YoutubeVideoNotFoundError extends Error {
  constructor() {
    super('유튜브 영상을 찾을 수 없어요.');
    this.name = 'YoutubeVideoNotFoundError';
  }
}

// 하루 할당량을 다 썼거나 YouTube 쪽이 일시적으로 아프다. 나중에 다시 시도하면 된다.
// 메시지에 요청 주소(API 키가 쿼리에 든다)와 응답 본문을 싣지 않는다.
export class YoutubeQuotaError extends Error {
  constructor() {
    super('유튜브 통계 읽기가 지금은 안 돼요. 나중에 다시 시도해요.');
    this.name = 'YoutubeQuotaError';
  }
}

export abstract class YoutubeStatsPort {
  abstract readVideo(videoId: string): Promise<YoutubeVideoStats>;
}
