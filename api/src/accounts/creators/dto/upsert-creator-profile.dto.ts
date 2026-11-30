import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { SIDO_LIST } from '../../../core/common/regions';
import type { Sido } from '../../../core/common/regions';

// 길이는 앞뒤 공백을 자른 뒤에 잰다. 문자열이 아니면 그대로 둬서 IsString이 거절하게 한다.
const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

// 인스타그램 아이디는 앞의 @ 하나만 떼고 검증한다. @@ 같은 입력은 정규식이 거절한다.
const stripAt = ({ value }: { value: unknown }): unknown => {
  const text = trim({ value });
  return typeof text === 'string' && text.startsWith('@')
    ? text.slice(1)
    : text;
};

// 전체 교체 요청이다. 빠진 선택 항목과 빈 문자열은 서버가 null로 저장한다.
export class UpsertCreatorProfileDto {
  @ApiProperty({ minLength: 1, maxLength: 20 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  displayName!: string;

  @ApiProperty({ required: false, maxLength: 30 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(30)
  contentFocus?: string;

  @ApiProperty({
    required: false,
    maxLength: 30,
    description: '영문, 숫자, 점, 밑줄. 앞의 @ 하나는 떼고 저장한다.',
  })
  @IsOptional()
  @Transform(stripAt)
  @IsString()
  @Matches(/^([A-Za-z0-9._]{1,30})?$/, {
    message: '인스타그램 아이디는 영문, 숫자, 점, 밑줄만 쓸 수 있어요.',
  })
  instagramHandle?: string;

  // POST /uploads/photos(CREATOR_PHOTO)가 준 경로. 서버가 소유자를 다시 확인한다.
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  photoPath?: string;

  @ApiProperty({
    required: false,
    maxLength: 40,
    description:
      '더는 읽지 않아요. 카드 첫 장은 대표 게시물(PUT /creators/me/featured-posts)의 1번이에요.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(40)
  cardHeadline?: string;

  // 받기만 하고 읽지 않는다(옛 앱이 보내도 400이 되지 않게).
  @ApiProperty({
    required: false,
    description:
      '더는 읽지 않아요. 카드 첫 장은 대표 게시물(PUT /creators/me/featured-posts)의 1번이에요.',
  })
  @IsOptional()
  @IsString()
  cardPhotoPath?: string;

  // 한글 값이라 enum으로 노출하면 Dart 생성기가 열거형 이름을 만들지 못한다. 문자열로 두고 서버가 검증한다.
  @ApiProperty({
    required: false,
    description:
      '시·도 고정 목록(SIDO_LIST) 중 하나. 전국(nationwide)이 아니면 필수예요.',
  })
  @IsOptional()
  @IsIn(SIDO_LIST)
  regionSido?: Sido;

  @ApiProperty({
    required: false,
    default: false,
    description:
      '지역 상관없음. true면 regionSido·regionSigungu를 함께 보낼 수 없어요.',
  })
  @IsOptional()
  @IsBoolean()
  nationwide?: boolean;

  @ApiProperty({ required: false, maxLength: 20 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(20)
  regionSigungu?: string;

  // 연락처·주소 모양 검사는 서비스(normalizeBio)가 한다.
  @ApiProperty({ required: false, maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  bio?: string;

  // 주소가 아니라 아이디만 받는다. 형식 검사와 소문자 변환은 서비스(normalizeBlogId)가 한다.
  @ApiProperty({
    required: false,
    maxLength: 60,
    description: '네이버 블로그 아이디(영소문자·숫자·-·_ 4~20자).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  naverBlogId?: string;
}
