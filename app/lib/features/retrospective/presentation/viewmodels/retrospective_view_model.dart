import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../auth/domain/current_user_provider.dart';
import '../../../collaboration/domain/collaboration.dart';
import '../../../collaboration/domain/collaboration_repository.dart';
import '../../../collaboration/presentation/collaboration_text.dart'
    show actionFailedMessage;
import '../../../collaboration/presentation/viewmodels/collaboration_list_view_model.dart';
import '../../../collaboration/presentation/viewmodels/collaboration_view_model.dart';
import '../../../keep/domain/keep_entry.dart';
import '../../../keep/presentation/viewmodels/keep_list_view_model.dart';
import '../../domain/retro_chip.dart';
import '../../domain/retrospective.dart';
import '../../domain/retrospective_repository.dart';

/// 회고(15)에서 고치는 값과 그 협업. 항목은 캔버스 순서로 보여 주려고 목록이 아니라 집합과 역할의 항목표를 함께 든다.
class RetrospectiveState {
  const RetrospectiveState({
    required this.collaboration,
    required this.good,
    required this.change,
    this.saved,
    this.availableFrom,
    this.hopeFee,
    this.busy = false,
    this.notice,
  });

  final Collaboration collaboration;

  /// 이미 남긴 내 회고. 처음이면 null이다(`회고 고치기`는 값이 있을 때).
  final Retrospective? saved;
  final Set<RetroChip> good;
  final Set<RetroChip> change;

  /// 날짜만 있는 값.
  final DateTime? availableFrom;
  final int? hopeFee;

  /// 저장하는 중. 그동안은 두 버튼을 다시 누르지 못한다.
  final bool busy;

  /// 저장하지 못했을 때의 안내(서버 문구 또는 일반 실패 문구).
  final String? notice;

  /// 크리에이터는 상대를, 맡기는 쪽(브랜드·사장님)은 크리에이터를 돌아본다.
  RetroRole get role => collaboration.role == CollaborationRole.creator
      ? RetroRole.creator
      : RetroRole.commissioner;

  /// 사장님(가게 오퍼의 맡기는 쪽). `브랜드 이해` 대신 `가게 이해`를 쓴다.
  bool get storeOwner =>
      collaboration.role == CollaborationRole.commissioner &&
      collaboration.isStoreOffer;

  /// 회고 상대의 종류. 크리에이터의 상대는 가게 오퍼면 가게, 브랜드 계약이면 브랜드다.
  CounterpartKind get counterpart => switch (collaboration.role) {
    CollaborationRole.commissioner => CounterpartKind.creator,
    CollaborationRole.creator =>
      collaboration.isStoreOffer
          ? CounterpartKind.store
          : CounterpartKind.brand,
  };

  RetroChips get chips => chipsFor(role);

  /// 이미 남긴 회고를 고치는 중이다(`회고 고치기`).
  bool get editing => saved != null;

  RetrospectiveState copyWith({
    Retrospective? saved,
    Set<RetroChip>? good,
    Set<RetroChip>? change,
    DateTime? availableFrom,
    int? hopeFee,
    bool clearAvailableFrom = false,
    bool clearHopeFee = false,
    bool? busy,
    String? notice,
    bool clearNotice = false,
  }) => RetrospectiveState(
    collaboration: collaboration,
    saved: saved ?? this.saved,
    good: good ?? this.good,
    change: change ?? this.change,
    availableFrom: clearAvailableFrom
        ? null
        : (availableFrom ?? this.availableFrom),
    hopeFee: clearHopeFee ? null : (hopeFee ?? this.hopeFee),
    busy: busy ?? this.busy,
    notice: clearNotice ? null : (notice ?? this.notice),
  );
}

/// 회고 하나(15). 협업마다 하나이고 화면을 떠나면 버린다. 두 버튼이 각각 저장한다: `이번만 할래요`는
/// `wantAgain: false`로, `새 제안 만들기`는 `wantAgain: true`로 저장한다.
///
/// Riverpod의 자동 재시도는 끈다(읽기 실패는 화면의 "다시 시도"가 다시 부른다).
final retrospectiveViewModelProvider = AsyncNotifierProvider.autoDispose
    .family<RetrospectiveViewModel, RetrospectiveState, String>(
      RetrospectiveViewModel.new,
      retry: (_, _) => null,
    );

class RetrospectiveViewModel extends AsyncNotifier<RetrospectiveState> {
  RetrospectiveViewModel(this.collaborationId);

  final String collaborationId;

  RetrospectiveRepository get _repo =>
      ref.read(retrospectiveRepositoryProvider);

  @override
  Future<RetrospectiveState> build() async {
    ref.watch(currentUserIdProvider);
    // 레코드의 `.wait`는 실패를 감싸서 화면이 원래 예외를 알 수 없다.
    final results = await Future.wait<Object?>([
      ref.read(collaborationRepositoryProvider).fetch(collaborationId),
      _repo.fetchMine(collaborationId),
    ]);
    final collaboration = results[0]! as Collaboration;
    final saved = results[1] as Retrospective?;
    return RetrospectiveState(
      collaboration: collaboration,
      saved: saved,
      good: {...?saved?.goodPoints},
      change: {...?saved?.changePoints},
      availableFrom: saved?.nextAvailableFrom,
      hopeFee: saved?.nextHopeFee,
    );
  }

  void _edit(RetrospectiveState Function(RetrospectiveState s) change) {
    final s = state.value;
    if (s == null || s.busy) return;
    state = AsyncData(change(s));
  }

  Set<RetroChip> _toggled(Set<RetroChip> from, RetroChip chip) =>
      from.contains(chip) ? ({...from}..remove(chip)) : {...from, chip};

  /// `잘 맞았던 점`의 항목을 켜거나 끈다. 내 역할의 항목이 아니면 무시한다.
  void toggleGood(RetroChip chip) => _edit(
    (s) => s.chips.good.contains(chip)
        ? s.copyWith(good: _toggled(s.good, chip), clearNotice: true)
        : s,
  );

  /// `다음엔 바꾸고 싶은 점`의 항목을 켜거나 끈다.
  void toggleChange(RetroChip chip) => _edit(
    (s) => s.chips.change.contains(chip)
        ? s.copyWith(change: _toggled(s.change, chip), clearNotice: true)
        : s,
  );

  /// `다음에 가능한 날`. null이면 비운다.
  void setAvailableFrom(DateTime? date) => _edit(
    (s) => date == null
        ? s.copyWith(clearAvailableFrom: true, clearNotice: true)
        : s.copyWith(
            availableFrom: DateTime(date.year, date.month, date.day),
            clearNotice: true,
          ),
  );

  /// `다음 희망 제작비`. null이면 비운다.
  void setHopeFee(int? fee) => _edit(
    (s) => fee == null
        ? s.copyWith(clearHopeFee: true, clearNotice: true)
        : s.copyWith(hopeFee: fee, clearNotice: true),
  );

  /// `이번만 할래요`: `wantAgain: false`로 저장한다. 저장했으면 true이고 화면이 닫는다.
  Future<bool> justThisOnce() async => await _save(wantAgain: false) != null;

  /// `새 제안 만들기`: `wantAgain: true`로 저장하고 서버가 계산한 [Retrospective.newProposal]이 든 응답을 돌려준다.
  /// 저장하지 못했으면 null이다. 회고의 값은 제안 화면에 넘기지 않는다.
  Future<Retrospective?> makeNewProposal() => _save(wantAgain: true);

  Future<Retrospective?> _save({required bool wantAgain}) async {
    final s = state.value;
    if (s == null || s.busy) return null;
    state = AsyncData(s.copyWith(busy: true, clearNotice: true));
    try {
      final saved = await _repo.save(
        collaborationId,
        RetrospectiveInput(
          // 항목은 캔버스 순서로 보낸다.
          goodPoints: [
            for (final chip in s.chips.good)
              if (s.good.contains(chip)) chip,
          ],
          changePoints: [
            for (final chip in s.chips.change)
              if (s.change.contains(chip)) chip,
          ],
          nextAvailableFrom: s.availableFrom,
          nextHopeFee: s.hopeFee,
          wantAgain: wantAgain,
        ),
      );
      if (!ref.mounted) return saved;
      final current = state.value ?? s;
      state = AsyncData(current.copyWith(saved: saved, busy: false));
      // 협업 화면의 `회고 고치기`와 보관함 줄(상태 문구, 탭)이 바뀌었다.
      ref.invalidate(collaborationViewModelProvider(collaborationId));
      ref.invalidate(collaborationListViewModelProvider);
      ref.invalidate(keepListViewModelProvider);
      return saved;
    } catch (error) {
      if (!ref.mounted) return null;
      final text = switch (error) {
        RetrospectiveFailure(:final message)
            when message != null && message.trim().isNotEmpty =>
          message,
        _ => actionFailedMessage,
      };
      final current = state.value ?? s;
      state = AsyncData(current.copyWith(busy: false, notice: text));
      return null;
    }
  }
}
