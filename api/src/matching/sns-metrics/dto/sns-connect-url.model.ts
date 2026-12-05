import { ApiProperty } from '@nestjs/swagger';

export class SnsConnectUrlModel {
  @ApiProperty({ description: '앱이 열어서 플랫폼 승인을 받을 주소.' })
  connectUrl!: string;
}
