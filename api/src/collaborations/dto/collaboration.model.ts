import { ApiProperty } from '@nestjs/swagger';
import {
  CollaborationKind,
  CollaborationStage,
  DeliveryStatus,
} from '@prisma/client';
import { OfferTermsModel } from '../../stores/dto/offer-terms.model';
import { StoreSummaryModel } from '../../stores/dto/store-public.model';
import { NextAction } from '../collaboration-stage';
import { CancelRequestModel } from './cancel-request.model';

export const COLLABORATION_ROLES = ['COMMISSIONER', 'CREATOR'] as const;
export const COLLABORATION_STEP_KEYS = [
  'ACCEPTED',
  'PAID',
  'VISIT',
  'SUBMIT',
  'SETTLE',
] as const;
export const COLLABORATION_STEP_STATES = ['DONE', 'NOW', 'TODO'] as const;
export const COLLABORATION_VIEW_REPORT_STATUSES = [
  'NONE',
  'COUNTING',
  'UNCONFIRMED',
  'CONFIRMED',
  'DISPUTED',
] as const;
// 납품 확인을 한 쪽. 확인 행이 쓰는 SettlementConfirmer 가운데 납품 확인에 쓰는 셋이다(NOT_NEEDED는 조회수 정산에만 쓴다).
export const DELIVERY_CONFIRMERS = [
  'COMMISSIONER',
  'AUTO',
  'OPERATOR',
] as const;
export const PAYOUT_STATUSES = [
  'NONE',
  'NEEDS_ACCOUNT',
  'PENDING',
  'DONE',
  'FAILED',
] as const;

// 계약 진행. NONE: 크리에이터가 아직 동의하지 않음(또는 무효가 됨), AWAITING_BRAND: 크리에이터가 동의해 브랜드 결제 대기, CONCLUDED: 체결.
export const CONTRACT_PROGRESS = [
  'NONE',
  'AWAITING_BRAND',
  'CONCLUDED',
] as const;

export const COLLABORATION_NEXT_ACTIONS = [
  'RESPOND_TERMS',
  'SIGN_CONTRACT',
] as const;
export const BRAND_PROGRESS_NOTES = [
  'WAITING_OTHER_CONFIRM',
  'WAITING_CONTRACT',
] as const;

// 협업이 수락할 때 사본으로 가진 조건. 오퍼 조건에 합의한 납품일이 더해진다(날짜는 협업을 읽을 때만 나가고 오퍼·가게 응답의 조건에는 없다).
export class CollaborationTermsModel extends OfferTermsModel {
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      '합의한 납품일(한국 시간 YYYY-MM-DD, 그날 끝까지 링크를 제출한다). 날짜 없이 합의했거나 옛 협업이면 null이고 결제 뒤 14일이다.',
  })
  deliveryDueDate!: string | null;
}

// 링크를 낸 뒤 사장님의 납품 확인. 협업 한 건의 확인 행 하나다.
export class CollaborationDeliveryModel {
  @ApiProperty({
    enum: DeliveryStatus,
    enumName: 'DeliveryStatus',
    description:
      'PENDING: 사장님 확인을 기다림, CONFIRMED: 확인됨, DISPUTED: 사장님이 문제가 있다고 알려 운영팀이 확인 중.',
  })
  status!: DeliveryStatus;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description:
      '확인 기한(링크 제출 + 48시간). 이 시각까지 확인하지 않으면 자동으로 확인된다.',
  })
  confirmDueAt!: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: '확인된 시각. 확인 전이거나 이의 중이면 null.',
  })
  confirmedAt!: string | null;

  @ApiProperty({
    enum: DELIVERY_CONFIRMERS,
    enumName: 'DeliveryConfirmedBy',
    nullable: true,
    description:
      '확인한 쪽. COMMISSIONER: 사장님, AUTO: 기한이 지나 자동 확인, OPERATOR: 운영팀. 확인 전이면 null.',
  })
  confirmedBy!: (typeof DELIVERY_CONFIRMERS)[number] | null;
}

export class CollaborationCounterpartModel {
  @ApiProperty({
    description:
      '크리에이터에게는 가게 이름, 사장님에게는 크리에이터의 활동 이름.',
  })
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  photoUrl!: string | null;
}

export class CollaborationStepModel {
  @ApiProperty({
    enum: COLLABORATION_STEP_KEYS,
    enumName: 'CollaborationStepKey',
    description:
      '오퍼 수락, 가게 결제, 방문·촬영, 링크 제출, 조회수 집계 후 지급. 항상 이 다섯 개가 이 순서로 온다.',
  })
  key!: (typeof COLLABORATION_STEP_KEYS)[number];

  @ApiProperty({
    enum: COLLABORATION_STEP_STATES,
    enumName: 'CollaborationStepState',
    description:
      'DONE: 끝남, NOW: 지금 하는 단계, TODO: 아직. 끝난 협업에는 NOW가 없다.',
  })
  state!: (typeof COLLABORATION_STEP_STATES)[number];

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      '그 단계가 끝난 시각. 기록이 없는 단계(방문·촬영)와 끝나지 않은 단계는 null.',
  })
  at!: string | null;
}

export class CollaborationSettlementModel {
  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: '정산에 쓴 최종 조회수.',
  })
  finalViews!: number | null;

  @ApiProperty({
    type: 'integer',
    description: '크리에이터에게 가는 금액(원).',
  })
  payoutAmount!: number;

  @ApiProperty({
    type: 'integer',
    description: '사장님에게 돌아가는 금액(원).',
  })
  refundAmount!: number;
}

export class CollaborationCampaignModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ description: '캠페인 한 줄.' })
  headline!: string;

  @ApiProperty({ description: '캠페인을 낸 브랜드의 이름.' })
  brandName!: string;
}

export class BrandProgressModel {
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    maximum: 6,
    description: '끝난 단계의 수(0~6).',
  })
  doneCount!: number;

  @ApiProperty({
    type: 'integer',
    minimum: 1,
    maximum: 6,
    nullable: true,
    description: '지금 하는 단계(1~6). 모두 끝났으면 null.',
  })
  current!: 1 | 2 | 3 | 4 | 5 | 6 | null;

  @ApiProperty({
    enum: BRAND_PROGRESS_NOTES,
    enumName: 'BrandProgressNote',
    nullable: true,
    description:
      '현재 단계 줄의 보조 글. WAITING_OTHER_CONFIRM: 상대의 동의를 기다림, WAITING_CONTRACT: 계약을 진행해야 함.',
  })
  currentNote!: (typeof BRAND_PROGRESS_NOTES)[number] | null;
}

export class CampaignBudgetLeftModel {
  @ApiProperty({
    type: 'integer',
    description: '남은 캠페인 예산(원). 음수가 되지 않고 0에서 멈춘다.',
  })
  left!: number;

  @ApiProperty({
    type: 'integer',
    description: '확보액이 예산을 넘은 금액(원). 넘지 않았으면 0.',
  })
  over!: number;
}

// 협업이 보여 주는 가게: 목록 카드 모양에 방문 안내가 읽는 값을 더한다.
export class CollaborationStoreModel extends StoreSummaryModel {
  @ApiProperty({
    description:
      '예약이 필요한 가게다. A7의 "방문하고 촬영하기" 단계 아래에 예약 안내를 보여 준다(설계 7.2, R17).',
  })
  reservationRequired!: boolean;
}

// 협업 한 건. 크리에이터의 A7, 사장님의 협업 화면, 진행 중 목록, 지갑이 모두 이 모양을 읽는다.
export class CollaborationModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: CollaborationKind, enumName: 'CollaborationKind' })
  kind!: CollaborationKind;

  @ApiProperty({ enum: CollaborationStage, enumName: 'CollaborationStage' })
  stage!: CollaborationStage;

  @ApiProperty({
    enum: COLLABORATION_ROLES,
    enumName: 'CollaborationRole',
    description:
      '내 쪽. COMMISSIONER는 맡긴 쪽(사장님·브랜드), CREATOR는 크리에이터.',
  })
  role!: (typeof COLLABORATION_ROLES)[number];

  @ApiProperty({ type: CollaborationCounterpartModel })
  counterpart!: CollaborationCounterpartModel;

  @ApiProperty({
    type: CollaborationStoreModel,
    nullable: true,
    description:
      '가게 오퍼의 가게. 브랜드 계약이거나 가게를 읽을 수 없으면 null.',
  })
  store!: CollaborationStoreModel | null;

  @ApiProperty({
    type: CollaborationTermsModel,
    nullable: true,
    description:
      '수락할 때의 조건(사본). 가게 오퍼에만 있고 브랜드 계약은 null이다(브랜드 계약의 조건은 조건 판본이 담는다).',
  })
  terms!: CollaborationTermsModel | null;

  @ApiProperty({
    type: [CollaborationStepModel],
    description:
      '가게 오퍼의 다섯 단계. 브랜드 계약은 빈 배열이고 brandProgress가 대신한다.',
  })
  steps!: CollaborationStepModel[];

  @ApiProperty({
    type: CollaborationCampaignModel,
    nullable: true,
    description:
      '브랜드 계약이 나온 캠페인. 가게 오퍼이거나 캠페인을 읽을 수 없으면 null.',
  })
  campaign!: CollaborationCampaignModel | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      '브랜드 계약의 제목(최신 조건 판본의 제목). 가게 오퍼이거나 판본이 없으면 null.',
  })
  title!: string | null;

  @ApiProperty({
    type: BrandProgressModel,
    nullable: true,
    description:
      '브랜드 계약의 여섯 단계 진행. 멈춘 협업은 멈추기 전 단계로 읽는다. 가게 오퍼이거나 진행 표에 없는 단계(INQUIRY, DROPPED)면 null.',
  })
  brandProgress!: BrandProgressModel | null;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description:
      '이번 협업의 확보액(원) = 최신 조건 판본의 최대 현금 부담. 가게 오퍼이거나 판본이 없으면 null.',
  })
  securedAmount!: number | null;

  @ApiProperty({
    type: CampaignBudgetLeftModel,
    nullable: true,
    description:
      '남은 캠페인 예산. 그 캠페인의 브랜드에게만 채우고 크리에이터와 가게 오퍼에는 null.',
  })
  campaignBudgetLeft!: CampaignBudgetLeftModel | null;

  @ApiProperty({
    enum: COLLABORATION_NEXT_ACTIONS,
    enumName: 'CollaborationNextAction',
    nullable: true,
    description:
      '지금 내가 할 일. RESPOND_TERMS: 최신 조건 판본을 아직 확인하지 않음, SIGN_CONTRACT: 양쪽이 합의해 계약할 차례. 그 밖은 null.',
  })
  nextAction!: NextAction | null;

  @ApiProperty({
    type: 'integer',
    description:
      '결제할 때 에스크로에 맡긴 금액(원). 협업이 끝날 때까지 그대로이고, 결제 전이거나 식사권만 있으면 0.',
  })
  escrowAmount!: number;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: '링크 제출 기한(결제 뒤 14일).',
  })
  submitDueAt!: string | null;

  @ApiProperty({ type: String, nullable: true })
  submittedUrl!: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      '조회수 집계가 끝나는 시각(제출 뒤 7일). 브랜드 계약은 지급 조건(7·14일)이고, 성과 추가가 없으면 지급 시각이다.',
  })
  countingEndsAt!: string | null;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: '가장 최근에 읽은 조회수. 아직 읽은 값이 없으면 null.',
  })
  currentViews!: number | null;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description:
      '지금까지 받을 금액(원). 집계 중일 때 크리에이터에게만 숫자다.',
  })
  earnedSoFar!: number | null;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: '예상 환급액(원). 집계 중일 때 사장님에게만 숫자다.',
  })
  expectedRefund!: number | null;

  @ApiProperty({
    type: CollaborationSettlementModel,
    nullable: true,
    description:
      '정산이 확정된 뒤의 결과. 정산 전이거나(조회 자료 확인 전 포함) 식사권만 있으면 null. 브랜드 계약도 같다(성과 추가가 없으면 finalViews가 null).',
  })
  settlement!: CollaborationSettlementModel | null;

  @ApiProperty({
    enum: COLLABORATION_VIEW_REPORT_STATUSES,
    enumName: 'CollaborationViewReportStatus',
    description:
      '조회 자료 확인 단계. NONE: 조회수 수당이 없거나 링크 제출 전, COUNTING: 집계 중, UNCONFIRMED: 계산이 나와 확인을 기다림, CONFIRMED: 확인됨, DISPUTED: 이의 중.',
  })
  viewReportStatus!: (typeof COLLABORATION_VIEW_REPORT_STATUSES)[number];

  @ApiProperty({
    enum: PAYOUT_STATUSES,
    enumName: 'PayoutStatus',
    description:
      'NONE: 줄 돈이 없음(정산 전이거나 0원), NEEDS_ACCOUNT: 지급 계좌 등록이 필요함(크리에이터에게만), PENDING: 지급일을 기다림, DONE: 지급됨, FAILED: 송금 실패(운영팀이 확인).',
  })
  payoutStatus!: (typeof PAYOUT_STATUSES)[number];

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      '지급이 PENDING이고 계좌가 있을 때 송금할 지급일. 크리에이터에게만.',
  })
  payoutScheduledFor!: string | null;

  @ApiProperty({
    type: CancelRequestModel,
    nullable: true,
    description: '답을 기다리는 취소 요청.',
  })
  cancelRequest!: CancelRequestModel | null;

  @ApiProperty({
    description:
      '크리에이터가 지금 협업을 그만둘 수 있으면 true(링크를 제출하기 전).',
  })
  canCancel!: boolean;

  @ApiProperty({
    description: '사장님이 지금 취소 요청을 보낼 수 있으면 true.',
  })
  canRequestCancel!: boolean;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: '이 협업의 대화방. 방이 없으면 null.',
  })
  conversationId!: string | null;

  @ApiProperty({
    enum: CONTRACT_PROGRESS,
    enumName: 'ContractProgress',
    description:
      'NONE: 계약 동의 전, AWAITING_BRAND: 크리에이터가 동의해 브랜드 결제 대기, CONCLUDED: 체결.',
  })
  contractStatus!: (typeof CONTRACT_PROGRESS)[number];

  @ApiProperty({
    type: 'integer',
    description: '브랜드가 더 허용한 수정 횟수. 기본 0.',
  })
  extraRevisionsAllowed!: number;

  @ApiProperty({
    description:
      '기획 방향 검토 요청을 한 번이라도 했다(나만 보는 초안 저장은 아니다). 브랜드 계약만 true가 될 수 있다.',
  })
  guideShared!: boolean;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description:
      '가장 최근에 제출한 초안 판본 번호. 제출한 초안이 없거나 가게 오퍼면 null.',
  })
  latestDraftVersion!: number | null;

  @ApiProperty({
    type: CollaborationDeliveryModel,
    nullable: true,
    description:
      '납품 확인 상태. 링크를 제출한 가게 오퍼에만 있다. 브랜드 계약이거나, 이 기능 전에 제출했거나, 제출 전이면 null.',
  })
  delivery!: CollaborationDeliveryModel | null;

  @ApiProperty({
    description:
      '지금 내가 회고를 남기거나 고칠 수 있다(정산이 끝난 협업). 나만 보는 회고라 상대의 값은 어디에도 없다.',
  })
  canWriteRetrospective!: boolean;

  @ApiProperty({
    description: '내가 이 협업에 회고를 남겼다. 요청한 사람 기준이다.',
  })
  hasMyRetrospective!: boolean;
}
