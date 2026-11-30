import { ApiProperty } from '@nestjs/swagger';
import { SwipeDecisionKind } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { NOTE_MAX } from '../discovery-rules';

// CAMPAIGN은 생성 클라이언트의 enum(DecisionTargetKind)을 흔들지 않으려 남긴다. 서비스가 400으로 거절한다.
export const DECISION_TARGET_KINDS = ['CREATOR', 'CAMPAIGN'] as const;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class PutDecisionDto {
  @ApiProperty({
    enum: DECISION_TARGET_KINDS,
    enumName: 'DecisionTargetKind',
    description: '사장님은 CREATOR만 보낸다. CAMPAIGN은 400이다.',
  })
  @IsIn(DECISION_TARGET_KINDS)
  targetKind!: (typeof DECISION_TARGET_KINDS)[number];

  @ApiProperty({
    format: 'uuid',
    description: '크리에이터(사용자)의 id.',
  })
  @IsUUID()
  targetId!: string;

  @ApiProperty({ enum: SwipeDecisionKind, enumName: 'SwipeDecisionKind' })
  @IsEnum(SwipeDecisionKind)
  decision!: SwipeDecisionKind;

  @ApiProperty({
    required: false,
    nullable: true,
    maxLength: NOTE_MAX.CREATOR,
    description: '사장님은 글을 받지 않아요(보내면 400).',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(NOTE_MAX.CREATOR)
  note?: string | null;
}
