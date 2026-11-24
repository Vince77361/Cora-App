import 'package:cora_api/api.dart' as api;

import '../../../core/network/api_error.dart';
import '../../keep/domain/keep_entry.dart';
import '../domain/retro_chip.dart';
import '../domain/retrospective.dart';
import '../domain/retrospective_repository.dart';

/// 생성된 API 클라이언트(`cora_api`)로 내 회고를 읽고 저장한다. 생성된 타입은 이 파일 밖으로 내보내지 않는다.
class ApiRetrospectiveRepository implements RetrospectiveRepository {
  ApiRetrospectiveRepository(api.ApiClient client)
    : _api = api.RetrospectivesApi(client);

  final api.RetrospectivesApi _api;

  @override
  Future<Retrospective?> fetchMine(String collaborationId) async {
    try {
      final m = await _api.getMyRetrospective(collaborationId);
      if (m == null) throw const RetrospectiveFailure();
      return _fromModel(m);
    } on RetrospectiveFailure {
      rethrow;
    } catch (error) {
      final e = ApiError.from(error);
      // 서버는 아직 안 쓴 회고, 당사자가 아닌 협업, 없는 협업을 모두 404로 답한다. 화면에서는 모두 "아직 없음"이다.
      if (e.isNotFound) return null;
      throw _failure(e);
    }
  }

  @override
  Future<Retrospective> save(
    String collaborationId,
    RetrospectiveInput input,
  ) async {
    try {
      final m = await _api.saveMyRetrospective(
        collaborationId,
        api.SaveRetrospectiveDto(
          goodPoints: [for (final c in input.goodPoints) _chipToWire(c)],
          changePoints: [for (final c in input.changePoints) _chipToWire(c)],
          nextAvailableFrom: input.nextAvailableFrom,
          nextHopeFee: input.nextHopeFee,
          wantAgain: input.wantAgain,
        ),
      );
      if (m == null) throw const RetrospectiveFailure();
      return _fromModel(m);
    } on RetrospectiveFailure {
      rethrow;
    } catch (error) {
      throw _failure(ApiError.from(error));
    }
  }

  /// 서버 문구는 4xx일 때만 담는다: 5xx 본문에는 내부 사정이 섞일 수 있어 화면에 보이지 않는다.
  static RetrospectiveFailure _failure(ApiError e) {
    final status = e.status;
    return RetrospectiveFailure(
      notFound: e.isNotFound,
      conflict: e.isConflict,
      message: status != null && status >= 400 && status < 500
          ? e.message
          : null,
    );
  }

  static Retrospective _fromModel(api.RetrospectiveModel m) => Retrospective(
    collaborationId: m.collaborationId,
    counterpartName: m.counterpartName,
    goodPoints: List.unmodifiable([for (final c in m.goodPoints) _chipOf(c)]),
    changePoints: List.unmodifiable([
      for (final c in m.changePoints) _chipOf(c),
    ]),
    // 서버의 `YYYY-MM-DD`는 날짜만 있는 값이다. 시각 없이 그 날의 `DateTime`으로 둔다.
    nextAvailableFrom: _dateOnly(m.nextAvailableFrom),
    nextHopeFee: m.nextHopeFee,
    wantAgain: m.wantAgain,
    updatedAt: m.updatedAt,
    newProposal: m.newProposal == null ? null : _targetOf(m.newProposal!),
  );

  static DateTime? _dateOnly(DateTime? d) =>
      d == null ? null : DateTime(d.year, d.month, d.day);

  static NewProposalTarget _targetOf(api.NewProposalTargetModel m) =>
      NewProposalTarget(
        screen: switch (m.screen) {
          api.NewProposalScreen.F1 => NewProposalScreen.f1,
          api.NewProposalScreen.F6 => NewProposalScreen.f6,
          api.NewProposalScreen.KEEP => NewProposalScreen.keep,
        },
        recipientKind: switch (m.recipientKind) {
          api.NewProposalRecipientKind.CREATOR => CounterpartKind.creator,
          api.NewProposalRecipientKind.BRAND => CounterpartKind.brand,
          api.NewProposalRecipientKind.STORE => CounterpartKind.store,
        },
        recipientId: m.recipientId,
        campaignId: m.campaignId,
      );

  static RetroChip _chipOf(api.RetroChip c) => switch (c) {
    api.RetroChip.FREEDOM => RetroChip.freedom,
    api.RetroChip.FAST_FEEDBACK => RetroChip.fastFeedback,
    api.RetroChip.ACCURATE_INFO => RetroChip.accurateInfo,
    api.RetroChip.PAYMENT_PROMISE => RetroChip.paymentPromise,
    api.RetroChip.DELIVERY => RetroChip.delivery,
    api.RetroChip.TRIAL_PERIOD => RetroChip.trialPeriod,
    api.RetroChip.REVISION_COUNT => RetroChip.revisionCount,
    api.RetroChip.CREATOR_RESPONSE_SPEED => RetroChip.creatorResponseSpeed,
    api.RetroChip.QUALITY => RetroChip.quality,
    api.RetroChip.ON_SCHEDULE => RetroChip.onSchedule,
    api.RetroChip.COMMUNICATION => RetroChip.communication,
    api.RetroChip.UNDERSTANDING => RetroChip.understanding,
    api.RetroChip.SCHEDULE => RetroChip.schedule,
    api.RetroChip.REVISION_PROCESS => RetroChip.revisionProcess,
    api.RetroChip.COMMISSIONER_RESPONSE_SPEED =>
      RetroChip.commissionerResponseSpeed,
    api.RetroChip.TERMS => RetroChip.terms,
  };

  static api.RetroChip _chipToWire(RetroChip c) => switch (c) {
    RetroChip.freedom => api.RetroChip.FREEDOM,
    RetroChip.fastFeedback => api.RetroChip.FAST_FEEDBACK,
    RetroChip.accurateInfo => api.RetroChip.ACCURATE_INFO,
    RetroChip.paymentPromise => api.RetroChip.PAYMENT_PROMISE,
    RetroChip.delivery => api.RetroChip.DELIVERY,
    RetroChip.trialPeriod => api.RetroChip.TRIAL_PERIOD,
    RetroChip.revisionCount => api.RetroChip.REVISION_COUNT,
    RetroChip.creatorResponseSpeed => api.RetroChip.CREATOR_RESPONSE_SPEED,
    RetroChip.quality => api.RetroChip.QUALITY,
    RetroChip.onSchedule => api.RetroChip.ON_SCHEDULE,
    RetroChip.communication => api.RetroChip.COMMUNICATION,
    RetroChip.understanding => api.RetroChip.UNDERSTANDING,
    RetroChip.schedule => api.RetroChip.SCHEDULE,
    RetroChip.revisionProcess => api.RetroChip.REVISION_PROCESS,
    RetroChip.commissionerResponseSpeed =>
      api.RetroChip.COMMISSIONER_RESPONSE_SPEED,
    RetroChip.terms => api.RetroChip.TERMS,
  };
}
