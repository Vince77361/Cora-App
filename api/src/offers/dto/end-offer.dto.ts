import { ApiProperty } from '@nestjs/swagger';
import { OfferEndReason } from '@prisma/client';
import { IsIn } from 'class-validator';

// 사람이 고를 수 있는 사유. BLOCKED는 차단이 끝낸 제안에만 서버가 쓴다(설계 R14): 고를 수 있으면
// 차단하지 않고도 상대에게서 사유를 감추는 종료가 되고, 차단한 쪽의 "차단해서 종료"도 거짓이 된다.
// 오퍼 거절의 이유(decline-offer.dto)도 같은 목록을 쓴다.
export const CHOSEN_END_REASONS = Object.values(OfferEndReason).filter(
  (reason) => reason !== 'BLOCKED',
);

// 제안을 끝낼 때 고르는 사유(네 가지). 상대에게는 알림으로만 가고 사유는 제안함에 남는다.
export class EndOfferDto {
  @ApiProperty({ enum: OfferEndReason, enumName: 'OfferEndReason' })
  @IsIn(CHOSEN_END_REASONS)
  reason!: OfferEndReason;
}
