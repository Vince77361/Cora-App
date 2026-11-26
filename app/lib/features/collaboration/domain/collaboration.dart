import '../../offer_terms/domain/offer_terms.dart';
import '../../view_report/domain/view_report.dart';

/// 협업의 단계. 가게 오퍼가 지나는 단계와 브랜드 계약의 제작 단계(계약 체결 뒤)에 이름을 두고, 그 밖(계약 전의
/// 문의·매칭·협의, 중도 포기)은 [other]로 묶는다. [contracted]부터 [published]까지는 브랜드 계약만 지난다.
enum CollaborationStage {
  awaitingPayment,
  funded,
  counting,
  settled,
  refunded,
  cancelled,
  halted,
  contracted,
  guided,
  reviewing,
  approved,
  published,
  other,
}

/// 협업의 종류. 가게 오퍼 화면은 [storeOffer]만 그리고, 브랜드 계약은 조건 판본이 조건을 담는다.
enum CollaborationKind { storeOffer, brandContract }

/// 브랜드 계약에서 지금 내가 할 일(07의 `지금 할 일`). 서버가 단계와 내 차례로 정해 준다.
/// [respondTerms]는 최신 조건 판본을 아직 확인하지 않음, [signContract]는 양쪽이 합의해 계약할 차례다.
enum CollaborationNextAction { respondTerms, signContract }

/// 브랜드 계약 진행에서 지금 단계 줄 아래에 붙는 보조 글의 종류.
enum BrandProgressNote { waitingOtherConfirm, waitingContract }

/// 브랜드 계약의 여섯 단계 진행(07). [doneCount]는 끝난 단계 수(0~6)이고 [current]는 지금 하는 단계(1~6,
/// 모두 끝났으면 null)다.
class BrandProgress {
  const BrandProgress({required this.doneCount, this.current, this.note});

  final int doneCount;
  final int? current;
  final BrandProgressNote? note;
}

/// 브랜드 계약이 나온 캠페인.
class CollaborationCampaign {
  const CollaborationCampaign({
    required this.id,
    required this.brandName,
    required this.headline,
  });

  final String id;
  final String brandName;
  final String headline;
}

/// 남은 캠페인 예산. [left]는 0에서 멈추고 [over]는 확보액이 예산을 넘은 금액이다(넘지 않았으면 0).
class CampaignBudgetLeft {
  const CampaignBudgetLeft({required this.left, required this.over});

  final int left;
  final int over;
}

/// 내가 이 협업에서 맡은 쪽. A7은 크리에이터 화면이다.
enum CollaborationRole { commissioner, creator }

/// 진행 단계 다섯 개. 서버가 항상 이 순서로 보낸다.
enum StepKey { accepted, paid, visit, submit, settle }

enum StepState { done, now, todo }

/// 지급 상태. 계좌가 없으면 [needsAccount], 계좌가 있고 송금을 기다리면 [pending].
enum PayoutStatus { none, needsAccount, pending, done, failed }

class CollaborationStep {
  const CollaborationStep({required this.key, required this.state, this.at});

  final StepKey key;
  final StepState state;

  /// 그 단계가 끝난 시각. 기록이 없는 단계(방문·촬영)와 끝나지 않은 단계는 null.
  final DateTime? at;
}

/// 사장님이 보낸 취소 요청. 크리에이터에게는 `requestedByMe`가 false다.
class CancelRequest {
  const CancelRequest({
    required this.id,
    required this.expiresAt,
    required this.requestedByMe,
  });

  final String id;
  final DateTime expiresAt;
  final bool requestedByMe;
}

/// 정산 결과. 확인 완료 뒤에만 있다: 조회수 수당이 있는 협업은 자료가 확인되기 전에 정산 결과가 없다
/// (0원도, 지급 완료도 아니다). 조회수를 읽지 못해 멈춘 협업도 없다.
class CollaborationSettlement {
  const CollaborationSettlement({
    required this.finalViews,
    required this.payoutAmount,
    required this.refundAmount,
  });

  final int? finalViews;
  final int payoutAmount;
  final int refundAmount;
}

/// 납품 확인의 상태. 협업 단계(`stage`)와 따로 가는 하위 상태라서(링크를 낸 뒤에도 단계는 집계 중) 단계 막대는
/// 다섯 칸 그대로고, 이 값이 제출 단계 아래 글과 사장님의 확인 상자를 정한다.
enum DeliveryStatus { pending, confirmed, disputed }

/// 납품을 확인한 쪽. 사장님이 눌렀거나, 기한이 지나 자동으로 확인됐거나, 운영팀이 확인했다.
enum DeliveryConfirmedBy { commissioner, auto, operator }

/// 사장님이 `문제가 있어요`에서 고르는 이의 사유.
enum DeliveryDisputeReason { linkBroken, notAsAgreed, postRemoved, other }

/// 가게 오퍼가 링크 제출 뒤에 거치는 납품 확인. 브랜드 계약과, 확인 행이 생기기 전에 제출한 협업은 없다(null).
class Delivery {
  const Delivery({
    required this.status,
    required this.confirmDueAt,
    this.confirmedAt,
    this.confirmedBy,
  });

  final DeliveryStatus status;

  /// 이 시각까지 사장님이 확인하지 않으면 자동으로 확인된다.
  final DateTime confirmDueAt;
  final DateTime? confirmedAt;
  final DeliveryConfirmedBy? confirmedBy;
}

/// 서버의 `CollaborationModel`과 같은 항목. 서버가 계산한 값을 그대로 담고 앱은 다시 계산하지 않는다.
class Collaboration {
  const Collaboration({
    required this.id,
    required this.role,
    required this.stage,
    required this.counterpartName,
    required this.terms,
    required this.escrowAmount,
    required this.steps,
    this.kind = CollaborationKind.storeOffer,
    this.counterpartPhotoUrl,
    this.title,
    this.campaign,
    this.brandProgress,
    this.securedAmount,
    this.campaignBudgetLeft,
    this.nextAction,
    this.earnedSoFar,
    this.currentViews,
    this.countingEndsAt,
    this.submitDueAt,
    this.submittedUrl,
    this.canCancel = false,
    this.canRequestCancel = false,
    this.cancelRequest,
    this.payoutStatus = PayoutStatus.none,
    this.payoutScheduledFor,
    this.settlement,
    this.expectedRefund,
    this.viewReportStatus,
    this.conversationId,
    this.canWriteRetrospective = false,
    this.hasMyRetrospective = false,
    this.delivery,
    this.reservationRequired = false,
  });

  final String id;
  final CollaborationKind kind;
  final CollaborationRole role;
  final CollaborationStage stage;

  /// 크리에이터에게는 가게 이름, 사장님에게는 크리에이터의 활동 이름.
  final String counterpartName;
  final String? counterpartPhotoUrl;

  /// 수락할 때의 조건 사본. 가게 오퍼에만 있고 브랜드 계약은 null이다.
  final OfferTerms? terms;

  /// 브랜드 계약만: 최신 조건 판본의 제목. 판본이 없으면 null.
  final String? title;

  /// 브랜드 계약만: 이 협업이 나온 캠페인. 읽을 수 없으면 null.
  final CollaborationCampaign? campaign;

  /// 브랜드 계약만: 여섯 단계 진행. 진행 표에 없는 단계(문의, 중도 포기)면 null.
  final BrandProgress? brandProgress;

  /// 브랜드 계약만: 이번 협업의 확보액(원) = 최신 판본의 최대 현금 부담. 크리에이터에게도 내려온다.
  final int? securedAmount;

  /// 브랜드 계약만: 남은 캠페인 예산. 그 캠페인의 브랜드에게만 채워지고 크리에이터에게는 null이다.
  final CampaignBudgetLeft? campaignBudgetLeft;

  /// 브랜드 계약만: 지금 내가 할 일. 없으면 null.
  final CollaborationNextAction? nextAction;

  /// 가게 오퍼 화면이 읽는 조건. 브랜드 계약에는 없으므로 그 화면에 브랜드 협업이 들어오면 바로 드러나게 던진다.
  OfferTerms get offerTerms =>
      terms ?? (throw StateError('가게 오퍼가 아닌 협업이에요: $id'));

  bool get isStoreOffer => kind == CollaborationKind.storeOffer;

  /// 브랜드 계약이 체결됐다(`CONTRACTED` 이후). 멈춘 협업은 계약 뒤에만 생기므로 포함한다. 가게 오퍼는 늘 false다.
  bool get contractConcluded =>
      kind == CollaborationKind.brandContract &&
      switch (stage) {
        CollaborationStage.contracted ||
        CollaborationStage.guided ||
        CollaborationStage.reviewing ||
        CollaborationStage.approved ||
        CollaborationStage.published ||
        CollaborationStage.settled ||
        CollaborationStage.halted => true,
        _ => false,
      };

  /// Cora가 보관하는 금액(원). 식사권만 있는 협업은 0이다.
  final int escrowAmount;
  final List<CollaborationStep> steps;

  /// 집계 중에 크리에이터에게만 오는 지금까지 번 금액.
  final int? earnedSoFar;
  final int? currentViews;
  final DateTime? countingEndsAt;
  final DateTime? submitDueAt;
  final String? submittedUrl;
  final bool canCancel;
  final bool canRequestCancel;
  final CancelRequest? cancelRequest;
  final PayoutStatus payoutStatus;

  /// 계좌가 있고 송금을 기다릴 때 지급 예정일.
  final DateTime? payoutScheduledFor;
  final CollaborationSettlement? settlement;
  final int? expectedRefund;

  /// 조회 자료 확인(F4)의 단계. null이면 확인할 자료가 없다(조회수 수당이 없거나 링크를 내기 전이거나 끝난
  /// 협업). 값이 있으면 A7·사장님 진행 화면에 `조회 자료와 보상 계산 확인` 줄이 보인다.
  final ViewReportStatus? viewReportStatus;

  /// 이 협업의 대화방 번호. 방이 없으면 null. 실시간 알림이 어느 협업의 것인지 가릴 때 쓴다.
  final String? conversationId;

  /// 정산이 끝나 내가 회고(15)를 남길 수 있다. 서버가 요청한 사람 기준으로 계산한다. 서버 값을 채우는 매핑이 생기기
  /// 전에는 늘 false라서 `회고 남기기`가 보이지 않는다.
  final bool canWriteRetrospective;

  /// 내가 이미 이 협업의 회고를 남겼다(`회고 고치기`). 상대의 회고는 알 수 없다.
  final bool hasMyRetrospective;

  /// 납품 확인. 가게 오퍼가 링크를 낸 뒤에만 있고, 그 밖에는 null이다.
  final Delivery? delivery;

  /// 가게 오퍼만: 예약이 필요한 가게다. A7 `방문하고 촬영하기` 아래에 예약 안내를 보인다(R17). 브랜드 계약은
  /// 가게가 없어 늘 false다.
  final bool reservationRequired;

  /// 사장님 확인을 기다리는 중이다(링크는 냈고 확인도 이의도 아직).
  bool get awaitsDeliveryConfirmation =>
      delivery?.status == DeliveryStatus.pending;

  /// 납품 이의로 운영팀이 확인하는 중이다. 협업은 멈춘 상태(`halted`)다.
  bool get deliveryDisputed => delivery?.status == DeliveryStatus.disputed;

  /// 협업 번호의 앞 8자리. 식사권 화면과 문의 메일 제목에 쓴다.
  String get shortId => id.length <= 8 ? id : id.substring(0, 8);

  bool get hasVoucher => terms?.reward.voucher != null;

  /// 조건에 조회수당 지급이 있다. 결제 전에도 참이다(보관액 `escrowAmount`는 결제 전에 0이다).
  bool get hasPerView => terms?.reward.viewPay != null;

  /// 돈이 지금 실제로 보관돼 있다(결제 뒤이고 조회수당 지급이 있는 협업). 조건이 아니라 서버가 준
  /// `escrowAmount`로 따진다: 결제 전과 식사권만 있는 협업은 0이다.
  bool get hasEscrow => escrowAmount > 0;

  /// 집계 기간이 끝났지만 자료가 아직 확인되지 않았다(계산이 나왔거나 이의가 걸렸다). 협업 단계는 그대로
  /// 집계 중이다: 돈은 보관 중이고 정산 결과는 아직 없다.
  bool get awaitsReportConfirmation =>
      stage == CollaborationStage.counting &&
      (viewReportStatus == ViewReportStatus.unconfirmed ||
          viewReportStatus == ViewReportStatus.disputed);

  CollaborationStep? step(StepKey key) {
    for (final s in steps) {
      if (s.key == key) return s;
    }
    return null;
  }

  /// 지금 하는 단계(NOW). 끝난 협업에는 없다.
  StepKey? get currentStep {
    for (final s in steps) {
      if (s.state == StepState.now) return s.key;
    }
    return null;
  }
}
