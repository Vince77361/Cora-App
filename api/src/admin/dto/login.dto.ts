import {
  AdminLoginField,
  AdminPasswordField,
  AdminTotpCodeField,
} from './admin-fields';

// POST /admin/api/session. 세 가지가 한 요청에 온다(설계 3.2).
export class LoginDto {
  @AdminLoginField()
  login!: string;

  @AdminPasswordField()
  password!: string;

  @AdminTotpCodeField()
  code!: string;
}
