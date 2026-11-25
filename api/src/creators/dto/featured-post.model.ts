import { ApiProperty } from '@nestjs/swagger';
import { FeaturedPostKind, FeaturedPostSource } from '@prisma/client';

// 크리에이터의 대표 게시물 한 개. 응답에는 파일 경로가 아니라 읽을 수 있는 주소만 담는다.
export class FeaturedPostModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: 'integer', minimum: 1 })
  position!: number;

  @ApiProperty({ enum: FeaturedPostSource, enumName: 'FeaturedPostSource' })
  source!: FeaturedPostSource;

  @ApiProperty({ enum: FeaturedPostKind, enumName: 'FeaturedPostKind' })
  kind!: FeaturedPostKind;

  @ApiProperty({
    description: '카드에 보이는 그림. 썸네일이 있으면 썸네일, 없으면 사진.',
  })
  photoUrl!: string;

  @ApiProperty({ description: '사진이나 영상 파일의 주소.' })
  mediaUrl!: string;

  @ApiProperty({ type: String, nullable: true, maxLength: 40 })
  caption!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '인스타그램에서 가져왔으면 원본 게시물 ID.',
  })
  instagramMediaId!: string | null;

  @ApiProperty({
    required: false,
    type: String,
    nullable: true,
    description:
      '블로그에서 가져왔으면 원본 글 주소. 내 대표 게시물 목록에만 있고(다른 출처는 null), 남에게 가는 카드·프로필에는 이 칸이 없다.',
  })
  sourceUrl?: string | null;

  @ApiProperty({
    description:
      '대표 게시물 한도(3개)를 넘는 옛 게시물이면 true. 본인 목록에서만 true가 될 수 있고, 남에게는 보이지 않는다.',
  })
  hidden!: boolean;
}
