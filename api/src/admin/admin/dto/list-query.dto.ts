import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

// 목록 질의 값. 관리자 API는 OpenAPI에서 빠지므로 @ApiProperty는 달지 않는다. 오류 문구에 입력값을 넣지 않는다.

// 협업 목록의 단계 필터(설계 4장 W4: 전체·진행 중·멈춤·끝남). 서버가 단계 목록으로 바꾼다.
export const STAGE_FILTERS = ['all', 'active', 'halted', 'ended'] as const;
export type StageFilter = (typeof STAGE_FILTERS)[number];

// 커서는 서버가 만든 base64url 글자다. 내용은 서비스가 다시 확인한다.
const CURSOR_MESSAGE = { message: '목록 위치를 확인해 주세요.' };
const CursorField = () =>
  applyDecorators(
    IsOptional(),
    IsString(CURSOR_MESSAGE),
    MaxLength(200, CURSOR_MESSAGE),
    Matches(/^[A-Za-z0-9_-]+$/, CURSOR_MESSAGE),
  );

export class CollaborationListQueryDto {
  @IsOptional()
  @IsIn(STAGE_FILTERS, { message: '단계 필터를 확인해 주세요.' })
  stage?: StageFilter;

  // 협업 id 앞부분만 찾는다(다른 검색은 없다). 대문자로 쳐도 같게 본다.
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString({ message: '협업 id를 확인해 주세요.' })
  @Matches(/^[0-9a-f-]{1,36}$/, { message: '협업 id를 확인해 주세요.' })
  q?: string;

  @CursorField()
  cursor?: string;
}

export class ReportListQueryDto {
  // 미처리(false, 기본)와 처리됨(true) 탭.
  @IsOptional()
  @IsIn(['true', 'false'], { message: '신고 탭을 확인해 주세요.' })
  resolved?: 'true' | 'false';

  @CursorField()
  cursor?: string;
}

export class AuditListQueryDto {
  @CursorField()
  cursor?: string;
}
