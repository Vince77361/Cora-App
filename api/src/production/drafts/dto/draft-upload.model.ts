import { ApiProperty } from '@nestjs/swagger';

// 파일 하나를 이어 올릴 수 있는 주소와 토큰. 토큰은 2시간 유효하고 로그에 남기지 않는다.
export class DraftUploadTargetModel {
  @ApiProperty({ format: 'uuid' })
  fileId!: string;

  @ApiProperty({
    description: '비공개 버킷 drafts 안의 경로. 서버가 정한 값이다.',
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

export class DraftUploadModel {
  @ApiProperty({ format: 'uuid' })
  draftId!: string;

  @ApiProperty({ type: 'integer', description: '초안 판본 번호.' })
  version!: number;

  @ApiProperty({
    type: [DraftUploadTargetModel],
    description:
      '아직 올릴 파일마다 하나. 편 순서, 편 안의 순서대로다. 새 판본에서는 모든 파일이고, 토큰을 다시 받을 때는 이미 다 올라간 파일을 뺀다.',
  })
  uploads!: DraftUploadTargetModel[];

  @ApiProperty({
    type: [String],
    format: 'uuid',
    description:
      '토큰을 다시 받을 때 저장소가 선언한 크기·형식 그대로 가진 파일의 id. 이 파일은 다시 올리지 않고 제출(complete)만 하면 된다. 새 판본에서는 늘 빈 목록이다.',
  })
  uploadedFileIds!: string[];
}
