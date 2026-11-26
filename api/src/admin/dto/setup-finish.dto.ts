import {
  AdminLoginField,
  AdminNewPasswordField,
  AdminSetupCodeField,
  AdminTotpCodeField,
} from './admin-fields';

// POST /admin/api/setup/finish. 새 암호와 인증 앱의 첫 코드로 설정을 끝낸다.
export class SetupFinishDto {
  @AdminLoginField()
  login!: string;

  @AdminSetupCodeField()
  setupCode!: string;

  @AdminNewPasswordField()
  password!: string;

  @AdminTotpCodeField()
  code!: string;
}
