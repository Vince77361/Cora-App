import { ApiProperty } from '@nestjs/swagger';
import { FeaturedPostKind, FeaturedPostSource } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { MAX_CAPTION, MAX_FEATURED_POSTS } from '../featured-post-rules';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

// 두 모양 중 하나다. `id`만 있으면 이미 있는 대표 게시물을 그대로 두고(순서만 새 자리),
// `id`가 없으면 새 게시물이라 source·kind·mediaPath가 필요하다. 모양별 필수는 서비스가 다시 확인한다.
export class FeaturedPostInputDto {
  @ApiProperty({
    required: false,
    format: 'uuid',
    description:
      '내 대표 게시물의 ID. 이것만 보내면 기존 게시물을 그대로 두고 이 차례에 놓는다.',
  })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({
    required: false,
    enum: FeaturedPostSource,
    enumName: 'FeaturedPostSource',
  })
  @ValidateIf((o: FeaturedPostInputDto) => !o.id)
  @IsEnum(FeaturedPostSource)
  source?: FeaturedPostSource;

  @ApiProperty({
    required: false,
    enum: FeaturedPostKind,
    enumName: 'FeaturedPostKind',
  })
  @ValidateIf((o: FeaturedPostInputDto) => !o.id)
  @IsEnum(FeaturedPostKind)
  kind?: FeaturedPostKind;

  @ApiProperty({
    required: false,
    description:
      '올린 사진의 경로. 사진첩은 POST /uploads/photos(FEATURED_POST)가 준 경로, 인스타그램·블로그는 가져오기가 준 경로. 영상 게시물은 첫 화면 그림 경로이고, 비우면 thumbnailPath를 쓴다.',
  })
  @IsOptional()
  @IsString()
  mediaPath?: string;

  @ApiProperty({
    required: false,
    nullable: true,
    description:
      '영상 게시물의 첫 화면 그림 경로(POST /uploads/photos의 FEATURED_POST 경로). 사진첩 영상은 필수.',
  })
  @IsOptional()
  @IsString()
  thumbnailPath?: string | null;

  @ApiProperty({
    required: false,
    nullable: true,
    description:
      '영상 파일의 경로. 사진첩 영상은 POST /uploads/featured-video가 준 경로(올리기를 마친 뒤), 인스타그램 영상은 가져오기가 준 경로.',
  })
  @IsOptional()
  @IsString()
  videoPath?: string | null;

  @ApiProperty({
    required: false,
    nullable: true,
    type: 'integer',
    description: '영상 길이(초, 1~60). 사진첩 영상은 필수.',
  })
  @IsOptional()
  @IsInt()
  durationSec?: number | null;

  @ApiProperty({
    required: false,
    nullable: true,
    maxLength: MAX_CAPTION,
    description: '한 줄 설명. 사진첩·블로그 게시물은 필수.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(MAX_CAPTION)
  caption?: string | null;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @IsString()
  instagramMediaId?: string | null;

  @ApiProperty({
    required: false,
    nullable: true,
    maxLength: 200,
    description:
      '블로그 게시물의 글 주소(가져오기가 준 값). 본인 확인한 블로그의 글이어야 하고, 다른 출처는 비운다.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  sourceUrl?: string | null;
}

// 전체 교체다. 목록의 차례가 곧 순서(1번부터)이고, 빠진 기존 게시물은 대표 게시물에서 빠진다.
export class ReplaceFeaturedPostsDto {
  @ApiProperty({ type: [FeaturedPostInputDto], maxItems: MAX_FEATURED_POSTS })
  @IsArray()
  @ArrayMaxSize(MAX_FEATURED_POSTS)
  @ValidateNested({ each: true })
  @Type(() => FeaturedPostInputDto)
  items!: FeaturedPostInputDto[];
}
