import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Max, Min } from 'class-validator';

export class ApproveDraftDto {
  @ApiProperty({
    type: 'integer',
    minimum: 1,
    description:
      '게시를 승인하려는 판본 번호(내가 보고 있는 판본). 그 초안의 번호와 다르면 400, 최신 판본이 아니면 409 STALE_VERSION.',
  })
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  version!: number;
}
