import { AppError } from '../../core/common/errors/app-error';
import { NotificationsService } from '../../core/notifications/notifications.service';
import { KeepService } from '../../collab/keep/keep.service';
import { InstagramService } from '../../matching/instagram/instagram.service';
import { PayoutAccountModel } from '../../money/payout-accounts/dto/payout-account.model';
import { PayoutAccountsService } from '../../money/payout-accounts/payout-accounts.service';
import { CreatorProfileModel } from '../creators/dto/creator-profile.model';
import { CreatorsService } from '../creators/creators.service';
import { MyStoreModel } from '../stores/dto/my-store.model';
import { StoresService } from '../stores/stores.service';
import { UsersService } from '../users/users.service';
import { SettingsService } from './settings.service';

// 서비스가 각 모듈에서 어떤 값을 골라 모으는지만 본다. 모듈 경계는 e2e가 확인한다.
class FakeUsers {
  role: string | null = 'CREATOR';
  getRole(): Promise<string | null> {
    return Promise.resolve(this.role);
  }
}
class FakeCreators {
  getMine(): Promise<Partial<CreatorProfileModel>> {
    return Promise.resolve({
      displayName: '모카',
      photoUrl: 'https://x/p.jpg',
    });
  }
}
class FakeStores {
  name: string | null = '한그릇 라멘';
  getMine(): Promise<Partial<MyStoreModel>> {
    return Promise.resolve({
      name: this.name,
      coverPhotoUrl: 'https://x/c.jpg',
    });
  }
}
class FakeInstagram {
  connection: { handle: string; followers: number | null } | null = {
    handle: 'moca_reels',
    followers: 1200,
  };
  getConnection() {
    return Promise.resolve(this.connection);
  }
}
class FakePayoutAccounts {
  account: Partial<PayoutAccountModel> | null = {
    bankName: '국민',
    accountLast4: '5612',
  };
  findMine() {
    return Promise.resolve(this.account);
  }
}
class FakeKeep {
  countFor() {
    return Promise.resolve(3);
  }
}
class FakeNotifications {
  enabledSwitchCount() {
    return Promise.resolve(4);
  }
}

describe('SettingsService', () => {
  let users: FakeUsers;
  let stores: FakeStores;
  let instagram: FakeInstagram;
  let payout: FakePayoutAccounts;
  let service: SettingsService;

  beforeEach(() => {
    users = new FakeUsers();
    stores = new FakeStores();
    instagram = new FakeInstagram();
    payout = new FakePayoutAccounts();
    service = new SettingsService(
      users as unknown as UsersService,
      new FakeCreators() as unknown as CreatorsService,
      stores as unknown as StoresService,
      instagram as unknown as InstagramService,
      payout as unknown as PayoutAccountsService,
      new FakeKeep() as unknown as KeepService,
      new FakeNotifications() as unknown as NotificationsService,
    );
  });

  it('builds the creator summary from profile, instagram, account, keep and switches', async () => {
    expect(await service.getSummary('u')).toEqual({
      role: 'CREATOR',
      roleLabel: '크리에이터',
      card: {
        name: '모카',
        subtitle: '크리에이터 · @moca_reels',
        photoUrl: 'https://x/p.jpg',
      },
      instagramHandle: 'moca_reels',
      notificationsOn: 4,
      payoutAccount: { bankName: '국민', accountLast4: '5612' },
      keepCount: 3,
      keepLabel: '다시 만나고 싶은 광고주',
    });
  });

  it('uses the plain role name as the subtitle without an instagram connection', async () => {
    instagram.connection = null;
    const summary = await service.getSummary('u');
    expect(summary.card.subtitle).toBe('크리에이터');
    expect(summary.instagramHandle).toBeNull();
  });

  it('returns a null payout account when none is registered', async () => {
    payout.account = null;
    expect((await service.getSummary('u')).payoutAccount).toBeNull();
  });

  it('builds the advertiser summary without instagram and payout account', async () => {
    users.role = 'STORE';
    expect(await service.getSummary('u')).toEqual({
      role: 'STORE',
      roleLabel: '광고주',
      card: {
        name: '한그릇 라멘',
        subtitle: '광고주',
        photoUrl: 'https://x/c.jpg',
      },
      instagramHandle: null,
      notificationsOn: 4,
      payoutAccount: null,
      keepCount: 3,
      keepLabel: '다시 만나고 싶은 크리에이터',
    });
  });

  it('falls back to the role name for a store that has no name yet', async () => {
    users.role = 'STORE';
    stores.name = null;
    expect((await service.getSummary('u')).card.name).toBe('광고주');
  });

  it.each([null, 'BRAND'])('refuses role %s with a conflict', async (role) => {
    users.role = role;
    await expect(service.getSummary('u')).rejects.toMatchObject({
      constructor: AppError,
      message: '역할을 먼저 골라 주세요.',
    });
  });
});
