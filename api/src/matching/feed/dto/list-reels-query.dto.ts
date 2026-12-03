import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class ListReelsQueryDto {
  @ApiPropertyOptional({
    description:
      '이전 응답의 nextCursor. 없으면 지금 시각 기준으로 처음부터 읽는다. 값이 틀리면 400.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  cursor?: string;
}
