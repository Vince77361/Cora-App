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

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      '영상 게시물의 영상 파일 주소(portfolio 버킷). 사진 게시물과, 영상 파일을 보관하기 전에 저장한 인스타그램 영상은 null.',
  })
  videoUrl!: string | null;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: '영상 길이(초, 1~60). 영상 게시물만 값이 있다.',
  })
  durationSec!: number | null;

  @ApiProperty({ type: String, nullable: true, maxLength: 40 })
  caption!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '인스타그램에서 가져왔으면 원본 게시물 ID.',
  })
  instagramMediaId!: string | null;

  @ApiProperty({
    description:
      '대표 게시물 한도(3개)를 넘는 옛 게시물이면 true. 본인 목록에서만 true가 될 수 있고, 남에게는 보이지 않는다.',
  })
  hidden!: boolean;

  @ApiProperty({
    description:
      '신고가 쌓여 숨겨진 게시물이면 true(hidden_at이 있음). 본인 목록에서만 true가 될 수 있고, 남에게는 보이지 않는다. 앱은 흐리게 "확인 중인 콘텐츠예요."로 보여 준다.',
  })
  underReview!: boolean;
}

// 내 대표 게시물 목록(GET·PUT /creators/me/featured-posts)에만 쓰는 모양. 글 주소는 본인과 운영에만 보이고
// 남에게 가는 카드·프로필(FeaturedPostModel)에는 칸 자체가 없다(설계 Ruling 24).
export class MyFeaturedPostModel extends FeaturedPostModel {
  @ApiProperty({
    type: String,
    nullable: true,
    description: '블로그에서 가져왔으면 원본 글 주소. 다른 출처는 null.',
  })
  sourceUrl!: string | null;
}
