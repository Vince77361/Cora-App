import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AdminModule } from './admin/admin.module';
import { AppConfigModule } from './app-config/app-config.module';
import { ApplicationsModule } from './applications/applications.module';
import { AuthModule } from './auth/auth.module';
import { BrandsModule } from './brands/brands.module';
import { CampaignsModule } from './campaigns/campaigns.module';
import { CollaborationsApiModule } from './collaborations/collaborations-api.module';
import { CommonModule } from './common/common.module';
import { ContractsModule } from './contracts/contracts.module';
import { ConversationsModule } from './conversations/conversations.module';
import { ContentDraftsModule } from './content-drafts/content-drafts.module';
import { CreatorsModule } from './creators/creators.module';
import { DiscoveryModule } from './discovery/discovery.module';
import { loadEnv } from './config/env';
import { HealthModule } from './health/health.module';
import { BlogImportModule } from './blog-import/blog-import.module';
import { InstagramModule } from './instagram/instagram.module';
import { IntegrationsModule } from './integrations/integrations.module';
import { JobsModule } from './jobs/jobs.module';
import { KeepModule } from './keep/keep.module';
import { NotificationsModule } from './notifications/notifications.module';
import { OffersModule } from './offers/offers.module';
import { OpsModule } from './ops/ops.module';
import { PaymentsDevModule } from './payments/payments-dev.module';
import { PaymentsModule } from './payments/payments.module';
import { PayoutAccountsModule } from './payout-accounts/payout-accounts.module';
import { PrinciplesModule } from './principles/principles.module';
import { ProductionModule } from './production/production.module';
import { RecommendationsModule } from './recommendations/recommendations.module';
import { RetrospectivesModule } from './retrospectives/retrospectives.module';
import { PrismaModule } from './prisma/prisma.module';
import { RealtimeModule } from './realtime/realtime.module';
import { SafetyModule } from './safety/safety.module';
import { SettlementsModule } from './settlements/settlements.module';
import { StoreInsightsModule } from './store-insights/store-insights.module';
import { StoresModule } from './stores/stores.module';
import { TermsApiModule } from './terms/terms-api.module';
import { UploadsModule } from './uploads/uploads.module';
import { UsersModule } from './users/users.module';
import { WalletModule } from './wallet/wallet.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: loadEnv }),
    CommonModule,
    PrismaModule,
    AuthModule,
    HealthModule,
    AppConfigModule,
    IntegrationsModule,
    JobsModule,
    KeepModule,
    NotificationsModule,
    UsersModule,
    UploadsModule,
    CreatorsModule,
    PrinciplesModule,
    BrandsModule,
    CampaignsModule,
    RecommendationsModule,
    DiscoveryModule,
    StoresModule,
    TermsApiModule,
    ContentDraftsModule,
    ApplicationsModule,
    InstagramModule,
    BlogImportModule,
    OffersModule,
    PaymentsModule,
    PayoutAccountsModule,
    SettlementsModule,
    CollaborationsApiModule,
    ContractsModule,
    ProductionModule,
    RetrospectivesModule,
    RealtimeModule,
    ConversationsModule,
    SafetyModule,
    StoreInsightsModule,
    WalletModule,
    OpsModule,
    PaymentsDevModule.register(process.env),
    // 관리자 웹 API. ADMIN_WEB_ENABLED=on일 때만 라우트가 생긴다(기본 꺼짐 → /admin 404).
    AdminModule.register(process.env),
  ],
})
export class AppModule {}
