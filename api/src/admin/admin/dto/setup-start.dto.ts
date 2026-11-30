import { AdminLoginField, AdminSetupCodeField } from './admin-fields';

// POST /admin/api/setup/start. 설정 코드는 URL이 아니라 본문으로만 받는다(설계 3.3).
export class SetupStartDto {
  @AdminLoginField()
  login!: string;

  @AdminSetupCodeField()
  setupCode!: string;
}
