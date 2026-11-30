import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class PassBidDto {
  @ApiProperty({ format: 'uuid', description: '넘길 크리에이터.' })
  @IsUUID()
  creatorId!: string;
}
