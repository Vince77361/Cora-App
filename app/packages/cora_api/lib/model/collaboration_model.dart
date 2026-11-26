//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class CollaborationModel {
  /// Returns a new [CollaborationModel] instance.
  CollaborationModel({
    required this.brandProgress,
    required this.campaign,
    required this.campaignBudgetLeft,
    required this.canCancel,
    required this.canRequestCancel,
    required this.canWriteRetrospective,
    required this.cancelRequest,
    required this.contractStatus,
    required this.conversationId,
    required this.counterpart,
    required this.countingEndsAt,
    required this.currentViews,
    required this.delivery,
    required this.earnedSoFar,
    required this.escrowAmount,
    required this.expectedRefund,
    required this.extraRevisionsAllowed,
    required this.guideShared,
    required this.hasMyRetrospective,
    required this.id,
    required this.kind,
    required this.latestDraftVersion,
    required this.nextAction,
    required this.payoutScheduledFor,
    required this.payoutStatus,
    required this.role,
    required this.securedAmount,
    required this.settlement,
    required this.stage,
    this.steps = const [],
    required this.store,
    required this.submitDueAt,
    required this.submittedUrl,
    required this.terms,
    required this.title,
    required this.viewReportStatus,
  });

  /// 브랜드 계약의 여섯 단계 진행. 멈춘 협업은 멈추기 전 단계로 읽는다. 가게 오퍼이거나 진행 표에 없는 단계(INQUIRY, DROPPED)면 null.
  BrandProgressModel? brandProgress;

  /// 브랜드 계약이 나온 캠페인. 가게 오퍼이거나 캠페인을 읽을 수 없으면 null.
  CollaborationCampaignModel? campaign;

  /// 남은 캠페인 예산. 그 캠페인의 브랜드에게만 채우고 크리에이터와 가게 오퍼에는 null.
  CampaignBudgetLeftModel? campaignBudgetLeft;

  /// 크리에이터가 지금 협업을 그만둘 수 있으면 true(링크를 제출하기 전).
  bool canCancel;

  /// 사장님이 지금 취소 요청을 보낼 수 있으면 true.
  bool canRequestCancel;

  /// 지금 내가 회고를 남기거나 고칠 수 있다(정산이 끝난 협업). 나만 보는 회고라 상대의 값은 어디에도 없다.
  bool canWriteRetrospective;

  /// 답을 기다리는 취소 요청.
  CancelRequestModel? cancelRequest;

  /// NONE: 계약 동의 전, AWAITING_BRAND: 크리에이터가 동의해 브랜드 결제 대기, CONCLUDED: 체결.
  ContractProgress contractStatus;

  /// 이 협업의 대화방. 방이 없으면 null.
  String? conversationId;

  CollaborationCounterpartModel counterpart;

  /// 조회수 집계가 끝나는 시각(제출 뒤 7일). 브랜드 계약은 지급 조건(7·14일)이고, 성과 추가가 없으면 지급 시각이다.
  DateTime? countingEndsAt;

  /// 가장 최근에 읽은 조회수. 아직 읽은 값이 없으면 null.
  int? currentViews;

  /// 납품 확인 상태. 링크를 제출한 가게 오퍼에만 있다. 브랜드 계약이거나, 이 기능 전에 제출했거나, 제출 전이면 null.
  CollaborationDeliveryModel? delivery;

  /// 지금까지 받을 금액(원). 집계 중일 때 크리에이터에게만 숫자다.
  int? earnedSoFar;

  /// 결제할 때 에스크로에 맡긴 금액(원). 협업이 끝날 때까지 그대로이고, 결제 전이거나 식사권만 있으면 0.
  int escrowAmount;

  /// 예상 환급액(원). 집계 중일 때 사장님에게만 숫자다.
  int? expectedRefund;

  /// 브랜드가 더 허용한 수정 횟수. 기본 0.
  int extraRevisionsAllowed;

  /// 기획 방향 검토 요청을 한 번이라도 했다(나만 보는 초안 저장은 아니다). 브랜드 계약만 true가 될 수 있다.
  bool guideShared;

  /// 내가 이 협업에 회고를 남겼다. 요청한 사람 기준이다.
  bool hasMyRetrospective;

  String id;

  CollaborationKind kind;

  /// 가장 최근에 제출한 초안 판본 번호. 제출한 초안이 없거나 가게 오퍼면 null.
  int? latestDraftVersion;

  /// 지금 내가 할 일. RESPOND_TERMS: 최신 조건 판본을 아직 확인하지 않음, SIGN_CONTRACT: 양쪽이 합의해 계약할 차례. 그 밖은 null.
  CollaborationNextAction? nextAction;

  /// 지급이 PENDING이고 계좌가 있을 때 송금할 지급일. 크리에이터에게만.
  DateTime? payoutScheduledFor;

  /// NONE: 줄 돈이 없음(정산 전이거나 0원), NEEDS_ACCOUNT: 지급 계좌 등록이 필요함(크리에이터에게만), PENDING: 지급일을 기다림, DONE: 지급됨, FAILED: 송금 실패(운영팀이 확인).
  PayoutStatus payoutStatus;

  /// 내 쪽. COMMISSIONER는 맡긴 쪽(사장님·브랜드), CREATOR는 크리에이터.
  CollaborationRole role;

  /// 이번 협업의 확보액(원) = 최신 조건 판본의 최대 현금 부담. 가게 오퍼이거나 판본이 없으면 null.
  int? securedAmount;

  /// 정산이 확정된 뒤의 결과. 정산 전이거나(조회 자료 확인 전 포함) 식사권만 있으면 null. 브랜드 계약도 같다(성과 추가가 없으면 finalViews가 null).
  CollaborationSettlementModel? settlement;

  CollaborationStage stage;

  /// 가게 오퍼의 다섯 단계. 브랜드 계약은 빈 배열이고 brandProgress가 대신한다.
  List<CollaborationStepModel> steps;

  /// 가게 오퍼의 가게. 브랜드 계약이거나 가게를 읽을 수 없으면 null.
  CollaborationStoreModel? store;

  /// 링크 제출 기한(결제 뒤 14일).
  DateTime? submitDueAt;

  String? submittedUrl;

  /// 수락할 때의 조건(사본). 가게 오퍼에만 있고 브랜드 계약은 null이다(브랜드 계약의 조건은 조건 판본이 담는다).
  CollaborationTermsModel? terms;

  /// 브랜드 계약의 제목(최신 조건 판본의 제목). 가게 오퍼이거나 판본이 없으면 null.
  String? title;

  /// 조회 자료 확인 단계. NONE: 조회수 수당이 없거나 링크 제출 전, COUNTING: 집계 중, UNCONFIRMED: 계산이 나와 확인을 기다림, CONFIRMED: 확인됨, DISPUTED: 이의 중.
  CollaborationViewReportStatus viewReportStatus;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CollaborationModel &&
          other.brandProgress == brandProgress &&
          other.campaign == campaign &&
          other.campaignBudgetLeft == campaignBudgetLeft &&
          other.canCancel == canCancel &&
          other.canRequestCancel == canRequestCancel &&
          other.canWriteRetrospective == canWriteRetrospective &&
          other.cancelRequest == cancelRequest &&
          other.contractStatus == contractStatus &&
          other.conversationId == conversationId &&
          other.counterpart == counterpart &&
          other.countingEndsAt == countingEndsAt &&
          other.currentViews == currentViews &&
          other.delivery == delivery &&
          other.earnedSoFar == earnedSoFar &&
          other.escrowAmount == escrowAmount &&
          other.expectedRefund == expectedRefund &&
          other.extraRevisionsAllowed == extraRevisionsAllowed &&
          other.guideShared == guideShared &&
          other.hasMyRetrospective == hasMyRetrospective &&
          other.id == id &&
          other.kind == kind &&
          other.latestDraftVersion == latestDraftVersion &&
          other.nextAction == nextAction &&
          other.payoutScheduledFor == payoutScheduledFor &&
          other.payoutStatus == payoutStatus &&
          other.role == role &&
          other.securedAmount == securedAmount &&
          other.settlement == settlement &&
          other.stage == stage &&
          _deepEquality.equals(other.steps, steps) &&
          other.store == store &&
          other.submitDueAt == submitDueAt &&
          other.submittedUrl == submittedUrl &&
          other.terms == terms &&
          other.title == title &&
          other.viewReportStatus == viewReportStatus;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (brandProgress == null ? 0 : brandProgress!.hashCode) +
      (campaign == null ? 0 : campaign!.hashCode) +
      (campaignBudgetLeft == null ? 0 : campaignBudgetLeft!.hashCode) +
      (canCancel.hashCode) +
      (canRequestCancel.hashCode) +
      (canWriteRetrospective.hashCode) +
      (cancelRequest == null ? 0 : cancelRequest!.hashCode) +
      (contractStatus.hashCode) +
      (conversationId == null ? 0 : conversationId!.hashCode) +
      (counterpart.hashCode) +
      (countingEndsAt == null ? 0 : countingEndsAt!.hashCode) +
      (currentViews == null ? 0 : currentViews!.hashCode) +
      (delivery == null ? 0 : delivery!.hashCode) +
      (earnedSoFar == null ? 0 : earnedSoFar!.hashCode) +
      (escrowAmount.hashCode) +
      (expectedRefund == null ? 0 : expectedRefund!.hashCode) +
      (extraRevisionsAllowed.hashCode) +
      (guideShared.hashCode) +
      (hasMyRetrospective.hashCode) +
      (id.hashCode) +
      (kind.hashCode) +
      (latestDraftVersion == null ? 0 : latestDraftVersion!.hashCode) +
      (nextAction == null ? 0 : nextAction!.hashCode) +
      (payoutScheduledFor == null ? 0 : payoutScheduledFor!.hashCode) +
      (payoutStatus.hashCode) +
      (role.hashCode) +
      (securedAmount == null ? 0 : securedAmount!.hashCode) +
      (settlement == null ? 0 : settlement!.hashCode) +
      (stage.hashCode) +
      (steps.hashCode) +
      (store == null ? 0 : store!.hashCode) +
      (submitDueAt == null ? 0 : submitDueAt!.hashCode) +
      (submittedUrl == null ? 0 : submittedUrl!.hashCode) +
      (terms == null ? 0 : terms!.hashCode) +
      (title == null ? 0 : title!.hashCode) +
      (viewReportStatus.hashCode);

  @override
  String toString() =>
      'CollaborationModel[brandProgress=$brandProgress, campaign=$campaign, campaignBudgetLeft=$campaignBudgetLeft, canCancel=$canCancel, canRequestCancel=$canRequestCancel, canWriteRetrospective=$canWriteRetrospective, cancelRequest=$cancelRequest, contractStatus=$contractStatus, conversationId=$conversationId, counterpart=$counterpart, countingEndsAt=$countingEndsAt, currentViews=$currentViews, delivery=$delivery, earnedSoFar=$earnedSoFar, escrowAmount=$escrowAmount, expectedRefund=$expectedRefund, extraRevisionsAllowed=$extraRevisionsAllowed, guideShared=$guideShared, hasMyRetrospective=$hasMyRetrospective, id=$id, kind=$kind, latestDraftVersion=$latestDraftVersion, nextAction=$nextAction, payoutScheduledFor=$payoutScheduledFor, payoutStatus=$payoutStatus, role=$role, securedAmount=$securedAmount, settlement=$settlement, stage=$stage, steps=$steps, store=$store, submitDueAt=$submitDueAt, submittedUrl=$submittedUrl, terms=$terms, title=$title, viewReportStatus=$viewReportStatus]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    if (this.brandProgress != null) {
      json[r'brandProgress'] = this.brandProgress;
    } else {
      json[r'brandProgress'] = null;
    }
    if (this.campaign != null) {
      json[r'campaign'] = this.campaign;
    } else {
      json[r'campaign'] = null;
    }
    if (this.campaignBudgetLeft != null) {
      json[r'campaignBudgetLeft'] = this.campaignBudgetLeft;
    } else {
      json[r'campaignBudgetLeft'] = null;
    }
    json[r'canCancel'] = this.canCancel;
    json[r'canRequestCancel'] = this.canRequestCancel;
    json[r'canWriteRetrospective'] = this.canWriteRetrospective;
    if (this.cancelRequest != null) {
      json[r'cancelRequest'] = this.cancelRequest;
    } else {
      json[r'cancelRequest'] = null;
    }
    json[r'contractStatus'] = this.contractStatus;
    if (this.conversationId != null) {
      json[r'conversationId'] = this.conversationId;
    } else {
      json[r'conversationId'] = null;
    }
    json[r'counterpart'] = this.counterpart;
    if (this.countingEndsAt != null) {
      json[r'countingEndsAt'] = this.countingEndsAt!.toUtc().toIso8601String();
    } else {
      json[r'countingEndsAt'] = null;
    }
    if (this.currentViews != null) {
      json[r'currentViews'] = this.currentViews;
    } else {
      json[r'currentViews'] = null;
    }
    if (this.delivery != null) {
      json[r'delivery'] = this.delivery;
    } else {
      json[r'delivery'] = null;
    }
    if (this.earnedSoFar != null) {
      json[r'earnedSoFar'] = this.earnedSoFar;
    } else {
      json[r'earnedSoFar'] = null;
    }
    json[r'escrowAmount'] = this.escrowAmount;
    if (this.expectedRefund != null) {
      json[r'expectedRefund'] = this.expectedRefund;
    } else {
      json[r'expectedRefund'] = null;
    }
    json[r'extraRevisionsAllowed'] = this.extraRevisionsAllowed;
    json[r'guideShared'] = this.guideShared;
    json[r'hasMyRetrospective'] = this.hasMyRetrospective;
    json[r'id'] = this.id;
    json[r'kind'] = this.kind;
    if (this.latestDraftVersion != null) {
      json[r'latestDraftVersion'] = this.latestDraftVersion;
    } else {
      json[r'latestDraftVersion'] = null;
    }
    if (this.nextAction != null) {
      json[r'nextAction'] = this.nextAction;
    } else {
      json[r'nextAction'] = null;
    }
    if (this.payoutScheduledFor != null) {
      json[r'payoutScheduledFor'] =
          this.payoutScheduledFor!.toUtc().toIso8601String();
    } else {
      json[r'payoutScheduledFor'] = null;
    }
    json[r'payoutStatus'] = this.payoutStatus;
    json[r'role'] = this.role;
    if (this.securedAmount != null) {
      json[r'securedAmount'] = this.securedAmount;
    } else {
      json[r'securedAmount'] = null;
    }
    if (this.settlement != null) {
      json[r'settlement'] = this.settlement;
    } else {
      json[r'settlement'] = null;
    }
    json[r'stage'] = this.stage;
    json[r'steps'] = this.steps;
    if (this.store != null) {
      json[r'store'] = this.store;
    } else {
      json[r'store'] = null;
    }
    if (this.submitDueAt != null) {
      json[r'submitDueAt'] = this.submitDueAt!.toUtc().toIso8601String();
    } else {
      json[r'submitDueAt'] = null;
    }
    if (this.submittedUrl != null) {
      json[r'submittedUrl'] = this.submittedUrl;
    } else {
      json[r'submittedUrl'] = null;
    }
    if (this.terms != null) {
      json[r'terms'] = this.terms;
    } else {
      json[r'terms'] = null;
    }
    if (this.title != null) {
      json[r'title'] = this.title;
    } else {
      json[r'title'] = null;
    }
    json[r'viewReportStatus'] = this.viewReportStatus;
    return json;
  }

  /// Returns a new [CollaborationModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static CollaborationModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'brandProgress'),
            'Required key "CollaborationModel[brandProgress]" is missing from JSON.');
        assert(json.containsKey(r'campaign'),
            'Required key "CollaborationModel[campaign]" is missing from JSON.');
        assert(json.containsKey(r'campaignBudgetLeft'),
            'Required key "CollaborationModel[campaignBudgetLeft]" is missing from JSON.');
        assert(json.containsKey(r'canCancel'),
            'Required key "CollaborationModel[canCancel]" is missing from JSON.');
        assert(json[r'canCancel'] != null,
            'Required key "CollaborationModel[canCancel]" has a null value in JSON.');
        assert(json.containsKey(r'canRequestCancel'),
            'Required key "CollaborationModel[canRequestCancel]" is missing from JSON.');
        assert(json[r'canRequestCancel'] != null,
            'Required key "CollaborationModel[canRequestCancel]" has a null value in JSON.');
        assert(json.containsKey(r'canWriteRetrospective'),
            'Required key "CollaborationModel[canWriteRetrospective]" is missing from JSON.');
        assert(json[r'canWriteRetrospective'] != null,
            'Required key "CollaborationModel[canWriteRetrospective]" has a null value in JSON.');
        assert(json.containsKey(r'cancelRequest'),
            'Required key "CollaborationModel[cancelRequest]" is missing from JSON.');
        assert(json.containsKey(r'contractStatus'),
            'Required key "CollaborationModel[contractStatus]" is missing from JSON.');
        assert(json[r'contractStatus'] != null,
            'Required key "CollaborationModel[contractStatus]" has a null value in JSON.');
        assert(json.containsKey(r'conversationId'),
            'Required key "CollaborationModel[conversationId]" is missing from JSON.');
        assert(json.containsKey(r'counterpart'),
            'Required key "CollaborationModel[counterpart]" is missing from JSON.');
        assert(json[r'counterpart'] != null,
            'Required key "CollaborationModel[counterpart]" has a null value in JSON.');
        assert(json.containsKey(r'countingEndsAt'),
            'Required key "CollaborationModel[countingEndsAt]" is missing from JSON.');
        assert(json.containsKey(r'currentViews'),
            'Required key "CollaborationModel[currentViews]" is missing from JSON.');
        assert(json.containsKey(r'delivery'),
            'Required key "CollaborationModel[delivery]" is missing from JSON.');
        assert(json.containsKey(r'earnedSoFar'),
            'Required key "CollaborationModel[earnedSoFar]" is missing from JSON.');
        assert(json.containsKey(r'escrowAmount'),
            'Required key "CollaborationModel[escrowAmount]" is missing from JSON.');
        assert(json[r'escrowAmount'] != null,
            'Required key "CollaborationModel[escrowAmount]" has a null value in JSON.');
        assert(json.containsKey(r'expectedRefund'),
            'Required key "CollaborationModel[expectedRefund]" is missing from JSON.');
        assert(json.containsKey(r'extraRevisionsAllowed'),
            'Required key "CollaborationModel[extraRevisionsAllowed]" is missing from JSON.');
        assert(json[r'extraRevisionsAllowed'] != null,
            'Required key "CollaborationModel[extraRevisionsAllowed]" has a null value in JSON.');
        assert(json.containsKey(r'guideShared'),
            'Required key "CollaborationModel[guideShared]" is missing from JSON.');
        assert(json[r'guideShared'] != null,
            'Required key "CollaborationModel[guideShared]" has a null value in JSON.');
        assert(json.containsKey(r'hasMyRetrospective'),
            'Required key "CollaborationModel[hasMyRetrospective]" is missing from JSON.');
        assert(json[r'hasMyRetrospective'] != null,
            'Required key "CollaborationModel[hasMyRetrospective]" has a null value in JSON.');
        assert(json.containsKey(r'id'),
            'Required key "CollaborationModel[id]" is missing from JSON.');
        assert(json[r'id'] != null,
            'Required key "CollaborationModel[id]" has a null value in JSON.');
        assert(json.containsKey(r'kind'),
            'Required key "CollaborationModel[kind]" is missing from JSON.');
        assert(json[r'kind'] != null,
            'Required key "CollaborationModel[kind]" has a null value in JSON.');
        assert(json.containsKey(r'latestDraftVersion'),
            'Required key "CollaborationModel[latestDraftVersion]" is missing from JSON.');
        assert(json.containsKey(r'nextAction'),
            'Required key "CollaborationModel[nextAction]" is missing from JSON.');
        assert(json.containsKey(r'payoutScheduledFor'),
            'Required key "CollaborationModel[payoutScheduledFor]" is missing from JSON.');
        assert(json.containsKey(r'payoutStatus'),
            'Required key "CollaborationModel[payoutStatus]" is missing from JSON.');
        assert(json[r'payoutStatus'] != null,
            'Required key "CollaborationModel[payoutStatus]" has a null value in JSON.');
        assert(json.containsKey(r'role'),
            'Required key "CollaborationModel[role]" is missing from JSON.');
        assert(json[r'role'] != null,
            'Required key "CollaborationModel[role]" has a null value in JSON.');
        assert(json.containsKey(r'securedAmount'),
            'Required key "CollaborationModel[securedAmount]" is missing from JSON.');
        assert(json.containsKey(r'settlement'),
            'Required key "CollaborationModel[settlement]" is missing from JSON.');
        assert(json.containsKey(r'stage'),
            'Required key "CollaborationModel[stage]" is missing from JSON.');
        assert(json[r'stage'] != null,
            'Required key "CollaborationModel[stage]" has a null value in JSON.');
        assert(json.containsKey(r'steps'),
            'Required key "CollaborationModel[steps]" is missing from JSON.');
        assert(json[r'steps'] != null,
            'Required key "CollaborationModel[steps]" has a null value in JSON.');
        assert(json.containsKey(r'store'),
            'Required key "CollaborationModel[store]" is missing from JSON.');
        assert(json.containsKey(r'submitDueAt'),
            'Required key "CollaborationModel[submitDueAt]" is missing from JSON.');
        assert(json.containsKey(r'submittedUrl'),
            'Required key "CollaborationModel[submittedUrl]" is missing from JSON.');
        assert(json.containsKey(r'terms'),
            'Required key "CollaborationModel[terms]" is missing from JSON.');
        assert(json.containsKey(r'title'),
            'Required key "CollaborationModel[title]" is missing from JSON.');
        assert(json.containsKey(r'viewReportStatus'),
            'Required key "CollaborationModel[viewReportStatus]" is missing from JSON.');
        assert(json[r'viewReportStatus'] != null,
            'Required key "CollaborationModel[viewReportStatus]" has a null value in JSON.');
        return true;
      }());

      return CollaborationModel(
        brandProgress: BrandProgressModel.fromJson(json[r'brandProgress']),
        campaign: CollaborationCampaignModel.fromJson(json[r'campaign']),
        campaignBudgetLeft:
            CampaignBudgetLeftModel.fromJson(json[r'campaignBudgetLeft']),
        canCancel: mapValueOfType<bool>(json, r'canCancel')!,
        canRequestCancel: mapValueOfType<bool>(json, r'canRequestCancel')!,
        canWriteRetrospective:
            mapValueOfType<bool>(json, r'canWriteRetrospective')!,
        cancelRequest: CancelRequestModel.fromJson(json[r'cancelRequest']),
        contractStatus: ContractProgress.fromJson(json[r'contractStatus'])!,
        conversationId: mapValueOfType<String>(json, r'conversationId'),
        counterpart:
            CollaborationCounterpartModel.fromJson(json[r'counterpart'])!,
        countingEndsAt: mapDateTime(json, r'countingEndsAt', r''),
        currentViews: mapValueOfType<int>(json, r'currentViews'),
        delivery: CollaborationDeliveryModel.fromJson(json[r'delivery']),
        earnedSoFar: mapValueOfType<int>(json, r'earnedSoFar'),
        escrowAmount: mapValueOfType<int>(json, r'escrowAmount')!,
        expectedRefund: mapValueOfType<int>(json, r'expectedRefund'),
        extraRevisionsAllowed:
            mapValueOfType<int>(json, r'extraRevisionsAllowed')!,
        guideShared: mapValueOfType<bool>(json, r'guideShared')!,
        hasMyRetrospective: mapValueOfType<bool>(json, r'hasMyRetrospective')!,
        id: mapValueOfType<String>(json, r'id')!,
        kind: CollaborationKind.fromJson(json[r'kind'])!,
        latestDraftVersion: mapValueOfType<int>(json, r'latestDraftVersion'),
        nextAction: CollaborationNextAction.fromJson(json[r'nextAction']),
        payoutScheduledFor: mapDateTime(json, r'payoutScheduledFor', r''),
        payoutStatus: PayoutStatus.fromJson(json[r'payoutStatus'])!,
        role: CollaborationRole.fromJson(json[r'role'])!,
        securedAmount: mapValueOfType<int>(json, r'securedAmount'),
        settlement: CollaborationSettlementModel.fromJson(json[r'settlement']),
        stage: CollaborationStage.fromJson(json[r'stage'])!,
        steps: CollaborationStepModel.listFromJson(json[r'steps']),
        store: CollaborationStoreModel.fromJson(json[r'store']),
        submitDueAt: mapDateTime(json, r'submitDueAt', r''),
        submittedUrl: mapValueOfType<String>(json, r'submittedUrl'),
        terms: CollaborationTermsModel.fromJson(json[r'terms']),
        title: mapValueOfType<String>(json, r'title'),
        viewReportStatus:
            CollaborationViewReportStatus.fromJson(json[r'viewReportStatus'])!,
      );
    }
    return null;
  }

  static List<CollaborationModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <CollaborationModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = CollaborationModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, CollaborationModel> mapFromJson(dynamic json) {
    final map = <String, CollaborationModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = CollaborationModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of CollaborationModel-objects as value to a dart map
  static Map<String, List<CollaborationModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<CollaborationModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = CollaborationModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'brandProgress',
    'campaign',
    'campaignBudgetLeft',
    'canCancel',
    'canRequestCancel',
    'canWriteRetrospective',
    'cancelRequest',
    'contractStatus',
    'conversationId',
    'counterpart',
    'countingEndsAt',
    'currentViews',
    'delivery',
    'earnedSoFar',
    'escrowAmount',
    'expectedRefund',
    'extraRevisionsAllowed',
    'guideShared',
    'hasMyRetrospective',
    'id',
    'kind',
    'latestDraftVersion',
    'nextAction',
    'payoutScheduledFor',
    'payoutStatus',
    'role',
    'securedAmount',
    'settlement',
    'stage',
    'steps',
    'store',
    'submitDueAt',
    'submittedUrl',
    'terms',
    'title',
    'viewReportStatus',
  };
}
