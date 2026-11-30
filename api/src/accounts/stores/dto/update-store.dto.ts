import { ApiProperty } from '@nestjs/swagger';
import { IndustryCategory } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { STORE_PAGE_POLICY } from '../../../core/common/collaboration-policy';
import { SIDO_LIST } from '../../../core/common/regions';
import type { Sido } from '../../../core/common/regions';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

// 꼬리표는 # 없이 저장한다. 앞뒤 공백과 앞의 #을 떼고 같은 것은 하나로 합친다.
const cleanTags = ({ value }: { value: unknown }): unknown =>
  Array.isArray(value)
    ? [
        ...new Set(
          value.map((tag: unknown) =>
            typeof tag === 'string'
              ? tag.trim().replace(/^#+/, '').trim()
              : tag,
          ),
        ),
      ]
    : value;

const trimEach = ({ value }: { value: unknown }): unknown =>
  Array.isArray(value)
    ? value.map((item: unknown) =>
        typeof item === 'string' ? item.trim() : item,
      )
    : value;

// 빠진(undefined) 항목만 건너뛴다. IsOptional은 null도 건너뛰어 서비스까지 null이 가므로 쓰지 않는다.
const Optional = () => ValidateIf((_object, value) => value !== undefined);

// 일부만 고치는 요청이다. 빠진 항목은 그대로 두고, 이름 말고는 빈 문자열을 보내면 지운다(null).
export class UpdateStoreDto {
  @ApiProperty({ required: false, minLength: 1, maxLength: 30 })
  @Optional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  name?: string;

  @ApiProperty({
    required: false,
    maxLength: 50,
    description: '표시용 업종(예: 라멘집).',
  })
  @Optional()
  @Transform(trim)
  @IsString()
  @MaxLength(50)
  category?: string;

  @ApiProperty({
    required: false,
    enum: IndustryCategory,
    enumName: 'IndustryCategory',
    description: '업종 분류(공통 모델 3장).',
  })
  @Optional()
  @IsEnum(IndustryCategory)
  industry?: IndustryCategory;

  @ApiProperty({
    required: false,
    maxLength: 50,
    description: '표시용 동네(예: 성수동).',
  })
  @Optional()
  @Transform(trim)
  @IsString()
  @MaxLength(50)
  neighborhood?: string;

  @ApiProperty({
    required: false,
    maxLength: 100,
    description:
      '사업장 주소. 빈 문자열이면 지운다. 고치면 지도 좌표도 지운다.',
  })
  @Optional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  address?: string;

  // 한글 값이라 enum으로 노출하면 Dart 생성기가 열거형 이름을 만들지 못한다. 문자열로 두고 서버가 검증한다.
  @ApiProperty({
    required: false,
    description: '시·도 고정 목록(SIDO_LIST) 중 하나.',
  })
  @Optional()
  @IsIn(SIDO_LIST)
  regionSido?: Sido;

  @ApiProperty({ required: false, maxLength: 20 })
  @Optional()
  @Transform(trim)
  @IsString()
  @MaxLength(20)
  regionSigungu?: string;

  @ApiProperty({ required: false, maxLength: 50 })
  @Optional()
  @Transform(trim)
  @IsString()
  @MaxLength(50)
  signatureMenu?: string;

  @ApiProperty({ required: false, maxLength: 50 })
  @Optional()
  @Transform(trim)
  @IsString()
  @MaxLength(50)
  hours?: string;

  @ApiProperty({ required: false, maxLength: 50 })
  @Optional()
  @Transform(trim)
  @IsString()
  @MaxLength(50)
  seats?: string;

  @ApiProperty({ required: false, maxLength: 50 })
  @Optional()
  @Transform(trim)
  @IsString()
  @MaxLength(50)
  bestShootingTime?: string;

  @ApiProperty({ required: false, maxLength: 300 })
  @Optional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  intro?: string;

  // POST /uploads/photos(STORE_COVER)가 준 경로. 서버가 소유자를 다시 확인한다.
  @ApiProperty({ required: false })
  @Optional()
  @IsString()
  coverPhotoPath?: string;

  @ApiProperty({
    required: false,
    type: [String],
    maxItems: STORE_PAGE_POLICY.tagsMax,
    description: '꼬리표(# 없이). 최대 5개, 각 10자.',
  })
  @Optional()
  @Transform(cleanTags)
  @IsArray()
  @ArrayMaxSize(STORE_PAGE_POLICY.tagsMax)
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(STORE_PAGE_POLICY.tagLength, { each: true })
  tags?: string[];

  @ApiProperty({
    required: false,
    type: [String],
    maxItems: STORE_PAGE_POLICY.phrasesMax,
    description: '손님들이 자주 한 말. 최대 3개, 각 20자.',
  })
  @Optional()
  @Transform(trimEach)
  @IsArray()
  @ArrayMaxSize(STORE_PAGE_POLICY.phrasesMax)
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(STORE_PAGE_POLICY.phraseLength, { each: true })
  customerPhrases?: string[];

  @ApiProperty({
    required: false,
    maxLength: STORE_PAGE_POLICY.recruitLineMax,
    description: '크리에이터에게 보이는 모집 한 줄. 빈 문자열이면 지운다.',
  })
  @Optional()
  @Transform(trim)
  @IsString()
  @MaxLength(STORE_PAGE_POLICY.recruitLineMax)
  recruitLine?: string;

  // 켜고 끄는 값 하나(R17). 글자 'true'나 null을 참·거짓으로 바꾸지 않고 거절한다.
  @ApiProperty({
    required: false,
    description: '예약이 필요한 가게인지. 크리에이터에게 예약 안내가 보인다.',
  })
  @Optional()
  @IsBoolean()
  reservationRequired?: boolean;
}
