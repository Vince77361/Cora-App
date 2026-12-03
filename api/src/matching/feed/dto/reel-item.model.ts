import { ApiProperty } from '@nestjs/swagger';
import { FeaturedPostKind } from '@prisma/client';

export class ReelCreatorModel {
  @ApiProperty({ format: 'uuid' })
  creatorId!: string;

  @ApiProperty()
  displayName!: string;

  @ApiProperty({ type: String, nullable: true })
  photoUrl!: string | null;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: '연결된 인스타그램 계정의 팔로워 수. 연결이 없으면 null.',
  })
  followers!: number | null;
}

// 릴스 한 칸 = 대표 게시물 하나. 응답에는 파일 경로가 아니라 읽을 수 있는 주소만 담는다.
export class ReelItemModel {
  @ApiProperty({
    format: 'uuid',
    description:
      '대표 게시물 ID. 본 기록(POST /feed/reels/views)에 그대로 보낸다.',
  })
  postId!: string;

  @ApiProperty({
    enum: FeaturedPostKind,
    enumName: 'FeaturedPostKind',
    description:
      'VIDEO는 videoUrl이 있는 영상. 영상 파일이 없는 옛 인스타그램 영상은 PHOTO(첫 화면 그림 한 장)로 내려간다.',
  })
  kind!: FeaturedPostKind;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '영상 파일 주소(portfolio 버킷). PHOTO면 null.',
  })
  videoUrl!: string | null;

  @ApiProperty({ description: '사진이거나 영상의 첫 화면 그림 주소.' })
  posterUrl!: string;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: '영상 길이(초). PHOTO면 null.',
  })
  durationSec!: number | null;

  @ApiProperty({ type: String, nullable: true, maxLength: 40 })
  caption!: string | null;

  @ApiProperty({ type: ReelCreatorModel })
  creator!: ReelCreatorModel;
}

export class ReelsPageModel {
  @ApiProperty({ type: [ReelItemModel] })
  items!: ReelItemModel[];

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      '다음 10개를 읽는 커서. null이면 이 바퀴의 끝이라 앱이 커서 없이 다시 요청한다.',
  })
  nextCursor!: string | null;
}
