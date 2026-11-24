import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';

export const KEEP_TAB_QUERIES = ['all', 'completed', 'dropped'] as const;
export type KeepTabQuery = (typeof KEEP_TAB_QUERIES)[number];

export class KeepEntriesQueryDto {
  @ApiPropertyOptional({
    enum: KEEP_TAB_QUERIES,
    enumName: 'KeepEntriesTab',
    description:
      'all(기본): 이번만 할래요를 고른 완료 줄을 뺀 전체, completed: 완료한 협업, dropped: 무산된 상대.',
  })
  @IsOptional()
  @IsIn(KEEP_TAB_QUERIES)
  tab?: KeepTabQuery;
}
