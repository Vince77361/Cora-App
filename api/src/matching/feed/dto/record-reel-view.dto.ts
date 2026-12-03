import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class RecordReelViewDto {
  @ApiProperty({
    format: 'uuid',
    description: '한 칸에 1초 이상 머문 대표 게시물.',
  })
  @IsUUID()
  postId!: string;
}
