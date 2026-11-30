import { ApiProperty } from '@nestjs/swagger';
import { FeaturedPostKind, IndustryCategory } from '@prisma/client';

export class ExpectedViewsModel {
  @ApiProperty({ type: 'integer' })
  min!: number;

  @ApiProperty({ type: 'integer' })
  max!: number;

  @ApiProperty({
    description:
      '팔로워 수로 어림한 값이면 true. 정산된 조회수의 평균으로 낸 값이면 false.',
  })
  estimated!: boolean;
}

// 빠른 입찰 카드 한 장(B4).
export class BidCandidateModel {
  @ApiProperty({ format: 'uuid' })
  creatorId!: string;

  @ApiProperty()
  displayName!: string;

  @ApiProperty({ description: '대표 게시물 1번의 그림 주소.' })
  coverUrl!: string;

  @ApiProperty({ enum: FeaturedPostKind, enumName: 'FeaturedPostKind' })
  coverKind!: FeaturedPostKind;

  @ApiProperty({
    enum: IndustryCategory,
    enumName: 'IndustryCategory',
    nullable: true,
    description:
      '협업 원칙의 받고 싶은 분야 첫째. 없으면 null이고 앱은 contentFocus로 대신한다.',
  })
  field!: IndustryCategory | null;

  @ApiProperty({ type: String, nullable: true })
  contentFocus!: string | null;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: '연결한 인스타그램 계정의 팔로워 수. 모르면 null.',
  })
  followers!: number | null;

  @ApiProperty({ type: ExpectedViewsModel, nullable: true })
  expectedViews!: ExpectedViewsModel | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      '크리에이터가 전국이 아니고 시·도가 광고주와 다르면 그 시·도. 아니면 null.',
  })
  otherSido!: string | null;
}
