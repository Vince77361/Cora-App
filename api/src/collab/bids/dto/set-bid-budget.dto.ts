import { ApiProperty } from '@nestjs/swagger';
import { IsInt } from 'class-validator';

// 범위(30,000~10,000,000원)와 단위(10,000원)는 서비스가 역할·공개 검사 뒤에 본다(검사 순서 403 → 409 → 400 → 409).
export class SetBidBudgetDto {
  @ApiProperty({
    type: 'integer',
    minimum: 30000,
    maximum: 10000000,
    multipleOf: 10000,
    description: '이번 주 예산(원).',
  })
  @IsInt()
  amount!: number;
}
