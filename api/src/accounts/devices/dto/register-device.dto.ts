import { ApiProperty } from '@nestjs/swagger';
import { DevicePlatform } from '@prisma/client';
import { IsIn, IsString, Length } from 'class-validator';

export class RegisterDeviceDto {
  @ApiProperty({
    minLength: 1,
    maxLength: 4096,
    description:
      '푸시 서비스가 기기에 준 토큰. 같은 토큰이 다른 사용자에게 등록돼 있으면 지금 사용자로 옮긴다(한 기기에서 계정을 바꾼 경우).',
  })
  @IsString()
  @Length(1, 4096)
  token!: string;

  @ApiProperty({ enum: DevicePlatform, enumName: 'DevicePlatform' })
  @IsIn(Object.values(DevicePlatform))
  platform!: DevicePlatform;
}
