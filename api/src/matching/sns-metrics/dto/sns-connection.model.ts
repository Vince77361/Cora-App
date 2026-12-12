import { ApiProperty } from '@nestjs/swagger';

// 연결 API가 다루는 플랫폼(CONNECT_PLATFORMS와 같은 값·순서).
export const SNS_CONNECT_PLATFORM_VALUES = [
  'INSTAGRAM',
  'TIKTOK',
  'THREADS',
] as const;
export const SNS_CONNECTION_STATE_VALUES = [
  'ACTIVE',
  'NEEDS_RECONNECT',
] as const;

// 토큰·만료·오류 코드·계정 아이디는 싣지 않는다. 앱이 화면에 보일 것만 하나씩 골라 담는다.
export class SnsConnectionModel {
  @ApiProperty({
    enum: SNS_CONNECT_PLATFORM_VALUES,
    enumName: 'SnsConnectPlatform',
  })
  platform!: (typeof SNS_CONNECT_PLATFORM_VALUES)[number];

  @ApiProperty({ description: '연결된 계정 아이디(@ 없이).' })
  handle!: string;

  @ApiProperty({
    enum: SNS_CONNECTION_STATE_VALUES,
    enumName: 'SnsConnectionState',
    description: 'NEEDS_RECONNECT면 사용자가 다시 연결해야 한다.',
  })
  status!: (typeof SNS_CONNECTION_STATE_VALUES)[number];

  @ApiProperty({ format: 'date-time', description: '연결한 시각(ISO 8601).' })
  connectedAt!: string;
}
