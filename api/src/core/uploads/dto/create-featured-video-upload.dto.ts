import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsInt, IsString, Max, Min } from 'class-validator';
import {
  FEATURED_VIDEO_CONTENT_TYPES,
  MAX_FEATURED_VIDEO_BYTES,
} from '../video-rules';

// 경로는 받지 않는다. 사용자 ID와 파일 이름은 서버가 정한다.
export class CreateFeaturedVideoUploadDto {
  @ApiProperty({ enum: FEATURED_VIDEO_CONTENT_TYPES })
  @IsString()
  @IsIn(FEATURED_VIDEO_CONTENT_TYPES)
  contentType!: string;

  @ApiProperty({
    type: 'integer',
    minimum: 1,
    maximum: MAX_FEATURED_VIDEO_BYTES,
    description:
      '올릴 파일의 크기(바이트). 저장할 때 서버가 실제 크기를 다시 본다.',
  })
  @IsInt()
  @Min(1)
  @Max(MAX_FEATURED_VIDEO_BYTES)
  sizeBytes!: number;
}
