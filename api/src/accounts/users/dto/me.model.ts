import { ApiProperty } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import type { ConsentReason } from '../../consents/consents.service';

export type MeRole = UserRole | null;

// Prisma 모델을 그대로 내보내지 않으려고 응답에 필요한 필드만 담는다.
export class MeModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  // enumName을 같게 두어 문서와 Dart 클라이언트에 UserRole 열거형이 하나만 생기게 한다.
  @ApiProperty({ enum: UserRole, enumName: 'UserRole', nullable: true })
  role!: MeRole;

  @ApiProperty({
    description:
      '현재 버전의 이용약관·개인정보 처리방침(과 REQUIRE_AGE_14이면 만 14세 확인)에 아직 동의하지 않았다. true인 동안 서버는 /me·/me/consents·/config 말고는 403 CONSENT_REQUIRED로 막는다.',
  })
  consentRequired!: boolean;

  @ApiProperty({
    enum: ['FIRST', 'VERSION_CHANGED'],
    enumName: 'ConsentReason',
    nullable: true,
    description:
      'consentRequired일 때의 까닭. FIRST는 동의 기록이 하나도 없는 첫 로그인(앱이 화면 없이 기록, 만 14세 확인만 화면), VERSION_CHANGED는 약관·방침 버전이 바뀐 경우(동의 화면). 아니면 null.',
  })
  consentReason!: ConsentReason | null;

  @ApiProperty({
    description:
      '만 14세 이상 확인을 지금 받아야 한다(REQUIRE_AGE_14이고 확인 기록이 없다). 한 번 확인하면 약관 버전이 바뀌어도 다시 묻지 않는다.',
  })
  ageConfirmationRequired!: boolean;
}
