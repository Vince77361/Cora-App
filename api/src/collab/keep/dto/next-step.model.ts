import { ApiProperty } from '@nestjs/swagger';

export const KEEP_NEXT_ACTION_KINDS = ['SEND_OFFER', 'APPLY_STORE'] as const;

export const NEW_PROPOSAL_SCREENS = ['F1', 'F6'] as const;
export const NEW_PROPOSAL_RECIPIENT_KINDS = ['CREATOR', 'STORE'] as const;

// 보관함 줄에서 바로 할 수 있는 다음 걸음. targetId는 걸음마다 크리에이터·가게의 id다.
export class KeepNextActionModel {
  @ApiProperty({
    enum: KEEP_NEXT_ACTION_KINDS,
    enumName: 'KeepNextActionKind',
    description:
      'SEND_OFFER: 사장님이 오퍼 보내기, APPLY_STORE: 크리에이터가 가게에 지원하기.',
  })
  kind!: (typeof KEEP_NEXT_ACTION_KINDS)[number];

  @ApiProperty({
    format: 'uuid',
    description: 'SEND_OFFER는 크리에이터, APPLY_STORE는 가게의 id.',
  })
  targetId!: string;
}

// 회고의 "새 제안 만들기"가 여는 곳. 회고에서 고른 값(가능한 날, 희망 제작비, 항목)은 여기에 들어가지 않는다.
export class NewProposalTargetModel {
  @ApiProperty({
    enum: NEW_PROPOSAL_SCREENS,
    enumName: 'NewProposalScreen',
    description: 'F1: 제안 만들기, F6: 가게에 내 방식으로 제안.',
  })
  screen!: (typeof NEW_PROPOSAL_SCREENS)[number];

  @ApiProperty({
    enum: NEW_PROPOSAL_RECIPIENT_KINDS,
    enumName: 'NewProposalRecipientKind',
  })
  recipientKind!: (typeof NEW_PROPOSAL_RECIPIENT_KINDS)[number];

  @ApiProperty({
    format: 'uuid',
    description: '받는 사람의 id: 크리에이터는 사용자, 가게는 가게의 id.',
  })
  recipientId!: string;
}
