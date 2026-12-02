import { ApiProperty } from '@nestjs/swagger';
import { FeeBand } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

// 길이는 앞뒤 공백을 자른 뒤에 잰다. 문자열이 아니면 그대로 둬서 IsString이 거절하게 한다.
const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

// null을 받지 않는 선택 칸이다. IsOptional은 null도 통과시키므로, 빠졌을 때(undefined)만 검사를 건너뛴다.
const sent = (_: unknown, value: unknown): boolean => value !== undefined;

// 보낸 칸만 고치는 요청이다. 모든 칸이 선택이고, 빠진 칸은 그대로 둔다(null은 "지운다"는 뜻이라 빠진 것과 다르다).
export class PatchCreatorProfileDto {
  @ApiProperty({ required: false, minLength: 1, maxLength: 20 })
  @ValidateIf(sent)
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  displayName?: string;

  // 연락처·주소 모양 검사는 서비스(normalizeBio)가 한다.
  @ApiProperty({
    type: String,
    required: false,
    nullable: true,
    maxLength: 100,
    description: '빈 값이나 null이면 소개를 지워요.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  bio?: string | null;

  // 개수 검사는 서비스(normalizeTags)가 한다. 여기서는 모양과, 한도를 크게 넘는 요청만 막는다.
  @ApiProperty({
    type: [String],
    required: false,
    description:
      '자유 꼬리표. 앞의 #은 떼고, 한글·영문·숫자·_ 12자까지 3개까지 저장해요. 보낸 목록으로 바꿔요.',
  })
  @ValidateIf(sent)
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(50, { each: true })
  customTags?: string[];

  @ApiProperty({
    type: String,
    format: 'date',
    required: false,
    nullable: true,
    description:
      '작업을 다시 받을 수 있는 날(YYYY-MM-DD, 한국 시간 오늘 포함 이후). null이면 지워요.',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: '오늘 이후 날짜를 골라 주세요.',
  })
  availableFrom?: string | null;

  // POST /uploads/photos(CREATOR_PHOTO)가 준 경로. 서버가 소유자를 다시 확인한다.
  @ApiProperty({ required: false })
  @ValidateIf(sent)
  @IsString()
  photoPath?: string;

  // 협업 원칙의 희망 보상대다. 원칙이 없으면 409로 거절하고 아무것도 저장하지 않는다.
  @ApiProperty({ enum: FeeBand, enumName: 'FeeBand', required: false })
  @ValidateIf(sent)
  @IsEnum(FeeBand)
  feeBand?: FeeBand;
}
