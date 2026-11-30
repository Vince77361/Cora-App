import { ApiProperty } from '@nestjs/swagger';
import { ContentFormat, UsageRights } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsObject,
  IsOptional,
  IsUUID,
  Matches,
  ValidateNested,
} from 'class-validator';
import { RewardInputDto } from '../../../accounts/stores/dto/reward-input.dto';

// 조회수 단가와 상한을 비우면 가게의 모집 조건으로 채운다. 가게 정보는 내 가게를 서버가 찾는다.
export class SendOfferDto {
  @ApiProperty({ format: 'uuid', description: '오퍼를 받을 크리에이터의 ID.' })
  @IsUUID()
  creatorId!: string;

  @ApiProperty({ enum: ContentFormat, enumName: 'ContentFormat' })
  @IsEnum(ContentFormat)
  format!: ContentFormat;

  @ApiProperty({ type: RewardInputDto })
  @IsObject()
  @ValidateNested()
  @Type(() => RewardInputDto)
  reward!: RewardInputDto;

  @ApiProperty({
    required: false,
    enum: UsageRights,
    enumName: 'UsageRights',
    description: '없으면 가게의 기본 사용권.',
  })
  @IsOptional()
  @IsEnum(UsageRights)
  usageRights?: UsageRights;

  @ApiProperty({
    required: false,
    type: String,
    nullable: true,
    example: '2026-12-20',
    description:
      '합의 납품일(한국 날짜, YYYY-MM-DD). 비우거나 null이면 결제 후 14일이다. 오늘+4일부터 오늘+60일까지 고를 수 있다.',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  deliveryDueDate?: string | null;
}
