import { ApiProperty } from '@nestjs/swagger';
import { ApplicationStatus } from '@prisma/client';

// 크리에이터 03 "보낸 관심"의 한 줄. 살아 있는(APPLIED, OFFERED) 지원 중 가게가 지금 공개되어 보이는 것만 나온다.
export class MyApplicationModel {
  @ApiProperty({ format: 'uuid' })
  applicationId!: string;

  @ApiProperty({ format: 'uuid' })
  storeId!: string;

  @ApiProperty()
  storeName!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '가게 대표 사진의 URL. 없으면 null.',
  })
  photoUrl!: string | null;

  @ApiProperty({
    enum: ApplicationStatus,
    enumName: 'ApplicationStatus',
    description: 'APPLIED: 지원 중. OFFERED: 이 지원에 오퍼가 나감.',
  })
  status!: ApplicationStatus;

  @ApiProperty({ format: 'date-time', description: '지원한 시각(ISO 8601).' })
  appliedAt!: string;
}
