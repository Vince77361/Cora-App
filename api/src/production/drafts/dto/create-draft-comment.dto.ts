import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CommentPositionKind } from '@prisma/client';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const MAX_INT = 2_147_483_647;

// 댓글 한 개. 위치가 그 편 안에 있는지, 글자 수가 300자(코드 포인트 기준)인지는 서비스가 본다.
export class CreateDraftCommentDto {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 3 })
  @IsInt()
  @Min(1)
  @Max(3)
  pieceIndex!: number;

  @ApiProperty({
    enum: CommentPositionKind,
    enumName: 'CommentPositionKind',
    description:
      '영상은 SECOND(초), 카드뉴스는 IMAGE(장 번호), 블로그는 BODY(본문 전체) 또는 IMAGE(사진 번호).',
  })
  @IsEnum(CommentPositionKind)
  positionKind!: CommentPositionKind;

  @ApiPropertyOptional({
    type: 'integer',
    nullable: true,
    description:
      'SECOND면 초(0부터), IMAGE면 장 번호(1부터). BODY면 보내지 않는다.',
  })
  @IsOptional()
  @IsInt()
  @Max(MAX_INT)
  position?: number | null;

  @ApiProperty({ minLength: 1, maxLength: 300 })
  @IsString()
  // 요청 크기를 막는 넉넉한 한도다. 300자(코드 포인트 기준) 한도와 문구는 서비스가 맡는다.
  @MaxLength(1200)
  text!: string;
}
