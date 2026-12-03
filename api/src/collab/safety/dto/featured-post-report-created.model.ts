import { ApiProperty } from '@nestjs/swagger';

export class FeaturedPostReportCreatedModel {
  @ApiProperty({ format: 'uuid' })
  reportId!: string;
}
