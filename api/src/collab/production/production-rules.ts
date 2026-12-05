// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 서비스·컨트롤러는 태그 before-advertiser-merge에 있다.
import {
  CollaborationStage,
  CommentPositionKind,
  ContentFormat,
  DraftPieceKind,
  RevisionScope,
} from '@prisma/client';
import { AppError } from '../../core/common/errors/app-error';
import { hasUnsafeControlChars } from '../../core/common/text-validation';

// 기획 가이드와 초안 검토의 순수 규칙. DB·Nest·시각을 모른다(난수는 인자로 받는다).
// 가이드 두 열, 허용 버전 수, 파일 번호, 편 구성 검사, 댓글 위치 검사가 여기 있다.

// 기획 가이드의 "브랜드가 정해요" 열 끝에 늘 붙는 두 줄.
export const GUIDE_FIXED_BRAND = [
  '광고 관계 표시',
  '확인 안 된 효능 표현 빼기',
];
// "크리에이터가 정해요" 열의 처음 두 줄.
export const GUIDE_FIXED_CREATOR = [
  '도입부와 이야기 흐름',
  '촬영 장소·구도·음악',
];

// 캠페인의 꼭 넣을 말 뒤에 고정 두 줄.
export function brandDecides(mustInclude: string[]): string[] {
  return [...mustInclude, ...GUIDE_FIXED_BRAND];
}

export interface CreatorPrinciplesInput {
  faceOk: boolean;
  scriptOk: boolean;
  honestReview: boolean;
}

// 크리에이터의 표현 원칙으로 캔버스의 순서대로 줄을 만든다. 원칙이 없으면 고정 두 줄만 둔다.
export function creatorDecides(p: CreatorPrinciplesInput | null): string[] {
  if (!p) return [...GUIDE_FIXED_CREATOR];
  return [
    ...GUIDE_FIXED_CREATOR,
    p.honestReview ? '평소 말투와 솔직한 후기' : '평소 말투로 소개',
    ...(p.scriptOk ? [] : ['대본 없이 내 말로 소개']),
    ...(p.faceOk ? [] : ['얼굴 없이 손 중심 촬영']),
  ];
}

// 수정 범위가 정하는 초안 버전 수(공통 모델 7장). 기획안 기준 수정은 방향 쪽 횟수라 초안은 v1까지다.
export function baseDraftVersions(scope: RevisionScope): 1 | 2 | 3 {
  switch (scope) {
    case 'DRAFT_1':
      return 2;
    case 'DRAFT_2':
      return 3;
    case 'NONE':
    case 'GUIDE_1':
      return 1;
  }
}

// 브랜드가 "수정 한 번 더 허용"할 때마다 하나씩 늘어난다.
export function maxDraftVersions(
  scope: RevisionScope,
  extraRevisionsAllowed: number,
): number {
  return baseDraftVersions(scope) + Math.max(0, extraRevisionsAllowed);
}

// "나만 보는 초안 저장"과 "브랜드에 검토 요청"이 같은 조건을 쓴다.
// 처음에는 CONTRACTED(검토 요청 전), 브랜드가 방향 수정을 요청한 뒤에는 GUIDED에서 한 번 더(검토 요청을 이미 한 번 보낸 상태).
export function guideEditAllowed(
  g: { shareCount: number; revisionRequestedAt: Date | null },
  stage: CollaborationStage,
): boolean {
  if (stage === 'CONTRACTED') return g.shareCount === 0;
  if (stage === 'GUIDED') {
    return g.revisionRequestedAt !== null && g.shareCount === 1;
  }
  return false;
}

// 파일 번호. 사람이 읽고 말하기 쉽게 I·O를 뺀 24글자 + 두 자리 숫자 = 2,400개.
export const FILE_CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const FILE_CODE_COUNT = FILE_CODE_LETTERS.length * 100;
// 무작위로 몇 번 뽑아 보고 안 되면 남은 칸을 세어 고른다. 거의 찬 협업에서도 반드시 끝나게 하려는 것이다.
const FILE_CODE_RANDOM_TRIES = 20;

function fileCodeAt(n: number): string {
  const letter = FILE_CODE_LETTERS[Math.floor(n / 100)];
  return `${letter}${String(n % 100).padStart(2, '0')}`;
}

// random은 0 이상 1 미만을 돌려주는 함수를 주입받는다(시험에서 고정한다).
// 계약을 어긴 1이 와도 글자가 undefined인 번호가 나가지 않게 마지막 칸으로 누른다.
function pick(random: () => number, size: number): number {
  return Math.min(Math.floor(random() * size), size - 1);
}

export function newFileCode(
  random: () => number,
  taken: ReadonlySet<string>,
): string {
  for (let i = 0; i < FILE_CODE_RANDOM_TRIES; i += 1) {
    const code = fileCodeAt(pick(random, FILE_CODE_COUNT));
    if (!taken.has(code)) return code;
  }
  const free: string[] = [];
  for (let n = 0; n < FILE_CODE_COUNT; n += 1) {
    const code = fileCodeAt(n);
    if (!taken.has(code)) free.push(code);
  }
  if (free.length === 0) {
    throw new AppError('CONFLICT', '파일 번호를 더 만들 수 없어요.');
  }
  return free[pick(random, free.length)];
}

export function pieceKindFor(format: ContentFormat): DraftPieceKind {
  switch (format) {
    case 'SHORTS':
    case 'REELS':
    case 'TIKTOK_VIDEO':
      return 'VIDEO';
    case 'CARD_NEWS':
      return 'IMAGES';
    // 스레드 글은 글과 사진이라 블로그와 같은 조각으로 다룬다.
    case 'BLOG':
    case 'THREADS_POST':
      return 'BLOG';
  }
}

// 고정 값(계획 Global Constraints).
export const MAX_VIDEO_SECONDS = 180;
export const MAX_VIDEO_BYTES = 314_572_800;
export const VIDEO_CONTENT_TYPES = ['video/mp4', 'video/quicktime'];
export const MAX_IMAGES_PER_PIECE = 10;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/heic'];
export const MAX_BLOG_BODY_CHARS = 5000;

// 앱이 초안을 올리기 전에 보내는 편 구성. 파일 자체는 이어 올리기로 따로 간다.
export type PieceManifest = {
  pieceIndex: number;
  bodyText?: string;
  durationSec?: number;
  files: { contentType: string; sizeBytes: number }[];
};

function invalid(message: string): AppError {
  return new AppError('VALIDATION_FAILED', message);
}

// 선언한 크기는 안전망으로 한 번 더 본다(DTO가 걸러도 이 함수만 쓰이는 길이 있을 수 있다).
function validSize(sizeBytes: number): boolean {
  return Number.isInteger(sizeBytes) && sizeBytes > 0;
}

const UNKNOWN_SIZE = '파일 크기를 알 수 없어요.';

function validateImages(files: PieceManifest['files']): void {
  if (files.length > MAX_IMAGES_PER_PIECE) {
    throw invalid(`사진은 ${MAX_IMAGES_PER_PIECE}장까지 올릴 수 있어요.`);
  }
  for (const f of files) {
    if (!IMAGE_CONTENT_TYPES.includes(f.contentType)) {
      throw invalid('JPG, PNG, HEIC 사진만 올릴 수 있어요.');
    }
    if (!validSize(f.sizeBytes)) throw invalid(UNKNOWN_SIZE);
    if (f.sizeBytes > MAX_IMAGE_BYTES) {
      throw invalid('5MB가 넘는 사진은 올릴 수 없어요.');
    }
  }
}

// 편 수가 계약과 같고 번호가 1부터 이어지는지, 편마다 형식별 한도 안인지 본다.
export function validateManifest(
  format: ContentFormat,
  pieces: number,
  manifest: PieceManifest[],
): void {
  if (manifest.length !== pieces) {
    throw invalid(`계약한 편 수(${pieces}편)와 달라요.`);
  }
  manifest.forEach((m, i) => {
    if (m.pieceIndex !== i + 1) {
      throw invalid('편 번호는 1번부터 차례로 이어져야 해요.');
    }
  });
  const kind = pieceKindFor(format);
  for (const m of manifest) {
    if (kind === 'VIDEO') {
      if (m.files.length !== 1) {
        throw invalid('영상은 한 편에 하나만 올릴 수 있어요.');
      }
      const [file] = m.files;
      if (!VIDEO_CONTENT_TYPES.includes(file.contentType)) {
        throw invalid('MP4나 MOV 영상만 올릴 수 있어요.');
      }
      if (!validSize(file.sizeBytes)) throw invalid(UNKNOWN_SIZE);
      if (file.sizeBytes > MAX_VIDEO_BYTES) {
        throw invalid('300MB가 넘는 영상은 올릴 수 없어요.');
      }
      if (
        m.durationSec === undefined ||
        !Number.isInteger(m.durationSec) ||
        m.durationSec < 1
      ) {
        throw invalid('영상 길이를 알 수 없어요.');
      }
      if (m.durationSec > MAX_VIDEO_SECONDS) {
        throw invalid('3분이 넘는 영상은 올릴 수 없어요.');
      }
    } else if (kind === 'IMAGES') {
      if (m.files.length < 1) {
        throw invalid('사진을 한 장 이상 올려 주세요.');
      }
      validateImages(m.files);
    } else {
      const body = m.bodyText ?? '';
      if (body.trim().length === 0) {
        throw invalid('본문을 입력해 주세요.');
      }
      // NUL 같은 제어 문자는 Postgres 저장에서 500이 되므로 400으로 먼저 막는다(줄바꿈·탭은 본문이라 허용).
      if (hasUnsafeControlChars(body)) {
        throw invalid('본문에 쓸 수 없는 글자가 들어 있어요.');
      }
      // 글자 수는 코드 포인트 기준이다(UTF-16 길이로 세면 이모지가 둘로 세어진다). 결합 문자는 여러 글자로 센다.
      if (Array.from(body).length > MAX_BLOG_BODY_CHARS) {
        throw invalid('본문은 5,000자까지 쓸 수 있어요.');
      }
      validateImages(m.files);
    }
  }
}

// 댓글이 가리키는 곳이 그 편 안에 있는지 본다.
// 영상은 초(0~길이), 카드뉴스는 장 번호(1~장 수), 블로그는 본문(위치 없음) 또는 사진 번호.
export function validateAnchor(
  piece: {
    kind: DraftPieceKind;
    durationSec: number | null;
    imageCount: number;
  },
  a: { positionKind: CommentPositionKind; position: number | null },
): void {
  const bad = invalid('댓글을 남길 수 없는 위치예요.');
  const { positionKind, position } = a;
  if (piece.kind === 'VIDEO') {
    if (positionKind !== 'SECOND') throw bad;
    if (
      position === null ||
      !Number.isInteger(position) ||
      position < 0 ||
      position > (piece.durationSec ?? 0)
    ) {
      throw bad;
    }
    return;
  }
  if (positionKind === 'BODY') {
    // 본문 댓글은 글에만, 그리고 위치 값 없이.
    if (piece.kind !== 'BLOG' || position !== null) throw bad;
    return;
  }
  if (positionKind !== 'IMAGE') throw bad;
  if (
    position === null ||
    !Number.isInteger(position) ||
    position < 1 ||
    position > piece.imageCount
  ) {
    throw bad;
  }
}

// 댓글 알림 문구의 {위치}. 영상은 m:ss 구간, 카드뉴스는 몇 번째 장, 블로그는 본문 또는 몇 번째 사진이다.
export function commentAnchorLabel(
  kind: DraftPieceKind,
  positionKind: CommentPositionKind,
  position: number | null,
): string {
  if (positionKind === 'SECOND') {
    const sec = position ?? 0;
    const minutes = Math.floor(sec / 60);
    return `${minutes}:${String(sec % 60).padStart(2, '0')} 구간`;
  }
  if (positionKind === 'BODY') return '본문';
  return kind === 'BLOG' ? `${position}번째 사진` : `${position}번째 장`;
}
