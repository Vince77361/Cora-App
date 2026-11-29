// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 서비스·컨트롤러는 태그 before-advertiser-merge에 있다.
import { ApiProperty } from '@nestjs/swagger';

export const GUIDE_ROLES = ['COMMISSIONER', 'CREATOR'] as const;

// 기획 가이드 한 장. 크리에이터에게 scenes는 나만 보는 작업본이고, 브랜드에게는 검토 요청으로 보낸 사본이다.
// 브랜드에게 draftSavedAt은 늘 null, hasUnsharedChanges는 늘 false다(작업본이 있는지도 알리지 않는다).
export class ProductionGuideModel {
  @ApiProperty({ format: 'uuid' })
  collaborationId!: string;

  @ApiProperty({
    type: 'integer',
    description:
      '합의 버전. 계약에 묶인 조건 판본 번호라 계약 뒤에는 바뀌지 않는다.',
  })
  termsVersion!: number;

  @ApiProperty({ description: '그 판본의 콘텐츠 제목.' })
  title!: string;

  @ApiProperty({
    enum: GUIDE_ROLES,
    enumName: 'CollaborationRole',
    description: '내 쪽. COMMISSIONER는 맡긴 쪽(브랜드), CREATOR는 크리에이터.',
  })
  myRole!: (typeof GUIDE_ROLES)[number];

  @ApiProperty({ type: [String], description: '"브랜드가 정해요" 열.' })
  brandDecides!: string[];

  @ApiProperty({ type: [String], description: '"내가 정해요" 열.' })
  creatorDecides!: string[];

  @ApiProperty({
    type: [String],
    description:
      '장면 흐름 제안. 크리에이터에게는 작업본, 브랜드에게는 검토 요청으로 보낸 사본(요청 전이면 빈 배열).',
  })
  scenes!: string[];

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      '나만 보는 초안을 마지막으로 저장한 시각. 브랜드에게는 늘 null.',
  })
  draftSavedAt!: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: '브랜드에 검토 요청한 시각. 요청 전이면 null.',
  })
  sharedAt!: string | null;

  @ApiProperty({
    description:
      '작업본이 브랜드에게 보낸 사본과 다르다(보낸 적이 없으면 장면이 있는 한 true). 브랜드에게는 늘 false.',
  })
  hasUnsharedChanges!: boolean;

  @ApiProperty({ description: '브랜드가 방향 수정을 요청한 적이 있다.' })
  revisionRequested!: boolean;

  @ApiProperty({
    description: '지금 나만 보는 초안 저장과 검토 요청을 할 수 있다.',
  })
  canEdit!: boolean;

  @ApiProperty({ description: '브랜드가 지금 방향 수정을 요청할 수 있다.' })
  canRequestRevision!: boolean;
}
