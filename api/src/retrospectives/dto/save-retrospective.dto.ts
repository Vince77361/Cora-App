import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { RetroChip } from '@prisma/client';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  Matches,
  Max,
} from 'class-validator';

const MAX_INT = 2_147_483_647;

// 회고 저장. 나만 보는 기록이라 모든 값이 선택이고, 내 역할의 항목인지·날짜와 금액의 범위는 서비스가 다시 본다.
// 값을 보내지 않거나 null이면 비운다(PUT은 통째로 바꾼다).
export class SaveRetrospectiveDto {
  @ApiProperty({
    enum: RetroChip,
    enumName: 'RetroChip',
    isArray: true,
    description: '잘 맞았던 점. 내 역할의 "잘 맞았던 점" 항목만 고를 수 있다.',
  })
  @IsArray()
  @ArrayMaxSize(16)
  @IsEnum(RetroChip, { each: true })
  goodPoints!: RetroChip[];

  @ApiProperty({
    enum: RetroChip,
    enumName: 'RetroChip',
    isArray: true,
    description:
      '다음엔 바꾸고 싶은 점. 내 역할의 "바꾸고 싶은 점" 항목만 고를 수 있다.',
  })
  @IsArray()
  @ArrayMaxSize(16)
  @IsEnum(RetroChip, { each: true })
  changePoints!: RetroChip[];

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    nullable: true,
    description:
      '다음에 가능한 날(YYYY-MM-DD). 한국 날짜로 오늘 이후여야 한다. 이미 저장돼 있는 값과 같으면 지난 날짜여도 그대로 둘 수 있다.',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  nextAvailableFrom?: string | null;

  @ApiPropertyOptional({
    type: 'integer',
    nullable: true,
    minimum: 10000,
    maximum: 10000000,
    description: '다음 희망 제작비(원). 1만 원 단위.',
  })
  @IsOptional()
  @IsInt()
  @Max(MAX_INT)
  nextHopeFee?: number | null;

  @ApiProperty({
    description:
      '"새 제안 만들기"면 true, "이번만 할래요"면 false. 두 버튼이 각각 회고를 저장한다.',
  })
  @IsBoolean()
  wantAgain!: boolean;
}
