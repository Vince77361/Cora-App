import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

// 납품 이의 사유(앱의 선택지). 확인 행의 dispute_reason(enum delivery_dispute_reason)과 같은 값이다.
export const DELIVERY_DISPUTE_REASONS = [
  'LINK_BROKEN',
  'NOT_AS_AGREED',
  'POST_REMOVED',
  'OTHER',
] as const;
export type DeliveryDisputeReasonChoice =
  (typeof DELIVERY_DISPUTE_REASONS)[number];

export const DELIVERY_DISPUTE_NOTE_MAX = 200;

export class DisputeDeliveryDto {
  @ApiProperty({
    enum: DELIVERY_DISPUTE_REASONS,
    enumName: 'DeliveryDisputeReason',
    description:
      '이의 사유. LINK_BROKEN 링크가 열리지 않아요 / NOT_AS_AGREED 약속한 내용과 달라요 / POST_REMOVED 게시물이 삭제됐어요 / OTHER 그 밖의 문제.',
  })
  @IsIn(DELIVERY_DISPUTE_REASONS)
  reason!: DeliveryDisputeReasonChoice;

  @ApiPropertyOptional({
    maxLength: DELIVERY_DISPUTE_NOTE_MAX,
    description: '덧붙일 말(선택, 200자 이하). 운영팀만 본다.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(DELIVERY_DISPUTE_NOTE_MAX)
  note?: string;
}
