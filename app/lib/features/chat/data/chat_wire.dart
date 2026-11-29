import 'package:cora_api/api.dart' as api;

import '../../collaboration/domain/collaboration.dart' show CollaborationKind;
import '../../offer_terms/data/offer_terms_from_wire.dart';
import '../domain/chat_repository.dart' show ReportReason, ReportTargetKind;
import '../domain/conversation.dart';
import '../domain/message.dart';
import '../domain/realtime_connection.dart' show ConversationUpdateReason;

// 서버의 대화 모델을 앱의 타입으로 바꾼다. 생성된 타입은 data 계층 밖으로 새지 않게 여기서 끊는다.
// 소켓이 밀어 주는 메시지도 같은 모양이라 같은 변환을 쓴다.

MessageKind messageKindFromWire(api.MessageKind kind) => switch (kind) {
  api.MessageKind.TEXT => MessageKind.text,
  api.MessageKind.CONTENT_CARD => MessageKind.contentCard,
  _ => MessageKind.system,
};

api.SendableMessageKind sendableKindToWire(MessageKind kind) =>
    kind == MessageKind.contentCard
    ? api.SendableMessageKind.CONTENT_CARD
    : api.SendableMessageKind.TEXT;

api.ReportTargetKind reportTargetKindToWire(ReportTargetKind kind) =>
    switch (kind) {
      ReportTargetKind.user => api.ReportTargetKind.USER,
      ReportTargetKind.conversation => api.ReportTargetKind.CONVERSATION,
    };

api.ReportReason reportReasonToWire(ReportReason reason) => switch (reason) {
  ReportReason.spam => api.ReportReason.SPAM,
  ReportReason.abuse => api.ReportReason.ABUSE,
  ReportReason.fraud => api.ReportReason.FRAUD,
  ReportReason.other => api.ReportReason.OTHER,
};

ChatMessage chatMessageFromWire(api.MessageModel m) => ChatMessage(
  id: m.id,
  seq: m.seq,
  // 상대 메시지와 안내 줄에는 앱이 만든 값이 없다. 서버가 정한 id가 같은 일을 한다.
  clientId: m.clientId ?? m.id,
  kind: messageKindFromWire(m.kind),
  mine: m.mine,
  text: m.text,
  card: m.card == null
      ? null
      : ContentCard(title: m.card!.title, photoUrl: m.card!.photoUrl),
  at: m.createdAt,
);

ConversationUpdateReason updateReasonFromWire(Object? reason) =>
    switch (reason) {
      'TERMS' => ConversationUpdateReason.terms,
      'CONTRACT' => ConversationUpdateReason.contract,
      'STATUS' => ConversationUpdateReason.status,
      'READ' => ConversationUpdateReason.read,
      _ => ConversationUpdateReason.unknown,
    };

ConversationStatus _status(api.ConversationStatus s) => switch (s) {
  api.ConversationStatus.REQUESTED => ConversationStatus.requested,
  api.ConversationStatus.OPEN => ConversationStatus.open,
  api.ConversationStatus.DECLINED => ConversationStatus.declined,
  _ => ConversationStatus.closed,
};

/// 목록에 둘 방인가. 서버는 통합 2 전까지 브랜드 협업 방과 메시지 요청 방(`REQUESTED`·`DECLINED`, 브랜드 캠페인에만
/// 붙는다)을 함께 내려 준다. 앱에는 브랜드 쪽이 없으니 가게 오퍼 방(제안 단계 방도 종류가 `STORE_OFFER`)의 열린 방과
/// 닫힌 방만 남긴다. 브랜드 종류 값은 이름으로 부르지 않는다(통합 2가 생성 클라이언트를 다시 만들어도 컴파일되게).
bool isListedConversation(api.ConversationSummaryModel m) =>
    m.kind == api.CollaborationKind.STORE_OFFER &&
    switch (_status(m.status)) {
      ConversationStatus.open || ConversationStatus.closed => true,
      ConversationStatus.requested || ConversationStatus.declined => false,
    };

ConversationLastMessage? _last(api.ConversationLastMessageModel? m) => m == null
    ? null
    : ConversationLastMessage(
        kind: messageKindFromWire(m.kind),
        preview: m.preview,
        at: m.at,
      );

ConversationSummary conversationSummaryFromWire(
  api.ConversationSummaryModel m,
) => ConversationSummary(
  id: m.id,
  counterpartName: m.counterpart.name,
  counterpartPhotoUrl: m.counterpart.photoUrl,
  contextLabel: m.contextLabel,
  lastMessage: _last(m.lastMessage),
  muted: m.muted,
  status: _status(m.status),
  unreadCount: m.unreadCount,
  stageLabel: m.stageLabel,
);

ConversationStage _stage(api.CollaborationStage s) => switch (s) {
  api.CollaborationStage.INQUIRY => ConversationStage.inquiry,
  api.CollaborationStage.MATCHED => ConversationStage.matched,
  api.CollaborationStage.NEGOTIATING => ConversationStage.negotiating,
  api.CollaborationStage.AGREED => ConversationStage.agreed,
  api.CollaborationStage.CONTRACTED => ConversationStage.contracted,
  api.CollaborationStage.GUIDED => ConversationStage.guided,
  api.CollaborationStage.REVIEWING => ConversationStage.reviewing,
  api.CollaborationStage.APPROVED => ConversationStage.approved,
  api.CollaborationStage.PUBLISHED => ConversationStage.published,
  api.CollaborationStage.SETTLED ||
  api.CollaborationStage.REFUNDED => ConversationStage.settled,
  api.CollaborationStage.DROPPED ||
  api.CollaborationStage.CANCELLED => ConversationStage.dropped,
  api.CollaborationStage.HALTED => ConversationStage.halted,
  _ => ConversationStage.other,
};

ConversationDetail conversationDetailFromWire(api.ConversationDetailModel m) =>
    ConversationDetail(
      id: m.id,
      collaborationId: m.collaborationId,
      kind: m.kind == api.CollaborationKind.STORE_OFFER
          ? CollaborationKind.storeOffer
          : CollaborationKind.brandContract,
      counterpartName: m.counterpart.name,
      counterpartPhotoUrl: m.counterpart.photoUrl,
      contextLabel: m.contextLabel,
      status: _status(m.status),
      myRole: m.myRole == api.CollaborationRole.COMMISSIONER
          ? ChatRole.commissioner
          : ChatRole.creator,
      // 협업이 없는 방(제안 단계 오퍼 방)은 단계가 없다.
      stage: m.stage == null ? ConversationStage.other : _stage(m.stage!),
      lastSeq: m.lastSeq,
      lastReadSeq: m.lastReadSeq,
      unreadCount: m.unreadCount,
      muted: m.muted,
      blockedByMe: m.blockedByMe,
      canSend: m.canSend,
      canSendContentCard: m.canSendContentCard,
      lastMessage: _last(m.lastMessage),
      storeTerms: m.storeTerms == null
          ? null
          : offerTermsFromWire(m.storeTerms!),
      offerId: m.offerId,
      offerHead: m.offerHead == null
          ? null
          : OfferHead(
              version: m.offerHead!.version,
              format: formatFromWire(m.offerHead!.format),
              pieces: m.offerHead!.pieces,
              maxCashBurden: m.offerHead!.maxCashBurden,
              myTurn: m.offerHead!.myTurn,
            ),
    );
