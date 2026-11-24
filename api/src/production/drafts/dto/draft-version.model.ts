import { ApiProperty } from '@nestjs/swagger';
import { DraftPieceKind } from '@prisma/client';
import { DraftCommentModel } from './draft-comment.model';

export class DraftVideoModel {
  @ApiProperty({
    type: String,
    nullable: true,
    description: '1시간짜리 읽기 주소. 파일이 정리됐으면 null.',
  })
  url!: string | null;

  @ApiProperty({ type: 'integer', description: '영상 길이(초).' })
  durationSec!: number;
}

export class DraftPieceModel {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 3 })
  pieceIndex!: number;

  @ApiProperty({
    description:
      '파일 번호(예: A12, 화면에는 #A12). 제출을 마칠 때 붙고 한 협업 안에서 겹치지 않으며 파일이 정리된 뒤에도 남는다.',
  })
  fileCode!: string;

  @ApiProperty({ enum: DraftPieceKind, enumName: 'DraftPieceKind' })
  kind!: DraftPieceKind;

  @ApiProperty({
    type: DraftVideoModel,
    nullable: true,
    description: '영상 편이면 영상, 아니면 null.',
  })
  video!: DraftVideoModel | null;

  @ApiProperty({
    type: 'array',
    items: { type: 'string', nullable: true },
    description:
      '카드뉴스·블로그의 사진 읽기 주소(장 번호 순서). 정리된 파일은 null이고 칸은 남는다.',
  })
  images!: (string | null)[];

  @ApiProperty({ type: String, nullable: true, description: '블로그 본문.' })
  bodyText!: string | null;
}

export class DraftApprovalModel {
  @ApiProperty()
  creatorAdConfirmed!: boolean;

  @ApiProperty()
  brandAdConfirmed!: boolean;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  approvedAt!: string | null;

  @ApiProperty({
    type: [String],
    description: '게시 승인한 판본의 파일 번호(편 순서). 승인 전이면 빈 배열.',
  })
  approvedFileCodes!: string[];
}

// 초안 판본 한 개. 파일 주소는 당사자의 요청에만 만들고 1시간 뒤 쓸 수 없다.
export class DraftVersionModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    format: 'uuid',
    description:
      '이 판본이 속한 협업. 알림으로 판본을 바로 열었을 때 앱이 협업 현황(단계, 허용 횟수)을 읽는 데 쓴다.',
  })
  collaborationId!: string;

  @ApiProperty({ type: 'integer' })
  version!: number;

  @ApiProperty({ type: String, format: 'date-time' })
  submittedAt!: string;

  @ApiProperty({
    description:
      '협업이 끝난 뒤 정리 작업이 파일을 지웠다. 파일 번호와 댓글은 남는다.',
  })
  filesPurged!: boolean;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: '읽기 주소가 만료되는 시각. 주소를 만들지 않았으면 null.',
  })
  urlsExpireAt!: string | null;

  @ApiProperty({ type: [DraftPieceModel] })
  pieces!: DraftPieceModel[];

  @ApiProperty({ type: [DraftCommentModel] })
  comments!: DraftCommentModel[];

  @ApiProperty({ type: DraftApprovalModel })
  approval!: DraftApprovalModel;

  @ApiProperty({ description: '협업의 가장 최근 제출 판본이다.' })
  isLatest!: boolean;

  @ApiProperty({ description: '지금 댓글을 남길 수 있다.' })
  canComment!: boolean;

  @ApiProperty({ description: '지금 내 광고 표시 확인을 바꿀 수 있다.' })
  canConfirmAd!: boolean;

  @ApiProperty({
    description: '브랜드가 지금 이 판본의 게시를 승인할 수 있다.',
  })
  canApprove!: boolean;
}
