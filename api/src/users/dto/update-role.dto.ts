import { ApiProperty } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { IsIn } from 'class-validator';

// 역할은 고정 선택지이므로 allowlist로만 받는다.
// 광고주 통합(M7)으로 브랜드는 가게와 한 역할(STORE)이 되었다. enum에는 정리 판까지 BRAND가 남지만 새로 고를 수는 없다.
export class UpdateRoleDto {
  @ApiProperty({
    enum: UserRole,
    enumName: 'UserRole',
    description: 'STORE(광고주) 또는 CREATOR. BRAND는 받지 않는다.',
  })
  @IsIn(['STORE', 'CREATOR'])
  role!: UserRole;
}
