import { ApiProperty } from '@nestjs/swagger';

// 대표 게시물 영상 파일 하나를 이어 올릴 수 있는 주소와 토큰. 토큰은 2시간 유효하고 로그에 남기지 않는다.
export class FeaturedVideoUploadModel {
  @ApiProperty({
    description:
      '공개 버킷 portfolio 안의 경로(featured-videos/<내 ID>/<uuid>.mp4). 서버가 정한 값이다. 올린 뒤 대표 게시물 저장 요청의 videoPath에 담는다.',
  })
  path!: string;

  @ApiProperty({
    description:
      '이 파일의 이어 올리기(TUS) 생성 주소(서버가 완성한 값). 여기에 POST하고 토큰을 x-signature 헤더로 보낸다.',
  })
  endpoint!: string;

  @ApiProperty({ description: '업로드 서명 토큰. 2시간 유효.' })
  token!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  expiresAt!: string;
}
