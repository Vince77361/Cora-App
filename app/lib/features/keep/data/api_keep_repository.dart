import 'package:cora_api/api.dart' as api;

import '../../../core/network/api_error.dart';
import '../domain/keep_entry.dart';
import '../domain/keep_repository.dart';

/// 생성된 API 클라이언트(`cora_api`)로 보관함(끝난 협업 줄)을 읽고 고친다. 생성된 타입은 이 파일 밖으로 내보내지 않는다.
class ApiKeepRepository implements KeepRepository {
  ApiKeepRepository(api.ApiClient client) : _api = api.KeepApi(client);

  final api.KeepApi _api;

  @override
  Future<List<KeepEntry>> fetch(KeepTab tab) => _guard(() async {
    final rows = await _api.listKeepEntries(
      tab: switch (tab) {
        KeepTab.all => api.KeepEntriesTab.all,
        KeepTab.completed => api.KeepEntriesTab.completed,
        KeepTab.dropped => api.KeepEntriesTab.dropped,
      },
    );
    if (rows == null) throw const KeepFailure();
    // 읽지 않는 줄(브랜드 상대)은 [_fromModel]이 null로 돌려주어 빠진다.
    return [for (final m in rows) ?_fromModel(m)];
  });

  @override
  Future<KeepEntry> update(
    String id, {
    DateTime? availableFrom,
    int? hopeFee,
    bool clearAvailableFrom = false,
    bool clearHopeFee = false,
  }) => _guard(() async {
    final m = await _api.updateKeepEntry(
      id,
      _PartialUpdate(
        availableFrom: clearAvailableFrom ? null : availableFrom,
        hopeFee: clearHopeFee ? null : hopeFee,
        sendAvailableFrom: clearAvailableFrom || availableFrom != null,
        sendHopeFee: clearHopeFee || hopeFee != null,
      ),
    );
    if (m == null) throw const KeepFailure();
    // 목록에 없는 브랜드 상대 줄은 고칠 수 없다. 오면 실패로 본다.
    return _fromModel(m) ?? (throw const KeepFailure());
  });

  @override
  Future<({String conversationId, String text})> makeGreeting(String id) =>
      _guard(() async {
        final m = await _api.createReconnectGreeting(id);
        if (m == null) throw const KeepFailure();
        return (conversationId: m.conversationId, text: m.text);
      });

  /// 어떤 실패든 [KeepFailure] 하나로 모은다. 서버 문구는 4xx일 때만 담는다: 5xx 본문에는 내부 사정이 섞일 수 있어
  /// 화면에 보이지 않는다.
  static Future<T> _guard<T>(Future<T> Function() call) async {
    try {
      return await call();
    } on KeepFailure {
      rethrow;
    } catch (error) {
      final e = ApiError.from(error);
      final status = e.status;
      throw KeepFailure(
        notFound: e.isNotFound,
        conflict: e.isConflict,
        rateLimited: e.isRateLimited,
        message: status != null && status >= 400 && status < 500
            ? e.message
            : null,
      );
    }
  }

  /// 상대 종류. 서버는 통합 2 전까지 브랜드 상대 줄을 내려 주는데, 앱에는 브랜드가 없어 null(줄을 버림)로 읽는다.
  /// 브랜드 값은 이름으로 부르지 않는다(통합 2가 생성 클라이언트를 다시 만들어도 컴파일되게).
  static CounterpartKind? _counterpartKind(api.KeepCounterpartKind kind) =>
      switch (kind) {
        api.KeepCounterpartKind.STORE => CounterpartKind.store,
        api.KeepCounterpartKind.CREATOR => CounterpartKind.creator,
        _ => null,
      };

  /// 다음 걸음. 브랜드의 것(크리에이터에게·캠페인에 `관심 보내기`)은 열 화면이 없어 걸음 없음(null)으로 읽는다.
  static NextActionKind? _nextActionKind(api.KeepNextActionKind kind) =>
      switch (kind) {
        api.KeepNextActionKind.SEND_OFFER => NextActionKind.sendOffer,
        api.KeepNextActionKind.APPLY_STORE => NextActionKind.applyStore,
        _ => null,
      };

  static KeepEntry? _fromModel(api.KeepEntryModel m) {
    final counterpartKind = _counterpartKind(m.counterpart.kind);
    if (counterpartKind == null) return null;
    final nextKind = m.nextAction == null
        ? null
        : _nextActionKind(m.nextAction!.kind);
    return KeepEntry(
      id: m.id,
      collaborationId: m.collaborationId,
      conversationId: m.conversationId,
      kind: m.kind == api.KeepKind.COMPLETED
          ? KeepKind.completed
          : KeepKind.dropped,
      dropReason: switch (m.dropReason) {
        api.KeepDropReason.SCHEDULE => KeepDropReason.schedule,
        api.KeepDropReason.BUDGET => KeepDropReason.budget,
        api.KeepDropReason.DIRECTION => KeepDropReason.direction,
        api.KeepDropReason.OTHER => KeepDropReason.other,
        api.KeepDropReason.ENDED_BY_OTHER => KeepDropReason.endedByOther,
        api.KeepDropReason.CANCELLED_IN_PROGRESS =>
          KeepDropReason.cancelledInProgress,
        api.KeepDropReason.MISSED_DEADLINE => KeepDropReason.missedDeadline,
        api.KeepDropReason.HALTED_REFUND => KeepDropReason.haltedRefund,
        null => null,
      },
      hasRetrospective: m.hasRetrospective,
      wantAgain: m.wantAgain,
      counterpart: KeepCounterpart(
        userId: m.counterpart.userId,
        kind: counterpartKind,
        name: m.counterpart.name,
        photoUrl: m.counterpart.photoUrl,
      ),
      contextLabel: m.contextLabel,
      // 서버의 `YYYY-MM-DD`는 날짜만 있는 값이다. 시각 없이 그 날의 `DateTime`으로 둔다.
      availableFrom: m.availableFrom == null
          ? null
          : DateTime(
              m.availableFrom!.year,
              m.availableFrom!.month,
              m.availableFrom!.day,
            ),
      hopeFee: m.hopeFee,
      endedAt: m.endedAt,
      hasContract: m.hasContract,
      canMakeGreeting: m.canMakeGreeting,
      nextAction: nextKind == null
          ? null
          : NextAction(kind: nextKind, targetId: m.nextAction!.targetId),
    );
  }
}

/// 서버 PATCH는 보낸 칸만 바꾸고 `null`이면 비운다. 생성된 [api.UpdateKeepEntryDto]는 값이 없는 칸도 `null`로 보내
/// 지워 버리므로, 바꾸려는 칸만 본문에 담는다. 생성 DTO에 칸이 더해지면 여기도 고쳐야 한다(칸 목록을 고정하는 시험이
/// `api_keep_repository_test.dart`에 있어 깨져서 알려 준다).
class _PartialUpdate extends api.UpdateKeepEntryDto {
  _PartialUpdate({
    super.availableFrom,
    super.hopeFee,
    required this.sendAvailableFrom,
    required this.sendHopeFee,
  });

  final bool sendAvailableFrom;
  final bool sendHopeFee;

  @override
  Map<String, dynamic> toJson() => {
    if (sendAvailableFrom)
      'availableFrom': availableFrom == null ? null : _date(availableFrom!),
    if (sendHopeFee) 'hopeFee': hopeFee,
  };

  static String _date(DateTime d) =>
      '${d.year.toString().padLeft(4, '0')}-'
      '${d.month.toString().padLeft(2, '0')}-'
      '${d.day.toString().padLeft(2, '0')}';
}
