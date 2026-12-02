import { Injectable } from '@nestjs/common';
import { AppError } from '../../core/common/errors/app-error';
import { NotificationsService } from '../../core/notifications/notifications.service';
import { KeepService } from '../../collab/keep/keep.service';
import { InstagramService } from '../../matching/instagram/instagram.service';
import { PayoutAccountsService } from '../../money/payout-accounts/payout-accounts.service';
import { CreatorsService } from '../creators/creators.service';
import { StoresService } from '../stores/stores.service';
import { UsersService } from '../users/users.service';
import {
  SettingsCardModel,
  SettingsPayoutAccountModel,
  SettingsSummaryModel,
} from './dto/settings-summary.model';

const CREATOR_LABEL = '크리에이터';
const STORE_LABEL = '광고주';

// 계정·설정 첫 화면의 요약. 값은 각 모듈의 서비스에서 읽어 모으기만 하고 저장은 하지 않는다.
@Injectable()
export class SettingsService {
  constructor(
    private readonly users: UsersService,
    private readonly creators: CreatorsService,
    private readonly stores: StoresService,
    private readonly instagram: InstagramService,
    private readonly payoutAccounts: PayoutAccountsService,
    private readonly keep: KeepService,
    private readonly notifications: NotificationsService,
  ) {}

  async getSummary(userId: string): Promise<SettingsSummaryModel> {
    const role = await this.users.getRole(userId);
    // 역할을 아직 안 골랐거나(null) 없어진 브랜드 역할이면 보여 줄 요약이 없다.
    if (role !== 'CREATOR' && role !== 'STORE') {
      throw new AppError('CONFLICT', '역할을 먼저 골라 주세요.');
    }
    const [notificationsOn, keepCount] = await Promise.all([
      this.notifications.enabledSwitchCount(userId),
      this.keep.countFor(userId),
    ]);
    if (role === 'CREATOR') {
      return this.forCreator(userId, notificationsOn, keepCount);
    }
    return this.forStore(userId, notificationsOn, keepCount);
  }

  private async forCreator(
    userId: string,
    notificationsOn: number,
    keepCount: number,
  ): Promise<SettingsSummaryModel> {
    const [profile, connection, account] = await Promise.all([
      this.creators.getMine(userId),
      this.instagram.getConnection(userId),
      this.payoutAccounts.findMine(userId),
    ]);
    const card: SettingsCardModel = {
      name: profile.displayName,
      subtitle: connection
        ? `${CREATOR_LABEL} · @${connection.handle}`
        : CREATOR_LABEL,
      photoUrl: profile.photoUrl,
    };
    // bankName은 은행 목록의 짧은 이름(국민)이다. 목록에서 빠진 코드면 코드가 그대로 온다.
    const payoutAccount: SettingsPayoutAccountModel | null = account
      ? { bankName: account.bankName, accountLast4: account.accountLast4 }
      : null;
    return {
      role: 'CREATOR',
      roleLabel: CREATOR_LABEL,
      card,
      instagramHandle: connection?.handle ?? null,
      notificationsOn,
      payoutAccount,
      keepCount,
      keepLabel: '다시 만나고 싶은 광고주',
    };
  }

  private async forStore(
    userId: string,
    notificationsOn: number,
    keepCount: number,
  ): Promise<SettingsSummaryModel> {
    const store = await this.stores.getMine(userId);
    return {
      role: 'STORE',
      roleLabel: STORE_LABEL,
      // 이름을 아직 안 넣은 가게(등록 중)는 역할 이름으로 대신한다.
      card: {
        name: store.name ?? STORE_LABEL,
        subtitle: STORE_LABEL,
        photoUrl: store.coverPhotoUrl,
      },
      instagramHandle: null,
      notificationsOn,
      payoutAccount: null,
      keepCount,
      keepLabel: '다시 만나고 싶은 크리에이터',
    };
  }
}
