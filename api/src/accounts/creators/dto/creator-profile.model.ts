import { ApiProperty } from '@nestjs/swagger';
import { FeeBand } from '@prisma/client';

// 다른 모듈의 목록(지원자, 오퍼)에 붙는 요약. 인스타그램 아이디는 담지 않고, 연결 여부와 팔로워 수만 담는다.
export class CreatorSummaryModel {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty()
  displayName!: string;

  @ApiProperty({ type: String, nullable: true })
  contentFocus!: string | null;

  @ApiProperty({ type: String, nullable: true })
  photoUrl!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '전국(nationwide)이면 null.',
  })
  regionSido!: string | null;

  @ApiProperty({ type: String, nullable: true })
  regionSigungu!: string | null;

  @ApiProperty({ description: '지역 상관없음. true면 시·도·구·군은 null.' })
  nationwide!: boolean;

  @ApiProperty({ description: '인스타그램 계정을 연결했으면 true.' })
  instagramConnected!: boolean;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: '연결한 계정의 팔로워 수. 연결이 없거나 읽지 못했으면 null.',
  })
  followers!: number | null;
}

export class CreatorProfileModel extends CreatorSummaryModel {
  @ApiProperty({ type: String, nullable: true })
  instagramHandle!: string | null;

  @ApiProperty({ type: String, nullable: true, maxLength: 100 })
  bio!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '네이버 블로그 아이디.',
  })
  naverBlogId!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    maxLength: 40,
    description: '대표 게시물 1번의 한 줄. 대표 게시물이 없으면 null.',
  })
  cardHeadline!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '대표 게시물 1번의 그림. 대표 게시물이 없으면 null.',
  })
  cardPhotoUrl!: string | null;

  @ApiProperty({
    type: [String],
    description: '내가 단 자유 꼬리표(최대 3개). 앞의 #은 없다.',
  })
  customTags!: string[];

  @ApiProperty({
    type: [String],
    description: '협업 원칙에서 저절로 생기는 꼬리표. 원칙이 없으면 빈 목록.',
  })
  principleTags!: string[];

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: '작업을 다시 받을 수 있는 날(YYYY-MM-DD). 없으면 null.',
  })
  availableFrom!: string | null;

  // 협업 원칙의 희망 보상대. 원칙이 없으면 null. 설명을 ApiProperty에 쓰면 공유 enum(FeeBand) 문서에 번져서 주석으로 둔다.
  @ApiProperty({ enum: FeeBand, enumName: 'FeeBand', nullable: true })
  feeBand!: FeeBand | null;
}
