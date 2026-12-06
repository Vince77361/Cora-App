import type { ContentDraftKind, ContentFormat } from '@prisma/client';

export type DraftScene = { label: string; text: string; usesPhoto: boolean };

export type DraftContent = {
  bodyLabel: string;
  body: string;
  scenes: DraftScene[];
};

// AI가 응답하지 못한 경우(연동 장애, 시간 초과, 부적합 응답). 부르는 쪽은 이 오류만 "지금은 만들 수 없어요"로 바꾸고
// 사용자가 직접 쓰는 길을 열어 둔다. 다른 오류와 섞이지 않게 별도 클래스로 둔다.
export class ContentDraftUnavailableError extends Error {
  constructor(message = 'AI 글 만들기를 지금 쓸 수 없어요.') {
    super(message);
    this.name = 'ContentDraftUnavailableError';
  }
}

// AI 초안 생성 포트. AI 제작 폐기(2026-12-03)로 어댑터 키가 없고, IntegrationsModule이 어디서나 견본 구현(FakeContentDraftAdapter)을 연결한다.
// version은 "다시 만들기" 횟수다. 같은 입력이라도 version이 다르면 다른 초안을 돌려줘야 한다.
export abstract class ContentDraftPort {
  abstract generate(
    input: {
      storeName: string;
      signatureMenu: string | null;
      bestShootingTime: string | null;
      intro: string | null;
    },
    kind: ContentDraftKind,
    version: number,
  ): Promise<DraftContent>;

  // 기획 가이드의 장면 제안. 정확히 3개이고 각 20자 이내다. 장애면 ContentDraftUnavailableError.
  abstract generateGuideScenes(input: {
    title: string;
    format: ContentFormat;
    brandName: string;
    mustInclude: string[];
  }): Promise<string[]>;

  // 끝난 협업의 상대에게 보낼 재협업 인사 글. 300자 이내다.
  // 무산 사유는 입력으로 받지 않는다: 사유가 글에 섞여 상대에게 새지 않게 포트 모양에서 막는다.
  abstract generateGreeting(input: {
    myName: string;
    counterpartName: string;
    outcome: 'COMPLETED' | 'DROPPED';
    contextLabel: string;
  }): Promise<string>;
}
