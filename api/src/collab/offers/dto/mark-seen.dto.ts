import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Min } from 'class-validator';

// 받는 쪽이 화면에 띄운 판본 번호. 서버는 이 번호가 지금 최신일 때만 읽음으로 기록한다.
export class MarkSeenDto {
  @ApiProperty({
    type: 'integer',
    minimum: 1,
    description:
      '화면에 보인 판본 번호. 최신 판본이 아니면 기록하지 않고 조용히 넘어간다.',
  })
  @IsInt()
  @Min(1)
  version!: number;
}
