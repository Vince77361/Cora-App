import 'package:cora_api/api.dart' as api;

import '../../../core/network/api_error.dart';
import '../../offer_terms/data/offer_terms_from_wire.dart';
import '../../view_report/domain/view_report.dart';
import '../domain/collaboration.dart';
import '../domain/collaboration_repository.dart';

/// 생성된 API 클라이언트(`cora_api`)로 협업을 읽고 제출·취소한다. 생성된 타입은 이 파일 밖으로
/// 내보내지 않는다.
class ApiCollaborationRepository implements CollaborationRepository {
  ApiCollaborationRepository(api.ApiClient client)
    : _collaborations = api.CollaborationsApi(client),
      _submissions = api.SubmissionsApi(client),
      _delivery = api.DeliveryApi(client);

  final api.CollaborationsApi _collaborations;
  final api.SubmissionsApi _submissions;
  final api.DeliveryApi _delivery;

  @override
  Future<List<Collaboration>> fetchActive() =>
      _list(api.CollaborationScope.active);

  @override
  Future<List<Collaboration>> fetchDone() => _list(api.CollaborationScope.done);

  Future<List<Collaboration>> _list(api.CollaborationScope scope) =>
      _guard(() async {
        final rows = await _collaborations.listCollaborations(scope);
        if (rows == null) throw const CollaborationFailure();
        return [for (final m in rows) _fromModel(m)];
      });

  @override
  Future<Collaboration> fetch(String id) => _guard(() async {
    final m = await _collaborations.getCollaboration(id);
    if (m == null) throw const CollaborationFailure();
    return _fromModel(m);
  });

  @override
  Future<Collaboration> submitLink(String id, String url) => _guard(() async {
    final m = await _submissions.submitContentLink(
      id,
      api.SubmitContentDto(url: url),
    );
    if (m == null) throw const CollaborationFailure();
    return _fromModel(m);
  });

  @override
  Future<Collaboration> confirmDelivery(String id) => _guard(() async {
    final m = await _delivery.confirmDelivery(id);
    if (m == null) throw const CollaborationFailure();
    return _fromModel(m);
  });

  @override
  Future<Collaboration> disputeDelivery(
    String id,
    DeliveryDisputeReason reason, {
    String? note,
  }) => _guard(() async {
    final m = await _delivery.disputeDelivery(
      id,
      api.DisputeDeliveryDto(
        reason: switch (reason) {
          DeliveryDisputeReason.linkBroken =>
            api.DeliveryDisputeReason.LINK_BROKEN,
          DeliveryDisputeReason.notAsAgreed =>
            api.DeliveryDisputeReason.NOT_AS_AGREED,
          DeliveryDisputeReason.postRemoved =>
            api.DeliveryDisputeReason.POST_REMOVED,
          DeliveryDisputeReason.other => api.DeliveryDisputeReason.OTHER,
        },
        note: note,
      ),
    );
    if (m == null) throw const CollaborationFailure();
    return _fromModel(m);
  });

  @override
  Future<void> cancel(String id) => _guard(() async {
    await _collaborations.cancelCollaboration(id);
  });

  @override
  Future<void> requestCancel(String id) => _guard(() async {
    await _collaborations.requestCollaborationCancel(id);
  });

  @override
  Future<void> acceptCancel(String id, String requestId) => _guard(() async {
    await _collaborations.acceptCollaborationCancel(id, requestId);
  });

  /// 어떤 실패든 [CollaborationFailure] 하나로 모은다. 서버 문구는 4xx일 때만 담는다: 5xx 본문에는
  /// 내부 사정이 섞일 수 있어 화면에 보이지 않는다.
  static Future<T> _guard<T>(Future<T> Function() call) async {
    try {
      return await call();
    } on CollaborationFailure {
      rethrow;
    } catch (error) {
      final e = ApiError.from(error);
      final status = e.status;
      throw CollaborationFailure(
        conflict: e.isConflict,
        message: status != null && status >= 400 && status < 500
            ? e.message
            : null,
      );
    }
  }

  static Collaboration _fromModel(api.CollaborationModel m) => Collaboration(
    id: m.id,
    kind: m.kind == api.CollaborationKind.BRAND_CONTRACT
        ? CollaborationKind.brandContract
        : CollaborationKind.storeOffer,
    role: m.role == api.CollaborationRole.COMMISSIONER
        ? CollaborationRole.commissioner
        : CollaborationRole.creator,
    stage: switch (m.stage) {
      api.CollaborationStage.AWAITING_PAYMENT =>
        CollaborationStage.awaitingPayment,
      api.CollaborationStage.FUNDED => CollaborationStage.funded,
      api.CollaborationStage.COUNTING => CollaborationStage.counting,
      api.CollaborationStage.SETTLED => CollaborationStage.settled,
      api.CollaborationStage.REFUNDED => CollaborationStage.refunded,
      api.CollaborationStage.CANCELLED => CollaborationStage.cancelled,
      api.CollaborationStage.HALTED => CollaborationStage.halted,
      api.CollaborationStage.CONTRACTED => CollaborationStage.contracted,
      api.CollaborationStage.GUIDED => CollaborationStage.guided,
      api.CollaborationStage.REVIEWING => CollaborationStage.reviewing,
      api.CollaborationStage.APPROVED => CollaborationStage.approved,
      api.CollaborationStage.PUBLISHED => CollaborationStage.published,
      _ => CollaborationStage.other,
    },
    counterpartName: m.counterpart.name,
    counterpartPhotoUrl: m.counterpart.photoUrl,
    terms: m.terms == null
        ? null
        : offerTermsFromWire(
            _offerTermsOf(m.terms!),
          ).withDeliveryDueDate(deliveryDateFromWire(m.terms!.deliveryDueDate)),
    title: m.title,
    campaign: m.campaign == null
        ? null
        : CollaborationCampaign(
            id: m.campaign!.id,
            brandName: m.campaign!.brandName,
            headline: m.campaign!.headline,
          ),
    brandProgress: m.brandProgress == null
        ? null
        : BrandProgress(
            doneCount: m.brandProgress!.doneCount,
            current: m.brandProgress!.current,
            note: switch (m.brandProgress!.currentNote) {
              api.BrandProgressNote.WAITING_OTHER_CONFIRM =>
                BrandProgressNote.waitingOtherConfirm,
              api.BrandProgressNote.WAITING_CONTRACT =>
                BrandProgressNote.waitingContract,
              _ => null,
            },
          ),
    securedAmount: m.securedAmount,
    campaignBudgetLeft: m.campaignBudgetLeft == null
        ? null
        : CampaignBudgetLeft(
            left: m.campaignBudgetLeft!.left,
            over: m.campaignBudgetLeft!.over,
          ),
    nextAction: switch (m.nextAction) {
      api.CollaborationNextAction.RESPOND_TERMS =>
        CollaborationNextAction.respondTerms,
      api.CollaborationNextAction.SIGN_CONTRACT =>
        CollaborationNextAction.signContract,
      _ => null,
    },
    escrowAmount: m.escrowAmount,
    steps: [
      for (final s in m.steps)
        CollaborationStep(
          key: switch (s.key) {
            api.CollaborationStepKey.ACCEPTED => StepKey.accepted,
            api.CollaborationStepKey.PAID => StepKey.paid,
            api.CollaborationStepKey.VISIT => StepKey.visit,
            api.CollaborationStepKey.SUBMIT => StepKey.submit,
            _ => StepKey.settle,
          },
          state: switch (s.state) {
            api.CollaborationStepState.DONE => StepState.done,
            api.CollaborationStepState.NOW => StepState.now,
            _ => StepState.todo,
          },
          at: s.at,
        ),
    ],
    earnedSoFar: m.earnedSoFar,
    currentViews: m.currentViews,
    countingEndsAt: m.countingEndsAt,
    submitDueAt: m.submitDueAt,
    submittedUrl: m.submittedUrl,
    canCancel: m.canCancel,
    canRequestCancel: m.canRequestCancel,
    canWriteRetrospective: m.canWriteRetrospective,
    hasMyRetrospective: m.hasMyRetrospective,
    cancelRequest: m.cancelRequest == null
        ? null
        : CancelRequest(
            id: m.cancelRequest!.id,
            expiresAt: m.cancelRequest!.expiresAt,
            requestedByMe: m.cancelRequest!.requestedByMe,
          ),
    payoutStatus: switch (m.payoutStatus) {
      api.PayoutStatus.NEEDS_ACCOUNT => PayoutStatus.needsAccount,
      api.PayoutStatus.PENDING => PayoutStatus.pending,
      api.PayoutStatus.DONE => PayoutStatus.done,
      api.PayoutStatus.FAILED => PayoutStatus.failed,
      _ => PayoutStatus.none,
    },
    payoutScheduledFor: m.payoutScheduledFor,
    settlement: m.settlement == null
        ? null
        : CollaborationSettlement(
            finalViews: m.settlement!.finalViews,
            payoutAmount: m.settlement!.payoutAmount,
            refundAmount: m.settlement!.refundAmount,
          ),
    expectedRefund: m.expectedRefund,
    delivery: m.delivery == null ? null : _deliveryOf(m.delivery!),
    // 브랜드 계약은 가게가 없다(null). 그때는 예약 안내가 없다.
    reservationRequired: m.store?.reservationRequired ?? false,
    conversationId: m.conversationId,
    viewReportStatus: switch (m.viewReportStatus) {
      api.CollaborationViewReportStatus.COUNTING => ViewReportStatus.counting,
      api.CollaborationViewReportStatus.UNCONFIRMED =>
        ViewReportStatus.unconfirmed,
      api.CollaborationViewReportStatus.CONFIRMED => ViewReportStatus.confirmed,
      api.CollaborationViewReportStatus.DISPUTED => ViewReportStatus.disputed,
      _ => null,
    },
  );
}

/// 납품 확인 행. `confirmDueAt`은 항상 있다.
Delivery _deliveryOf(api.CollaborationDeliveryModel d) => Delivery(
  status: switch (d.status) {
    api.DeliveryStatus.CONFIRMED => DeliveryStatus.confirmed,
    api.DeliveryStatus.DISPUTED => DeliveryStatus.disputed,
    _ => DeliveryStatus.pending,
  },
  confirmDueAt: d.confirmDueAt,
  confirmedAt: d.confirmedAt,
  confirmedBy: switch (d.confirmedBy) {
    api.DeliveryConfirmedBy.COMMISSIONER => DeliveryConfirmedBy.commissioner,
    api.DeliveryConfirmedBy.AUTO => DeliveryConfirmedBy.auto,
    api.DeliveryConfirmedBy.OPERATOR => DeliveryConfirmedBy.operator,
    _ => null,
  },
);

/// 협업의 조건은 오퍼 조건에 합의한 납품일(deliveryDueDate)이 더해진 모양이다. 공통 변환(offerTermsFromWire)에
/// 넘기려고 오퍼 조건 필드만 옮기고, 납품일은 부르는 쪽이 따로 읽어 얹는다.
api.OfferTermsModel _offerTermsOf(api.CollaborationTermsModel t) =>
    api.OfferTermsModel(
      format: t.format,
      pieces: t.pieces,
      voucherName: t.voucherName,
      voucherValue: t.voucherValue,
      voucherPeople: t.voucherPeople,
      fixedCash: t.fixedCash,
      viewRatePerThousand: t.viewRatePerThousand,
      perViewCap: t.perViewCap,
      usageRights: t.usageRights,
      maxCashBurden: t.maxCashBurden,
      settlementMethod: t.settlementMethod,
    );
