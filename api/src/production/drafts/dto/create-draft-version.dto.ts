import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

// 파일 크기를 DB의 정수 열에 담을 수 있는 범위로만 막는다. 형식별 한도(영상 300MB, 사진 5MB)와 문구는 validateManifest가 맡는다.
const MAX_INT = 2_147_483_647;

export class DraftFileManifestDto {
  @ApiProperty({ example: 'video/mp4' })
  @IsString()
  @MaxLength(100)
  contentType!: string;

  @ApiProperty({
    type: 'integer',
    minimum: 1,
    description:
      '올릴 파일의 크기(바이트). 선언한 값이며, 제출을 마칠 때 저장소의 실제 크기와 같아야 한다.',
  })
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  sizeBytes!: number;
}

export class DraftPieceManifestDto {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 3 })
  @IsInt()
  @Min(1)
  @Max(3)
  pieceIndex!: number;

  @ApiPropertyOptional({ description: '블로그 글의 본문(5,000자까지).' })
  @IsOptional()
  @IsString()
  // 요청 크기를 막는 넉넉한 한도다. 5,000자 한도와 문구는 validateManifest가 맡는다.
  @MaxLength(20000)
  bodyText?: string;

  @ApiPropertyOptional({
    type: 'integer',
    description: '영상 길이(초). 앱이 읽은 값이다.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  durationSec?: number;

  @ApiProperty({ type: [DraftFileManifestDto] })
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => DraftFileManifestDto)
  files!: DraftFileManifestDto[];
}

export class CreateDraftVersionDto {
  @ApiProperty({
    type: [DraftPieceManifestDto],
    minItems: 1,
    maxItems: 3,
    description:
      '편 구성. 편 수는 계약한 편 수와 같아야 하고 편 번호는 1부터 이어진다.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(3)
  @ValidateNested({ each: true })
  @Type(() => DraftPieceManifestDto)
  pieces!: DraftPieceManifestDto[];
}
