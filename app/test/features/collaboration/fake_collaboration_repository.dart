import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/collaboration/domain/collaboration_repository.dart';
import 'package:cora/features/offer_terms/domain/offer_terms.dart';
import 'package:cora/features/view_report/domain/view_report.dart';

/// 캔버스 A7의 단계 다섯 개. 기본은 오퍼 수락과 가게 결제가 끝나고 방문·촬영이 지금 단계다.
List<CollaborationStep> stepsAt(StepKey now, {DateTime? acceptedAt}) {
  final order = StepKey.values;
  return [
    for (final key in order)
      CollaborationStep(
        key: key,
        state: key.index < now.index
            ? StepState.done
            : key == now
            ? StepState.now
            : StepState.todo,
        at: key == StepKey.accepted ? acceptedAt : null,
      ),
  ];
}

/// 납품 확인 행. 기본은 12월 3일 09시(한국)에 자동 확인되는 확인 대기다.
Delivery delivery({
  DeliveryStatus status = DeliveryStatus.pending,
  DateTime? confirmDueAt,
  DateTime? confirmedAt,
  DeliveryConfirmedBy? confirmedBy,
}) => Delivery(
  status: status,
  confirmDueAt: confirmDueAt ?? DateTime.utc(2026, 12, 3),
  confirmedAt: confirmedAt,
  confirmedBy: confirmedBy,
);

const _bothTerms = OfferTerms(
  format: ContentFormat.reels,
  reward: Reward(
    voucher: Voucher(name: '2인 식사권', value: 40000),
    viewPay: ViewPay(ratePerThousand: 2000, cap: 100000),
  ),
);

/// 캔버스 A7의 견본 협업: 한그릇 라멘, 보관 100,000원 + 2인 식사권, 방문·촬영 단계, 11월 23일까지 제출.
Collaboration collaboration({
  CollaborationKind kind = CollaborationKind.storeOffer,
  String id = 'c0ffee11-aaaa-bbbb-cccc-000000000001',
  String storeName = '한그릇 라멘',
  CollaborationRole role = CollaborationRole.creator,
  CollaborationStage stage = CollaborationStage.funded,
  OfferTerms terms = _bothTerms,
  int? escrowAmount,
  StepKey? now,
  List<CollaborationStep>? steps,
  int? earnedSoFar,
  int? currentViews,
  DateTime? countingEndsAt,
  DateTime? submitDueAt,
  String? submittedUrl,
  bool canCancel = false,
  bool canRequestCancel = false,
  CancelRequest? cancelRequest,
  int? expectedRefund,
  PayoutStatus payoutStatus = PayoutStatus.none,
  DateTime? payoutScheduledFor,
  CollaborationSettlement? settlement,
  ViewReportStatus? viewReportStatus,
  String? counterpartPhotoUrl,
  String? title,
  CollaborationCampaign? campaign,
  BrandProgress? brandProgress,
  int? securedAmount,
  CampaignBudgetLeft? campaignBudgetLeft,
  CollaborationNextAction? nextAction,
  String? conversationId,
  bool canWriteRetrospective = false,
  bool hasMyRetrospective = false,
  Delivery? delivery,
  bool reservationRequired = false,
}) => Collaboration(
  id: id,
  kind: kind,
  counterpartPhotoUrl: counterpartPhotoUrl,
  title: title,
  campaign: campaign,
  brandProgress: brandProgress,
  securedAmount: securedAmount,
  campaignBudgetLeft: campaignBudgetLeft,
  nextAction: nextAction,
  role: role,
  stage: stage,
  counterpartName: storeName,
  // 브랜드 계약은 조건 사본이 없다.
  terms: kind == CollaborationKind.brandContract ? null : terms,
  // 서버처럼: 결제 전과 식사권만 있는 협업은 보관액이 0이다.
  escrowAmount:
      escrowAmount ??
      (stage == CollaborationStage.awaitingPayment ||
              kind == CollaborationKind.brandContract ||
              terms.reward.maxCashBurden == 0
          ? 0
          : 100000),
  steps:
      steps ??
      stepsAt(now ?? StepKey.visit, acceptedAt: DateTime.utc(2026, 11, 10, 3)),
  earnedSoFar: earnedSoFar,
  currentViews: currentViews,
  countingEndsAt: countingEndsAt,
  submitDueAt: submitDueAt ?? DateTime.utc(2026, 11, 23, 3),
  submittedUrl: submittedUrl,
  canCancel: canCancel,
  canRequestCancel: canRequestCancel,
  cancelRequest: cancelRequest,
  expectedRefund: expectedRefund,
  payoutStatus: payoutStatus,
  payoutScheduledFor: payoutScheduledFor,
  settlement: settlement,
  viewReportStatus: viewReportStatus,
  conversationId: conversationId,
  canWriteRetrospective: canWriteRetrospective,
  hasMyRetrospective: hasMyRetrospective,
  delivery: delivery,
  reservationRequired: reservationRequired,
);

/// [c]의 납품 확인 행과 단계를 바꾼 사본(서버가 확인·이의 뒤 돌려주는 모양을 흉내 낸다).
Collaboration withDelivery(
  Collaboration c,
  Delivery? delivery, {
  CollaborationStage? stage,
}) => Collaboration(
  id: c.id,
  kind: c.kind,
  role: c.role,
  stage: stage ?? c.stage,
  counterpartName: c.counterpartName,
  terms: c.terms,
  escrowAmount: c.escrowAmount,
  steps: c.steps,
  earnedSoFar: c.earnedSoFar,
  currentViews: c.currentViews,
  countingEndsAt: c.countingEndsAt,
  submitDueAt: c.submitDueAt,
  submittedUrl: c.submittedUrl,
  canCancel: c.canCancel,
  canRequestCancel: c.canRequestCancel,
  cancelRequest: c.cancelRequest,
  payoutStatus: c.payoutStatus,
  payoutScheduledFor: c.payoutScheduledFor,
  settlement: c.settlement,
  expectedRefund: c.expectedRefund,
  viewReportStatus: c.viewReportStatus,
  delivery: delivery,
);

/// 사장님이 취소를 요청한 뒤의 협업(서버처럼 요청이 생기고 다시 요청할 수 없다).
Collaboration withOwnerCancelRequest(Collaboration c) => Collaboration(
  id: c.id,
  kind: c.kind,
  role: c.role,
  stage: c.stage,
  counterpartName: c.counterpartName,
  terms: c.terms,
  escrowAmount: c.escrowAmount,
  steps: c.steps,
  earnedSoFar: c.earnedSoFar,
  currentViews: c.currentViews,
  countingEndsAt: c.countingEndsAt,
  submitDueAt: c.submitDueAt,
  submittedUrl: c.submittedUrl,
  canCancel: c.canCancel,
  canRequestCancel: false,
  cancelRequest: CancelRequest(
    id: 'req-1',
    expiresAt: DateTime.utc(2026, 11, 14, 12),
    requestedByMe: true,
  ),
  payoutStatus: c.payoutStatus,
  payoutScheduledFor: c.payoutScheduledFor,
  settlement: c.settlement,
  expectedRefund: c.expectedRefund,
  viewReportStatus: c.viewReportStatus,
  delivery: c.delivery,
);

/// 손으로 쓴 가짜 협업 저장소. 제출·취소·동의를 받으면 목록과 상세를 서버처럼 바꾼다.
class FakeCollaborationRepository implements CollaborationRepository {
  FakeCollaborationRepository({
    List<Collaboration>? active,
    List<Collaboration>? done,
  }) : active = active ?? [],
       done = done ?? [];

  List<Collaboration> active;
  List<Collaboration> done;

  bool failFetch = false;

  /// 설정하면 제출·취소·동의가 이 오류로 실패한다.
  CollaborationFailure? failAction;

  /// 제출이 성공하면 돌려줄 협업(없으면 집계 중 협업을 만든다).
  Collaboration? afterSubmit;

  int fetchActiveCalls = 0;
  final submitted = <({String id, String url})>[];
  final cancelled = <String>[];
  final cancelRequested = <String>[];
  final acceptedCancels = <({String id, String requestId})>[];
  final confirmedDeliveries = <String>[];
  final disputedDeliveries =
      <({String id, DeliveryDisputeReason reason, String? note})>[];

  Collaboration _find(String id) =>
      [...active, ...done].firstWhere((c) => c.id == id);

  @override
  Future<List<Collaboration>> fetchActive() async {
    fetchActiveCalls++;
    if (failFetch) throw const CollaborationFailure();
    return List.of(active);
  }

  @override
  Future<List<Collaboration>> fetchDone() async {
    if (failFetch) throw const CollaborationFailure();
    return List.of(done);
  }

  @override
  Future<Collaboration> fetch(String id) async {
    if (failFetch) throw const CollaborationFailure();
    return _find(id);
  }

  @override
  Future<Collaboration> submitLink(String id, String url) async {
    final error = failAction;
    if (error != null) throw error;
    submitted.add((id: id, url: url));
    final next =
        afterSubmit ??
        collaboration(
          id: id,
          stage: CollaborationStage.counting,
          now: StepKey.settle,
          submittedUrl: url,
          earnedSoFar: 0,
          currentViews: 0,
          countingEndsAt: DateTime.utc(2026, 11, 18, 12),
        );
    active = [for (final c in active) c.id == id ? next : c];
    return next;
  }

  @override
  Future<void> cancel(String id) async {
    final error = failAction;
    if (error != null) throw error;
    cancelled.add(id);
    active = active.where((c) => c.id != id).toList();
  }

  @override
  Future<void> requestCancel(String id) async {
    final error = failAction;
    if (error != null) throw error;
    cancelRequested.add(id);
    final next = withOwnerCancelRequest(_find(id));
    active = [for (final c in active) c.id == id ? next : c];
  }

  @override
  Future<void> acceptCancel(String id, String requestId) async {
    final error = failAction;
    if (error != null) throw error;
    acceptedCancels.add((id: id, requestId: requestId));
    active = active.where((c) => c.id != id).toList();
  }

  @override
  Future<Collaboration> confirmDelivery(String id) async {
    final error = failAction;
    if (error != null) throw error;
    confirmedDeliveries.add(id);
    final next = withDelivery(
      _find(id),
      delivery(
        status: DeliveryStatus.confirmed,
        confirmedAt: DateTime.utc(2026, 12, 1, 3),
        confirmedBy: DeliveryConfirmedBy.commissioner,
      ),
    );
    active = [for (final c in active) c.id == id ? next : c];
    return next;
  }

  @override
  Future<Collaboration> disputeDelivery(
    String id,
    DeliveryDisputeReason reason, {
    String? note,
  }) async {
    final error = failAction;
    if (error != null) throw error;
    disputedDeliveries.add((id: id, reason: reason, note: note));
    final next = withDelivery(
      _find(id),
      delivery(status: DeliveryStatus.disputed),
      stage: CollaborationStage.halted,
    );
    active = [for (final c in active) c.id == id ? next : c];
    return next;
  }
}
