import { ApiProperty } from '@nestjs/swagger';

// 이번 주 입찰 예산과 쓴 금액(GET·PUT /bids/budget).
export class BidBudgetModel {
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
  amount!: number | null;

  @ApiProperty({
    type: 'integer',
    description:
      '이번 주에 보낸 입찰 가운데 아직 돈이 나갈 수 있는 것의 금액 합(원). 수수료는 세지 않는다.',
  })
  used!: number;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: '남은 예산(원). 예산이 없으면 null.',
  })
  remaining!: number | null;

  @ApiProperty({
    type: 'integer',
    description: '이번 주에 보낸 입찰의 수(상태와 상관없이).',
  })
  sentCount!: number;
}
