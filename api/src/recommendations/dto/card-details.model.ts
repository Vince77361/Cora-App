import { ApiProperty } from '@nestjs/swagger';
import { NotRequired, ProductTrialDays } from '@prisma/client';
import { FeaturedPostModel } from '../../creators/dto/featured-post.model';
import {
  CampaignCardModel,
  CreatorCardModel,
} from './recommendation-cards.model';

export const SAVED_DECISIONS = ['LIKE', 'HOLD'] as const;
export type SavedDecision = (typeof SAVED_DECISIONS)[number];

const MY_DECISION = {
  enum: SAVED_DECISIONS,
  enumName: 'SavedDecision',
  nullable: true,
  description:
    '내가 저장한 결정(하트 또는 저장). 결정하지 않았으면 null. 넘긴 카드는 상세가 404라서 PASS는 나오지 않는다.',
} as const;

// 브랜드가 카드를 눌러 읽는 크리에이터 상세: 카드 + 내 결정.
export class CreatorCardDetailModel extends CreatorCardModel {
  @ApiProperty(MY_DECISION)
  myDecision!: SavedDecision | null;
}

// D1 캠페인 상세: 카드 + 일정, 제품 사용 기간, 꼭 담을 것, 요구하지 않는 것, 겹치는 규칙의 수, 내 결정.
// 캠페인의 예산은 담지 않는다.
export class CampaignDetailModel extends CampaignCardModel {
  @ApiProperty({ type: String, format: 'date', description: '시작 가능한 날.' })
  startFrom!: string;

  @ApiProperty({ enum: ProductTrialDays, enumName: 'ProductTrialDays' })
  trialDays!: ProductTrialDays;

  @ApiProperty({ type: [String], description: '꼭 담을 것.' })
  mustInclude!: string[];

  @ApiProperty({
    enum: NotRequired,
    enumName: 'NotRequired',
    isArray: true,
    description: '요구하지 않는 것.',
  })
  notRequired!: NotRequired[];

  @ApiProperty({
    type: 'integer',
    description: '"내 협업 원칙과 N개가 겹쳐요"의 N(reasons의 개수).',
  })
  overlapCount!: number;

  @ApiProperty(MY_DECISION)
  myDecision!: SavedDecision | null;
}

// 사장님이 크리에이터를 눌러 읽는 공개 프로필. 크리에이터가 공개한 것만 담는다.
// 완료 협업 수·조회수·정산·좋아요 수 같은 성과 집계는 일부러 두지 않는다(설계 Ruling 8): 당사자만 보는 값이다.
export class CreatorPublicProfileModel {
  @ApiProperty({ format: 'uuid' })
  creatorId!: string;

  @ApiProperty()
  displayName!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '프로필 사진. 없으면 null.',
  })
  photoUrl!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '인스타그램 아이디(카드와 같은 값).',
  })
  instagramHandle!: string | null;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description:
      '연결한 인스타그램 계정의 팔로워 수(카드와 같은 값). 없으면 null.',
  })
  followers!: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '콘텐츠 분야(크리에이터가 쓴 글).',
  })
  contentFocus!: string | null;

  @ApiProperty({ description: '지역 상관없음. true면 시·도·구·군은 null.' })
  nationwide!: boolean;

  @ApiProperty({ type: String, nullable: true })
  regionSido!: string | null;

  @ApiProperty({ type: String, nullable: true })
  regionSigungu!: string | null;

  @ApiProperty({
    type: [String],
    description: '협업 원칙의 꼬리표(카드와 같다). 협업 원칙이 없으면 빈 목록.',
  })
  tags!: string[];

  @ApiProperty({ type: String, nullable: true, maxLength: 100 })
  bio!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      '네이버 블로그 바로가기. 서버가 블로그 아이디로 만든 https://m.blog.naver.com/{아이디}, 없으면 null.',
  })
  blogUrl!: string | null;

  @ApiProperty({
    type: [FeaturedPostModel],
    description: '대표 게시물(0~3개, 차례대로).',
  })
  posts!: FeaturedPostModel[];
}
