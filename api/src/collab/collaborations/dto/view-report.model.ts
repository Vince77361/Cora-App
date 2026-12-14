import { ApiProperty } from '@nestjs/swagger';
import { CollaborationKind } from '@prisma/client';
import { COUNT_UNITS } from '../../../core/common/count-unit';

export const VIEW_REPORT_STATUSES = [
  'COUNTING',
  'UNCONFIRMED',
  'CONFIRMED',
  'DISPUTED',
] as const;
export const VIEW_REPORT_SOURCES = [
  'CONNECTED_ACCOUNT',
  'CAPTURE_PENDING',
  'CAPTURE_CONFIRMED',
] as const;

// 보상 계산 상자(F4)의 줄. 지급 = 고정 현금 + 수당(조회수 또는 클릭), 환불 = 상한 - 수당이다.
export class ViewReportCalcModel {
  @ApiProperty({
    type: 'integer',
    description: '수당(원). 조회수 또는 클릭으로 센 값에서 나온다.',
  })
  viewPay!: number;

  @ApiProperty({
    type: 'integer',
    description:
      '단가(원). countUnit이 VIEW면 1,000회당, CLICK이면 1클릭당이다.',
  })
  ratePerThousand!: number;

  @ApiProperty({
    type: 'integer',
    description: '수당(조회수 또는 클릭) 상한(원).',
  })
  cap!: number;

  @ApiProperty({ description: '수당이 상한에 걸렸으면 true.' })
  capApplied!: boolean;

  @ApiProperty({ type: 'integer', description: '고정 현금(원). 없으면 0.' })
  fixedCash!: number;

  @ApiProperty({
    type: 'integer',
    description: '맡긴 쪽에게 돌아가는 금액(원).',
  })
  refund!: number;

  @ApiProperty({
    type: 'integer',
    description: '크리에이터에게 가는 금액(원).',
  })
  payout!: number;
}

export class ViewReportEvidenceModel {
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      '캡처 이미지를 읽는 주소(당사자에게만 주는, 기한이 있는 주소). 주소를 만들지 못했으면 null이다(화면은 그림 없이 조회수만 보여 준다).',
  })
  imageUrl!: string | null;

  @ApiProperty({ type: 'integer', description: '크리에이터가 적은 조회수.' })
  statedViews!: number;
}

// 조회 자료 확인(F4). 조회수 수당이 있는 협업의 집계 결과와 계산이다.
export class ViewReportModel {
  @ApiProperty({
    enum: CollaborationKind,
    enumName: 'CollaborationKind',
    description:
      '협업의 종류. 지금은 가게 오퍼(STORE_OFFER)만 있다. 화면 문구를 고를 때 쓴다.',
  })
  kind!: CollaborationKind;

  @ApiProperty({
    enum: COUNT_UNITS,
    enumName: 'CountUnit',
    description:
      '수당을 세는 단위. VIEW: 조회수, CLICK: 블로그 추적 링크 클릭. views와 calc의 횟수·단가가 이 단위다.',
  })
  countUnit!: (typeof COUNT_UNITS)[number];

  @ApiProperty({
    enum: VIEW_REPORT_STATUSES,
    enumName: 'ViewReportStatus',
    description:
      'COUNTING: 집계 중(계산 없음), UNCONFIRMED: 계산이 나왔고 확인을 기다림, CONFIRMED: 확인되어 정산됨, DISPUTED: 이의가 걸려 돈이 그대로 보관됨.',
  })
  status!: (typeof VIEW_REPORT_STATUSES)[number];

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description:
      '조회수. 집계 중에는 그날까지 읽은 값(없으면 null), 계산이 나온 뒤에는 정산에 쓰는 값.',
  })
  views!: number | null;

  @ApiProperty({
    description:
      '유튜브 정책에 따라 정산 확정 30일 뒤 숫자를 지웠으면 true(그때 views는 null). 계산 상자의 금액은 그대로다.',
  })
  viewsPurged!: boolean;

  @ApiProperty({ description: '크리에이터가 낸 게시 링크.' })
  postUrl!: string;

  @ApiProperty({
    format: 'date-time',
    description: '집계 시작(링크 제출 시각).',
  })
  periodStart!: string;

  @ApiProperty({ format: 'date-time', description: '집계가 끝나는 시각.' })
  periodEnd!: string;

  @ApiProperty({
    enum: VIEW_REPORT_SOURCES,
    enumName: 'ViewReportSource',
    description:
      'CONNECTED_ACCOUNT: 연결한 인스타그램 계정에서 읽음, CAPTURE_PENDING: 캡처 자료(계산 전에 캡처가 제출된 상태, 또는 캡처로 만든 계산의 확인 전), CAPTURE_CONFIRMED: 캡처 자료(확정됨).',
  })
  source!: (typeof VIEW_REPORT_SOURCES)[number];

  @ApiProperty({
    type: ViewReportCalcModel,
    nullable: true,
    description: '계산. 집계 중에는 null이다.',
  })
  calc!: ViewReportCalcModel | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: '확인 전일 때 자동으로 확인되는 시각.',
  })
  confirmDueAt!: string | null;

  @ApiProperty({
    description:
      '내가 지금 "자료 확인했어요"를 누를 수 있으면 true(맡긴 쪽, 확인 전, 연결 계정 자료일 때만).',
  })
  canConfirm!: boolean;

  @ApiProperty({ description: '내가 지금 이의를 제기할 수 있으면 true.' })
  canDispute!: boolean;

  @ApiProperty({ description: '내가 지금 캡처 자료를 올릴 수 있으면 true.' })
  canUploadEvidence!: boolean;

  @ApiProperty({
    type: ViewReportEvidenceModel,
    nullable: true,
    description: '올라온 캡처 자료. 없으면 null.',
  })
  evidence!: ViewReportEvidenceModel | null;
}
