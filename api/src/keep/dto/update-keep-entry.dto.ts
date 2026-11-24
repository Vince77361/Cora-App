import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, Matches, Max } from 'class-validator';

const MAX_INT = 2_147_483_647;

// 보관함 줄 편집. 보낸 값만 바꾸고 null이면 비운다. 범위와 날짜가 오늘 이후인지는 서비스가 다시 본다.
export class UpdateKeepEntryDto {
  @ApiPropertyOptional({
    type: String,
    format: 'date',
    nullable: true,
    description:
      '다음에 가능한 날(YYYY-MM-DD). 한국 날짜로 오늘 이후여야 한다. 이미 저장돼 있는 값과 같으면 지난 날짜여도 그대로 둘 수 있다.',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  availableFrom?: string | null;

  @ApiPropertyOptional({
    type: 'integer',
    nullable: true,
    minimum: 10000,
    maximum: 10000000,
    description: '희망 제작비(원). 1만 원 단위.',
  })
  @IsOptional()
  @IsInt()
  @Max(MAX_INT)
  hopeFee?: number | null;
}
