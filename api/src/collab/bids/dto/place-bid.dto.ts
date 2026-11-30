import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsUUID } from 'class-validator';

// 금액이 셋 가운데 하나인지는 서비스가 역할·공개 검사 뒤에 본다(검사 순서 403 → 409 → 400).
export class PlaceBidDto {
  @ApiProperty({ format: 'uuid', description: '입찰을 보낼 크리에이터.' })
  @IsUUID()
  creatorId!: string;

  @ApiProperty({
    type: 'integer',
    description:
      '입찰 금액(원). 조회수 수당의 상한이 된다. 30,000·50,000·100,000원 가운데 하나.',
  })
  @IsInt()
  amount!: number;
}
