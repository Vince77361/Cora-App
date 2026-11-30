import { ApiProperty } from '@nestjs/swagger';
import { BidResultModel } from './bid-result.model';

export class BidResultCountsModel {
  @ApiProperty({ type: 'integer', description: '수락(결제한 것 포함).' })
  accepted!: number;

  @ApiProperty({
    type: 'integer',
    description: '답을 기다리는 것(되돌리기 30초 안의 거절 포함).',
  })
  waiting!: number;

  @ApiProperty({ type: 'integer', description: '거절.' })
  declined!: number;
}

// 이번 주 입찰 결과(B7). 만료·취소는 목록에만 있고 숫자에는 없다.
export class BidResultsModel {
  @ApiProperty({
    format: 'date',
    description: '이번 주가 시작하는 한국 날짜(월요일), YYYY-MM-DD.',
  })
  weekStart!: string;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: '이번 주 예산(원). 아직 정하지 않았으면 null.',
  })
  budget!: number | null;

  @ApiProperty({
    type: 'integer',
    description:
      '이번 주에 보낸 입찰 가운데 아직 돈이 나갈 수 있는 것의 금액 합(원). GET /bids/budget의 used와 같다.',
  })
  used!: number;

  @ApiProperty({ type: BidResultCountsModel })
  counts!: BidResultCountsModel;

  @ApiProperty({
    type: [BidResultModel],
    description: '이번 주에 보낸 입찰, 최근에 보낸 순.',
  })
  bids!: BidResultModel[];
}
