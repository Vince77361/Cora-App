import { ApiProperty } from '@nestjs/swagger';

export const KEEP_NEXT_ACTION_KINDS = [
  'SEND_OFFER',
  'LIKE_CREATOR',
  'APPLY_STORE',
  'LIKE_CAMPAIGN',
] as const;

export const NEW_PROPOSAL_SCREENS = ['F1', 'F6', 'KEEP'] as const;
export const NEW_PROPOSAL_RECIPIENT_KINDS = [
  'CREATOR',
  'BRAND',
  'STORE',
] as const;

// 보관함 줄에서 바로 할 수 있는 다음 걸음. targetId는 걸음마다 크리에이터·가게·캠페인의 id다.
export class KeepNextActionModel {
  @ApiProperty({
    enum: KEEP_NEXT_ACTION_KINDS,
    enumName: 'KeepNextActionKind',
    description:
      'SEND_OFFER: 사장님이 오퍼 보내기, LIKE_CREATOR: 브랜드가 관심 보내기, APPLY_STORE: 크리에이터가 가게에 지원하기, LIKE_CAMPAIGN: 크리에이터가 브랜드의 진행 중인 캠페인에 관심 보내기.',
  })
  kind!: (typeof KEEP_NEXT_ACTION_KINDS)[number];

  @ApiProperty({
    format: 'uuid',
    description:
      'SEND_OFFER·LIKE_CREATOR는 크리에이터, APPLY_STORE는 가게, LIKE_CAMPAIGN은 캠페인의 id.',
  })
  targetId!: string;
}

// 회고의 "새 제안 만들기"가 여는 곳. 회고에서 고른 값(가능한 날, 희망 제작비, 항목)은 여기에 들어가지 않는다.
export class NewProposalTargetModel {
  @ApiProperty({
    enum: NEW_PROPOSAL_SCREENS,
    enumName: 'NewProposalScreen',
    description:
      'F1: 제안 만들기, F6: 가게에 내 방식으로 제안, KEEP: 보관함에서 관심 보내기(크리에이터가 브랜드에게).',
  })
  screen!: (typeof NEW_PROPOSAL_SCREENS)[number];

  @ApiProperty({
    enum: NEW_PROPOSAL_RECIPIENT_KINDS,
    enumName: 'NewProposalRecipientKind',
  })
  recipientKind!: (typeof NEW_PROPOSAL_RECIPIENT_KINDS)[number];

  @ApiProperty({
    format: 'uuid',
    description:
      '받는 사람의 id: 크리에이터와 브랜드는 사용자, 가게는 가게의 id.',
  })
  recipientId!: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: '브랜드 쪽 제안에 채울 캠페인. 없으면 null.',
  })
  campaignId!: string | null;
}
