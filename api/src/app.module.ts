import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AccountDeletionModule } from './accounts/account-deletion/account-deletion.module';
import { AdminModule } from './admin/admin/admin.module';
import { AppConfigModule } from './core/app-config/app-config.module';
import { ApplicationsModule } from './collab/applications/applications.module';
import { AuthHooksModule } from './core/auth-hooks/auth-hooks.module';
import { AuthModule } from './core/auth/auth.module';
import { CollaborationsApiModule } from './collab/collaborations/collaborations-api.module';
import { CommonModule } from './core/common/common.module';
import { ConversationsModule } from './collab/conversations/conversations.module';
import { ContentDraftsModule } from './collab/content-drafts/content-drafts.module';
import { ConsentsModule } from './accounts/consents/consents.module';
import { DevicesModule } from './accounts/devices/devices.module';
import { CreatorsModule } from './accounts/creators/creators.module';
import { DiscoveryModule } from './matching/discovery/discovery.module';
import { FeedModule } from './matching/feed/feed.module';
import { loadEnv } from './core/config/env';
import { HealthModule } from './core/health/health.module';
import { BidsModule } from './collab/bids/bids.module';
import { BlogImportModule } from './matching/blog-import/blog-import.module';
import { InstagramModule } from './matching/instagram/instagram.module';
import { IntegrationsModule } from './core/integrations/integrations.module';
import { JobsModule } from './core/jobs/jobs.module';
import { KeepModule } from './collab/keep/keep.module';
import { NotificationsModule } from './core/notifications/notifications.module';
import { OffersModule } from './collab/offers/offers.module';
import { OpsModule } from './admin/ops/ops.module';
import { PaymentsDevModule } from './money/payments/payments-dev.module';
import { PaymentsModule } from './money/payments/payments.module';
import { PayoutAccountsModule } from './money/payout-accounts/payout-accounts.module';
import { PrinciplesModule } from './accounts/principles/principles.module';
import { RecommendationsModule } from './matching/recommendations/recommendations.module';
import { RetrospectivesModule } from './collab/retrospectives/retrospectives.module';
import { PrismaModule } from './core/prisma/prisma.module';
import { RealtimeModule } from './core/realtime/realtime.module';
import { SafetyModule } from './collab/safety/safety.module';
import { SettingsModule } from './accounts/settings/settings.module';
import { SettlementsModule } from './money/settlements/settlements.module';
import { PlaceLinksModule } from './matching/place-links/place-links.module';
import { StoreInsightsModule } from './matching/store-insights/store-insights.module';
import { StoresModule } from './accounts/stores/stores.module';
import { UploadsModule } from './core/uploads/uploads.module';
import { UsersModule } from './accounts/users/users.module';
import { WalletModule } from './money/wallet/wallet.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: loadEnv }),
    CommonModule,
    PrismaModule,
    AuthModule,
    AuthHooksModule,
    HealthModule,
    AppConfigModule,
    IntegrationsModule,
    JobsModule,
    KeepModule,
    NotificationsModule,
    // 인증 가드 다음에 도는 ConsentGuard가 여기서 등록된다. AuthModule보다 뒤에 두어야 한다.
    ConsentsModule,
    UsersModule,
    DevicesModule,
    AccountDeletionModule,
    UploadsModule,
    CreatorsModule,
    PrinciplesModule,
    RecommendationsModule,
    DiscoveryModule,
    FeedModule,
    StoresModule,
    SettingsModule,
    ContentDraftsModule,
    ApplicationsModule,
    InstagramModule,
    BlogImportModule,
    OffersModule,
    BidsModule,
    PaymentsModule,
    PayoutAccountsModule,
    SettlementsModule,
    CollaborationsApiModule,
    RetrospectivesModule,
    RealtimeModule,
    ConversationsModule,
    SafetyModule,
    StoreInsightsModule,
    PlaceLinksModule,
    WalletModule,
    OpsModule,
    PaymentsDevModule.register(process.env),
    // 관리자 웹 API. ADMIN_WEB_ENABLED=on일 때만 라우트가 생긴다(기본 꺼짐 → /admin 404).
    AdminModule.register(process.env),
  ],
})
export class AppModule {}
