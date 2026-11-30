import { ApiProperty } from '@nestjs/swagger';
import {
  CollaborationKind,
  CollaborationStage,
  ContentFormat,
  ConversationStatus,
  MessageKind,
} from '@prisma/client';
import {
  COLLABORATION_ROLES,
  CONTRACT_PROGRESS,
} from '../../collaborations/dto/collaboration.model';
import { OfferTermsModel } from '../../../accounts/stores/dto/offer-terms.model';

export const CONVERSATION_SECTIONS = ['REQUEST', 'NORMAL'] as const;

export class ConversationCounterpartModel {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({
    description:
      '크리에이터에게는 가게 이름, 맡긴 쪽에게는 크리에이터의 활동 이름.',
  })
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  photoUrl!: string | null;
}

export class ConversationLastMessageModel {
  @ApiProperty({ enum: MessageKind, enumName: 'MessageKind' })
  kind!: MessageKind;

  @ApiProperty({
    description:
      '한 줄 미리 보기. 글은 60자에서 자르고 …을 붙인다. 안내 줄은 읽는 사람에 맞춘 문구.',
  })
  preview!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  at!: string;
}

export class ConversationSummaryModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: CollaborationKind, enumName: 'CollaborationKind' })
  kind!: CollaborationKind;

  @ApiProperty({ enum: ConversationStatus, enumName: 'ConversationStatus' })
  status!: ConversationStatus;

  @ApiProperty({
    enum: CONVERSATION_SECTIONS,
    enumName: 'ConversationSection',
    description:
      'REQUEST: 내가 답해야 하는 메시지 요청(목록 맨 위에 모인다). 그 밖은 NORMAL.',
  })
  section!: (typeof CONVERSATION_SECTIONS)[number];

  @ApiProperty({ type: ConversationCounterpartModel })
  counterpart!: ConversationCounterpartModel;

  @ApiProperty({ description: '가게 이름.' })
  contextLabel!: string;

  @ApiProperty({ type: ConversationLastMessageModel, nullable: true })
  lastMessage!: ConversationLastMessageModel | null;

  @ApiProperty({
    type: 'integer',
    description: '내 읽은 번호 뒤에 상대나 안내로 온 메시지의 수.',
  })
  unreadCount!: number;

  @ApiProperty({ description: '이 방의 알림을 꺼 두었으면 true.' })
  muted!: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      '이름 옆 꼬리. 협업 없이 오퍼만 가진 방(제안 단계)은 "제안 중", 그 밖은 null.',
  })
  stageLabel!: string | null;
}

// 제안 단계 오퍼 방의 머리. 앱이 "판본 {n} · {형식} {편 수}편 · 최대 {금액}원"과 차례 한 줄로 그린다.
export class ConversationOfferHeadModel {
  @ApiProperty({ type: 'integer', description: '최신 판본의 번호.' })
  version!: number;

  @ApiProperty({ enum: ContentFormat, enumName: 'ContentFormat' })
  format!: ContentFormat;

  @ApiProperty({ type: 'integer', description: '편 수.' })
  pieces!: number;

  @ApiProperty({
    type: 'integer',
    description: '최대 현금 부담(원): 고정 현금 + 조회수 수당 상한.',
  })
  maxCashBurden!: number;

  @ApiProperty({
    description:
      '내가 응답할 차례면 true(제안함의 MY_TURN과 같은 계산). 기한이 지났거나 끝난 제안은 false.',
  })
  myTurn!: boolean;
}

export class ConversationDetailModel extends ConversationSummaryModel {
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: '방의 협업. 협업 없이 오퍼만 가진 방(제안 단계)은 null.',
  })
  collaborationId!: string | null;

  @ApiProperty({
    enum: CollaborationStage,
    enumName: 'CollaborationStage',
    // 공유 열거형에 설명을 달면 다른 모델의 설명과 오가므로 적지 않는다. 협업이 없는 방(제안 단계 오퍼 방)은 null.
    nullable: true,
  })
  stage!: CollaborationStage | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: '방의 가게 오퍼. 오퍼 없이 생긴 방은 null.',
  })
  offerId!: string | null;

  @ApiProperty({
    type: ConversationOfferHeadModel,
    nullable: true,
    description:
      '협업 없이 오퍼만 가진 방(제안 단계)의 머리. 협업이 붙은 방은 null.',
  })
  offerHead!: ConversationOfferHeadModel | null;

  @ApiProperty({
    enum: COLLABORATION_ROLES,
    enumName: 'CollaborationRole',
    // CollaborationModel.role과 같은 글: 열거형의 설명이 어느 쪽을 먼저 읽느냐에 따라 오가지 않게 한다.
    description:
      '내 쪽. COMMISSIONER는 맡긴 쪽(사장님·브랜드), CREATOR는 크리에이터.',
  })
  myRole!: (typeof COLLABORATION_ROLES)[number];

  @ApiProperty({ description: '내가 먼저 보낸 메시지 요청이면 true.' })
  requestedByMe!: boolean;

  @ApiProperty({ description: '내가 이 상대를 차단했으면 true.' })
  blockedByMe!: boolean;

  @ApiProperty({ type: 'integer' })
  lastSeq!: number;

  @ApiProperty({ type: 'integer' })
  lastReadSeq!: number;

  @ApiProperty({
    type: OfferTermsModel,
    nullable: true,
    description:
      '가게 오퍼의 수락된 판본의 조건(사본). 협업 없는 오퍼 방은 null.',
  })
  storeTerms!: OfferTermsModel | null;

  @ApiProperty({
    enum: CONTRACT_PROGRESS,
    enumName: 'ContractProgress',
    description:
      'NONE: 계약 동의 전, AWAITING_BRAND: 크리에이터가 동의해 브랜드 결제 대기, CONCLUDED: 체결.',
  })
  contractStatus!: (typeof CONTRACT_PROGRESS)[number];

  @ApiProperty({
    description: '지금 글을 보낼 수 있으면 true(방이 열려 있다).',
  })
  canSend!: boolean;

  @ApiProperty({
    description: '크리에이터가 콘텐츠 카드를 보낼 수 있으면 true(카드가 있다).',
  })
  canSendContentCard!: boolean;
}
