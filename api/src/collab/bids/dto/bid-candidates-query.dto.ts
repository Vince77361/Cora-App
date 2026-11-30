import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

export class BidCandidatesQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      '맨 앞에 둘 크리에이터(입찰 결과의 다시 입찰). 후보가 아니면 무시한다.',
  })
  @IsOptional()
  @IsUUID()
  first?: string;
}
