import { ApiProperty } from '@nestjs/swagger';
import { OfferEndReason } from '@prisma/client';
import { IsIn, IsOptional } from 'class-validator';
import { CHOSEN_END_REASONS } from './end-offer.dto';

// 오퍼를 거절할 때 고를 수 있는 이유(설계 3.3, F6). 종료 사유와 같은 네 가지이고 BLOCKED는 받지 않는다.
// 없어도 된다: 본문 없이 부르는 옛 앱은 지금처럼 이유 없이(NO_REASON) 거절한다.
// 이유는 크리에이터 본인의 제안함에만 남고 사장님에게는 NO_REASON으로 보인다(endReasonSeenBy).
export class DeclineOfferDto {
  @ApiProperty({
    enum: OfferEndReason,
    enumName: 'OfferEndReason',
    required: false,
  })
  @IsOptional()
  @IsIn(CHOSEN_END_REASONS)
  reason?: OfferEndReason;
}
