import { ApiProperty } from '@nestjs/swagger';
import { KeepDropReason, KeepKind } from '@prisma/client';
import { KeepNextActionModel } from './next-step.model';

export const KEEP_COUNTERPART_KINDS = ['STORE', 'BRAND', 'CREATOR'] as const;

export class KeepCounterpartModel {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({
    enum: KEEP_COUNTERPART_KINDS,
    enumName: 'KeepCounterpartKind',
    description:
      '상대가 가게(사장님), 브랜드, 크리에이터 중 누구인가. 크리에이터의 줄이면 STORE 또는 BRAND, 맡긴 쪽의 줄이면 CREATOR.',
  })
  kind!: (typeof KEEP_COUNTERPART_KINDS)[number];

  @ApiProperty({
    description:
      '가게 이름, 브랜드 이름, 크리에이터의 활동 이름. 프로필이 지워졌으면 역할 이름.',
  })
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  photoUrl!: string | null;
}

// 보관함 줄 하나(끝난 협업). 만든 사람 본인만 읽는다: 상대에게 가는 어떤 응답에도 이 값이 없다.
export class KeepEntryModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  collaborationId!: string;

  @ApiProperty({
    enum: KeepKind,
    enumName: 'KeepKind',
    description: 'COMPLETED: 완료한 협업, DROPPED: 무산된 상대.',
  })
  kind!: KeepKind;

  @ApiProperty({
    enum: KeepDropReason,
    enumName: 'KeepDropReason',
    nullable: true,
    description:
      '무산 사유. 그만둔 본인의 줄에만 고른 사유가 있고 상대의 줄은 ENDED_BY_OTHER다. 완료한 협업이면 null.',
  })
  dropReason!: KeepDropReason | null;

  @ApiProperty({ description: '내가 이 협업에 회고를 남겼다.' })
  hasRetrospective!: boolean;

  @ApiProperty({
    type: Boolean,
    nullable: true,
    description:
      '회고에서 고른 답. "새 제안 만들기"면 true, "이번만 할래요"면 false, 회고가 없으면 null.',
  })
  wantAgain!: boolean | null;

  @ApiProperty({ type: KeepCounterpartModel })
  counterpart!: KeepCounterpartModel;

  @ApiProperty({
    description:
      '어떤 협업이었는지 한 줄(캠페인 한 줄, 가게 협업은 가게 이름). 상태 문구에는 쓰지 않는다.',
  })
  contextLabel!: string;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: '다음에 가능한 날(YYYY-MM-DD).',
  })
  availableFrom!: string | null;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: '희망 제작비(원). 1만 원 단위.',
  })
  hopeFee!: number | null;

  @ApiProperty({ type: String, format: 'date-time' })
  endedAt!: string;

  @ApiProperty({ description: '체결된 계약이 있어 "계약 보기"를 열 수 있다.' })
  hasContract!: boolean;

  @ApiProperty({ format: 'uuid', description: '그 협업의 대화방.' })
  conversationId!: string;

  @ApiProperty({
    description:
      '재협업 메시지를 만들 수 있다. 대화방이 닫혔으면(차단 등) false.',
  })
  canMakeGreeting!: boolean;

  @ApiProperty({
    type: KeepNextActionModel,
    nullable: true,
    description:
      '줄에서 바로 할 수 있는 다음 걸음. 상대가 보이지 않거나(차단 등) 열린 오퍼·지원·끝나지 않은 협업이 있거나 진행 중인 캠페인이 없으면 null.',
  })
  nextAction!: KeepNextActionModel | null;
}

export class ReconnectGreetingModel {
  @ApiProperty({ format: 'uuid' })
  conversationId!: string;

  @ApiProperty({
    description:
      '대화방 입력란에 넣을 인사 글(300자 이내). 서버는 이 글을 보내지 않는다. 무산 사유는 들어가지 않는다.',
  })
  text!: string;
}
