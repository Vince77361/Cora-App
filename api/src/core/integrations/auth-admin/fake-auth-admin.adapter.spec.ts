import {
  authAdminContract,
  type AuthAdminHarness,
} from '../../../../test/support/port-contracts/auth-admin.contract';
import { FakeAuthAdminAdapter } from './fake-auth-admin.adapter';

describe('FakeAuthAdminAdapter port contract', () => {
  authAdminContract(() => {
    const port = new FakeAuthAdminAdapter();
    const harness: AuthAdminHarness = {
      port,
      isDeleted: (id) => Promise.resolve(port.deleted.includes(id)),
    };
    return Promise.resolve(harness);
  });

  it('records each deleted user once', async () => {
    const port = new FakeAuthAdminAdapter();
    await port.deleteUser('u1');
    await port.deleteUser('u1');
    expect(port.deleted).toEqual(['u1']);
  });
});
