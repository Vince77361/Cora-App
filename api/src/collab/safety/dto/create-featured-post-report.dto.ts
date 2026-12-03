import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export const FEATURED_POST_REPORT_REASONS = [
  'COPYRIGHT',
  'INAPPROPRIATE_CONTENT',
  'SPAM',
  'OTHER',
] as const;
export const FEATURED_POST_REPORT_NOTE_MAX = 200;

export class CreateFeaturedPostReportDto {
  @ApiProperty({
    enum: FEATURED_POST_REPORT_REASONS,
    enumName: 'FeaturedPostReportReason',
    description:
      'COPYRIGHT 다른 사람의 콘텐츠예요, INAPPROPRIATE_CONTENT 부적절한 콘텐츠예요, SPAM 광고·스팸이에요, OTHER 기타.',
  })
  @IsIn(FEATURED_POST_REPORT_REASONS)
  reason!: (typeof FEATURED_POST_REPORT_REASONS)[number];

  @ApiProperty({
    required: false,
    maxLength: FEATURED_POST_REPORT_NOTE_MAX,
    description: '자세한 내용(선택, 200자까지). 운영자 알림에는 넣지 않는다.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(FEATURED_POST_REPORT_NOTE_MAX)
  note?: string;
}
