import { Logger } from '@nestjs/common';
import { AuthAdminPort } from './auth-admin.port';

// 개발·테스트용. 실제 인증 계정을 지우지 않는다. 개발 서버에서 탈퇴해도 Supabase의 계정은 남는다.
export class FakeAuthAdminAdapter extends AuthAdminPort {
  private readonly logger = new Logger(FakeAuthAdminAdapter.name);
  readonly deleted: string[] = [];

  deleteUser(userId: string): Promise<void> {
    // 이미 지운 계정을 다시 지워도 같은 결과다.
    if (!this.deleted.includes(userId)) this.deleted.push(userId);
    this.logger.log('인증 계정 삭제(가짜)');
    return Promise.resolve();
  }
}
