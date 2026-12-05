import type { AuthAdminPort } from '../../../src/core/integrations/auth-admin/auth-admin.port';

export interface AuthAdminHarness {
  port: AuthAdminPort;
  // 이 인증 계정이 지워졌는지(가짜는 기록, 실제 어댑터 시험은 가짜 서버의 상태).
  isDeleted: (userId: string) => Promise<boolean>;
}

const USER = '11111111-1111-4111-8111-111111111111';
const NEVER_SEEN = '99999999-9999-4999-8999-999999999999';

export function authAdminContract(make: () => Promise<AuthAdminHarness>): void {
  it('deletes the auth user', async () => {
    const { port, isDeleted } = await make();

    await port.deleteUser(USER);

    expect(await isDeleted(USER)).toBe(true);
  });

  it('treats a repeated delete as already deleted', async () => {
    const { port, isDeleted } = await make();

    await port.deleteUser(USER);
    await expect(port.deleteUser(USER)).resolves.toBeUndefined();

    expect(await isDeleted(USER)).toBe(true);
  });

  it('resolves for an account that does not exist', async () => {
    const { port } = await make();

    await expect(port.deleteUser(NEVER_SEEN)).resolves.toBeUndefined();
  });
}
