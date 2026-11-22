import { ApiProperty } from '@nestjs/swagger';
import { ContentFormat } from '@prisma/client';

export class DraftUploadingModel {
  @ApiProperty({ format: 'uuid' })
  draftId!: string;

  @ApiProperty({ type: 'integer' })
  version!: number;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;
}

export class DraftVersionSummaryModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: 'integer' })
  version!: number;

  @ApiProperty({ type: String, format: 'date-time' })
  submittedAt!: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: '게시 승인 시각. 승인 전이면 null.',
  })
  approvedAt!: string | null;

  @ApiProperty({
    type: [String],
    description: '편 순서대로 파일 번호(예: A12).',
  })
  fileCodes!: string[];
}

// 초안 올리기와 판본 목록. 올라가는 중인 판본(uploading)은 크리에이터에게만 보인다.
export class DraftOverviewModel {
  @ApiProperty({ enum: ContentFormat, enumName: 'ContentFormat' })
  format!: ContentFormat;

  @ApiProperty({ type: 'integer', description: '계약한 편 수.' })
  pieces!: number;

  @ApiProperty({
    type: 'integer',
    description: '올릴 수 있는 판본 수(수정 범위 + 브랜드가 더 허용한 횟수).',
  })
  maxVersions!: number;

  @ApiProperty({ type: 'integer', description: '제출을 마친 판본 수.' })
  usedVersions!: number;

  @ApiProperty({ description: '허용한 판본 수를 다 썼다.' })
  exhausted!: boolean;

  @ApiProperty({
    description:
      '크리에이터가 지금 새 판본을 올릴 수 있다(기획 방향 검토 요청 뒤, 승인 전, 방향 수정 요청이 걸려 있지 않고, 허용 수가 남았을 때).',
  })
  canUpload!: boolean;

  @ApiProperty({
    description: '브랜드가 지금 "수정 한 번 더 허용"을 할 수 있다.',
  })
  canAllowExtra!: boolean;

  @ApiProperty({
    type: DraftUploadingModel,
    nullable: true,
    description: '올리는 중인 판본. 크리에이터에게만 있고 브랜드에게는 null.',
  })
  uploading!: DraftUploadingModel | null;

  @ApiProperty({
    type: [DraftVersionSummaryModel],
    description: '제출을 마친 판본. 최신이 먼저.',
  })
  versions!: DraftVersionSummaryModel[];
}
