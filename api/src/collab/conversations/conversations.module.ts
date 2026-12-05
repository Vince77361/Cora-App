import { Module } from '@nestjs/common';
import { CollaborationsModule } from '../collaborations/collaborations.module';
import { CreatorsModule } from '../../accounts/creators/creators.module';
import { IntegrationsModule } from '../../core/integrations/integrations.module';
import { NotificationsModule } from '../../core/notifications/notifications.module';
import { RealtimeModule } from '../../core/realtime/realtime.module';
import { StoresModule } from '../../accounts/stores/stores.module';
import { ConversationsController } from './conversations.controller';
import { ConversationsDeletionParticipant } from './conversations-deletion.participant';
import { ConversationsRepository } from './conversations.repository';
import { ConversationsService } from './conversations.service';
import { MessageEvents } from './message-events';
import { MessageNotifier } from './message-notifier';

// 대화방과 메시지. 오퍼(보내기·수락)가 이 모듈의 ConversationsService로 방을 열고,
// 이 모듈은 오퍼를 import하지 않아 순환이 없다.
@Module({
  imports: [
    CollaborationsModule,
    CreatorsModule,
    StoresModule,
    IntegrationsModule,
    NotificationsModule,
    RealtimeModule,
  ],
  controllers: [ConversationsController],
  providers: [
    ConversationsService,
    ConversationsRepository,
    MessageEvents,
    MessageNotifier,
    ConversationsDeletionParticipant,
  ],
  // MessageNotifier가 MessageEvents를 구독해 실시간 전달과 푸시를 맡는다.
  exports: [ConversationsService, MessageEvents],
})
export class ConversationsModule {}
