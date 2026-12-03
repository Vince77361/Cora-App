import { ApiProperty } from '@nestjs/swagger';
import { FeaturedPostKind, FeaturedPostSource } from '@prisma/client';

// 가져와서 서버에 복사해 둔 게시물. 아직 대표 게시물이 아니라서 id와 순서가 없다.
// 이 모양 그대로 PUT /creators/me/featured-posts의 새 게시물 항목으로 보내면 저장된다.
// 인스타그램·블로그 가져오기가 함께 쓰므로 저장 규칙(featured-post-rules)이 있는 creators 모듈에 둔다.
export class FeaturedPostDraftModel {
  @ApiProperty({ enum: FeaturedPostSource, enumName: 'FeaturedPostSource' })
  source!: FeaturedPostSource;

  @ApiProperty({ enum: FeaturedPostKind, enumName: 'FeaturedPostKind' })
  kind!: FeaturedPostKind;

  @ApiProperty({
    description:
      '서버에 복사한 사진의 경로. 영상 게시물은 영상의 첫 화면 그림 경로다(영상 파일은 videoPath).',
  })
  mediaPath!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '영상의 첫 화면 그림 경로. 사진은 null.',
  })
  thumbnailPath!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      '서버에 복사한 영상 파일의 경로(portfolio 버킷). 영상 게시물만 값이 있고 사진은 null.',
  })
  videoPath!: string | null;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: '영상 길이(초). 인스타그램이 길이를 알려 주지 않으면 null.',
  })
  durationSec!: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    maxLength: 40,
    description: '인스타그램 글의 첫 줄이나 블로그 글 제목(40자까지).',
  })
  caption!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '원본 인스타그램 게시물 ID. 블로그에서 가져왔으면 null.',
  })
  instagramMediaId!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      '블로그에서 가져왔으면 원본 글 주소(저장할 때 그대로 보낸다). 인스타그램은 null.',
  })
  sourceUrl!: string | null;

  @ApiProperty({ description: '카드에 보이는 그림의 주소(미리보기).' })
  photoUrl!: string;
}
