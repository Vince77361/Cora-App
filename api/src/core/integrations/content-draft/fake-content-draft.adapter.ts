import type { ContentDraftKind } from '@prisma/client';
import {
  ContentDraftPort,
  ContentDraftUnavailableError,
  DraftContent,
} from './content-draft.port';

// 캔버스 A4(NStoreAI)의 문안 그대로다. 줄바꿈과 공백까지 캔버스와 같게 둔다.
const SAMPLES: Record<ContentDraftKind, DraftContent> = {
  CARD_NEWS: {
    bodyLabel: '본문',
    body: '성수동 골목 안, 12시간 끓인 국물 한 그릇.\n오후 3시 이후엔 줄 없이 들어올 수 있어요.\n#성수라멘 #돈코츠',
    scenes: [
      { label: '1', text: '12시간 끓인\n국물 한 그릇', usesPhoto: true },
      {
        label: '2',
        text: '대표 메뉴\n돈코츠 라멘\n11,000원',
        usesPhoto: false,
      },
      { label: '3', text: '줄 없는 시간\n오후 3시 – 5시', usesPhoto: false },
    ],
  },
  REELS_SCRIPT: {
    bodyLabel: '촬영 순서',
    body: '0–3초  김이 오르는 그릇 클로즈업\n3–8초  면을 들어 올리는 손\n8–15초  가게 간판과 위치 자막',
    scenes: [
      { label: '장면 1', text: '김이 오르는\n첫 숟가락', usesPhoto: true },
      { label: '장면 2', text: '면을 들어\n올리는 손', usesPhoto: false },
      { label: '장면 3', text: '골목 간판과\n위치 자막', usesPhoto: false },
    ],
  },
  BLOG: {
    bodyLabel: '도입부',
    body: '성수역에서 걸어서 5분, 골목 끝에 바 좌석 18석짜리 라멘집이 있어요. 국물은 매일 아침 12시간을 끓여요.',
    scenes: [
      { label: '제목', text: '성수 골목\n라멘집 한 곳', usesPhoto: true },
      { label: '소제목 1', text: '12시간\n끓인 국물', usesPhoto: false },
      { label: '소제목 2', text: '줄 없이\n먹는 시간', usesPhoto: false },
    ],
  },
};

// 견본 구현. AI 제작 폐기(2026-12-03)로 실제 구현이 없어 운영·스테이징·개발 어디서나 이것을 쓴다. 입력과 무관하게 견본 문안을 돌려준다.
// version이 홀수면 장면 2와 3의 순서를 바꿔, "다시 만들기"가 다른 결과를 주는 것처럼 보이게 한다.
export class FakeContentDraftAdapter extends ContentDraftPort {
  generate(
    _input: Parameters<ContentDraftPort['generate']>[0],
    kind: ContentDraftKind,
    version: number,
  ): Promise<DraftContent> {
    const sample = SAMPLES[kind];
    const [first, second, third] = sample.scenes.map((scene) => ({ ...scene }));
    const scenes =
      version % 2 === 0 ? [first, second, third] : [first, third, second];
    return Promise.resolve({
      bodyLabel: sample.bodyLabel,
      body: sample.body,
      scenes,
    });
  }

  // 캔버스 13의 제안 장면 그대로. 호출마다 새 배열을 준다(받은 쪽이 고쳐도 견본이 변하지 않게).
  // 제목에 fail이 있으면 AI 장애를 흉내 낸다(시험과 수동 확인용).
  generateGuideScenes(
    input: Parameters<ContentDraftPort['generateGuideScenes']>[0],
  ): Promise<string[]> {
    if (input.title.includes('fail')) {
      return Promise.reject(new ContentDraftUnavailableError());
    }
    return Promise.resolve(['세안', '옷 고르기', '주얼리 착용']);
  }

  // 무산이어도 사유를 담지 않는 고정 문안. contextLabel에 fail이 있으면 장애를 흉내 낸다.
  generateGreeting(
    input: Parameters<ContentDraftPort['generateGreeting']>[0],
  ): Promise<string> {
    if (input.contextLabel.includes('fail')) {
      return Promise.reject(new ContentDraftUnavailableError());
    }
    return Promise.resolve(
      input.outcome === 'COMPLETED'
        ? `${input.counterpartName}님, 지난번 「${input.contextLabel}」 협업 즐거웠어요. 새로 준비하는 콘텐츠가 있어 다시 이야기 나누고 싶어요.`
        : `${input.counterpartName}님, 지난번에는 함께하지 못했지만 이번에 다시 이야기 나눠 보고 싶어요.`,
    );
  }
}
