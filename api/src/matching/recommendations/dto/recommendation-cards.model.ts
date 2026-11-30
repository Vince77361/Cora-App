import { ApiProperty } from '@nestjs/swagger';
import { FeeBand } from '@prisma/client';
import { FeaturedPostModel } from '../../../accounts/creators/dto/featured-post.model';
import { StoreSummaryModel } from '../../../accounts/stores/dto/store-public.model';
import type { MatchReason } from '../match-score';

export const MATCH_REASONS = [
  'FIELD',
  'FACE',
  'SCRIPT',
  'FEE',
  'TRIAL',
] as const;

// 크리에이터 목록 카드의 옛 캠페인 칸이 쓰는 이유 목록.
const REASONS_PROPERTY = {
  enum: MATCH_REASONS,
  enumName: 'MatchReason',
  isArray: true,
  description: '크리에이터의 협업 원칙과 겹치는 규칙. 많을수록 잘 맞는다.',
} as const;

// 사장님이 넘겨 보는 크리에이터 카드(전체 둘러보기). 협업 원칙이 없어도 만들어지고,
// 희망 제작비와 잘 맞는 이유는 담지 않는다. 카드에는 대표 게시물이 1개 이상 있는 크리에이터만 나온다.
export class StoreCreatorCardModel {
  @ApiProperty({ format: 'uuid' })
  creatorId!: string;

  @ApiProperty()
  displayName!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '콘텐츠 분야(크리에이터가 쓴 글). 없으면 null.',
  })
  contentFocus!: string | null;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: '연결한 인스타그램 계정의 팔로워 수. 연결이 없으면 null.',
  })
  followers!: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    maxLength: 40,
    description: '1번 대표 게시물의 한 줄.',
  })
  headline!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '1번 대표 게시물의 그림.',
  })
  photoUrl!: string | null;

  @ApiProperty({
    type: [FeaturedPostModel],
    description: '대표 게시물(1~4개, 차례대로).',
  })
  posts!: FeaturedPostModel[];

  @ApiProperty({
    type: [String],
    description: '협업 원칙의 꼬리표. 협업 원칙이 없으면 빈 목록.',
  })
  tags!: string[];
}

// 크리에이터가 넘겨 보는 가게 카드.
export class StoreCardModel {
  @ApiProperty({ enum: ['STORE'] })
  kind!: 'STORE';

  @ApiProperty({ type: StoreSummaryModel })
  store!: StoreSummaryModel;

  @ApiProperty({ maxLength: 40, description: '가게 소개의 첫 문장.' })
  headline!: string;

  @ApiProperty({ type: [String] })
  tags!: string[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: '내 활동 지역과 시·도가 다르면 가게의 시·도, 같으면 null.',
  })
  otherSido!: string | null;

  @ApiProperty({
    description:
      '보상 세 요소를 " + "로 이은 짧은 글. 예: 식사권 + 조회수 수당',
  })
  rewardLine!: string;
}

// 크리에이터의 오늘 목록 카드의 문서 모양. 응답은 늘 kind가 STORE이고 StoreCardModel과 같은 값이다.
// 캠페인 칸(kind CAMPAIGN, "CAMPAIGN만" 칸)은 생성 클라이언트를 흔들지 않으려 모양에 남겨 두고 채우지 않는다.
// oneOf로 적으면 Dart 생성기가 두 모양을 필수 칸으로 합쳐 읽다가 깨지므로, 칸을 모두 선택으로 합친 하나의 모양으로 적는다.
export class CampaignListCardModel {
  @ApiProperty({
    enum: ['CAMPAIGN', 'STORE'],
    enumName: 'CampaignListCardKind',
  })
  kind!: 'CAMPAIGN' | 'STORE';

  @ApiProperty({
    description: '캠페인이면 캠페인 한 줄, 가게면 소개의 첫 문장.',
  })
  headline!: string;

  @ApiProperty({ type: [String] })
  tags!: string[];

  @ApiProperty({ format: 'uuid', required: false, description: 'CAMPAIGN만.' })
  campaignId?: string;

  @ApiProperty({ required: false, description: 'CAMPAIGN만.' })
  brandName?: string;

  @ApiProperty({
    type: String,
    nullable: true,
    required: false,
    description: 'CAMPAIGN만.',
  })
  brandTagline?: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    required: false,
    description: 'CAMPAIGN만.',
  })
  photoUrl?: string | null;

  @ApiProperty({ type: 'integer', required: false, description: 'CAMPAIGN만.' })
  fee?: number;

  @ApiProperty({ required: false, description: 'CAMPAIGN만.' })
  productProvided?: boolean;

  @ApiProperty({
    ...REASONS_PROPERTY,
    required: false,
    description: 'CAMPAIGN만. 크리에이터의 협업 원칙과 겹치는 규칙.',
  })
  reasons?: MatchReason[];

  @ApiProperty({
    type: StoreSummaryModel,
    required: false,
    description: 'STORE만.',
  })
  store?: StoreSummaryModel;

  @ApiProperty({
    type: String,
    nullable: true,
    required: false,
    description: 'STORE만. 내 활동 지역과 시·도가 다르면 가게의 시·도.',
  })
  otherSido?: string | null;

  @ApiProperty({
    required: false,
    description: 'STORE만. 보상 세 요소를 " + "로 이은 짧은 글.',
  })
  rewardLine?: string;
}

// 역할이 없는 사용자에게 보여 주는 읽기 전용 크리에이터 카드. 인스타그램 아이디와 잘 맞는 이유는 없다.
export class PreviewCardModel {
  @ApiProperty({ format: 'uuid' })
  creatorId!: string;

  @ApiProperty()
  displayName!: string;

  @ApiProperty({ type: String, nullable: true, maxLength: 40 })
  headline!: string | null;

  @ApiProperty({ type: String, nullable: true })
  photoUrl!: string | null;

  @ApiProperty({ enum: FeeBand, enumName: 'FeeBand' })
  feeBand!: FeeBand;

  @ApiProperty({ type: [String] })
  tags!: string[];
}
