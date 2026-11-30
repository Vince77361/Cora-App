import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/async/serial_task_queue.dart';
import '../../../../core/ui/swipe_deck/swipe_physics.dart' show SwipeOutcome;
import '../../../discovery/domain/undo_result.dart';
import '../../../discovery/domain/discovery_toast.dart';
import '../../../discovery/presentation/discovery_text.dart';
import '../../domain/store_creator_card.dart';
import '../../domain/store_discover_repository.dart';
import '../../../store_interests/presentation/viewmodels/store_interests_view_model.dart'
    show storeSavedPeopleProvider;

export '../../../discovery/domain/undo_result.dart';

/// 머리 북마크의 저장 수 배지는 사장님 저장함이 읽은 저장 목록의 수다(0이면 배지를 숨긴다).
export '../../../store_interests/presentation/viewmodels/store_interests_view_model.dart'
    show storeSavedCountProvider;

/// 사장님의 전체 둘러보기. 화면을 떠나면 버리고 다시 열 때 오늘 목록을 새로 읽는다.
final storeDiscoverViewModelProvider =
    AsyncNotifierProvider.autoDispose<
      StoreDiscoverViewModel,
      StoreDiscoverState
    >(StoreDiscoverViewModel.new);

/// 덱에 넘기는 한 장. 덱은 넘긴 카드를 `==`로 기억하고, 부모가 그 카드를 목록에서 뺀 것을 한 번 그려
/// 봐야 잊는다. 저장 실패가 빨리 오면 카드가 빠졌다 돌아오는 일이 한 프레임 안에 끝나 덱이 그 카드를
/// 계속 숨기므로, 돌아올 때마다 [round]를 올려 덱에는 새 카드로 보이게 한다.
typedef StoreDeckItem = ({StoreCreatorCard card, int round});

class StoreDiscoverState {
  const StoreDiscoverState({
    required this.total,
    required this.loaded,
    this.done = const {},
    this.rounds = const {},
    this.toast,
  });

  /// 서버가 센 오늘의 수. 이미 결정한 카드를 포함하므로 "다 봤는지"에는 쓰지 않는다([remaining]).
  final int total;

  /// 불러온 카드를 추천 순서대로. 이 세션에서 결정한 카드도 남아 있다.
  final List<StoreCreatorCard> loaded;

  /// 이 세션에서 결정해 덱에서 빠진 카드의 크리에이터 id.
  final Set<String> done;

  /// 크리에이터 id별로 덱에 돌아온 횟수([StoreDeckItem.round]). 없으면 0이다.
  final Map<String, int> rounds;
  final DiscoveryToast? toast;

  /// 아직 결정하지 않은 카드(덱에 넘기는 목록).
  List<StoreCreatorCard> get remaining => [
    for (final c in loaded)
      if (!done.contains(c.creatorId)) c,
  ];

  /// [remaining]을 덱이 알아보는 한 장씩으로.
  List<StoreDeckItem> get deckItems => [
    for (final c in remaining) (card: c, round: rounds[c.creatorId] ?? 0),
  ];

  /// 오늘 아예 카드가 없다(다 본 것과 다르다).
  bool get nothingToday => loaded.isEmpty && total == 0;

  /// 오늘 이미 결정한 카드가 있을 수 있다는 뜻(되돌릴 수 있다).
  bool get canUndo => total - remaining.length > 0;

  StoreDiscoverState copyWith({
    int? total,
    List<StoreCreatorCard>? loaded,
    Set<String>? done,
    Map<String, int>? rounds,
    DiscoveryToast? toast,
    bool clearToast = false,
  }) => StoreDiscoverState(
    total: total ?? this.total,
    loaded: loaded ?? this.loaded,
    done: done ?? this.done,
    rounds: rounds ?? this.rounds,
    toast: clearToast ? null : (toast ?? this.toast),
  );

  /// [creatorId]를 결정에서 빼서 덱 맨 앞에 돌려놓는다. [remaining]은 [loaded]의 순서를 따르므로
  /// 그 카드를 [loaded] 맨 앞으로 옮긴다.
  StoreDiscoverState putBack(String creatorId) {
    final card = loaded.where((c) => c.creatorId == creatorId).firstOrNull;
    return copyWith(
      loaded: card == null ? null : [card, ...loaded.where((c) => c != card)],
      done: {...done}..remove(creatorId),
      rounds: {...rounds, creatorId: (rounds[creatorId] ?? 0) + 1},
    );
  }
}

/// 이 세션에서 한 결정 하나. 저장이 실패하면 [failed]가 켜진다.
class _Decision {
  _Decision(this.creatorId, this.order);

  final String creatorId;

  /// 결정한 차례. 서버 되돌리기가 실패해 장부에 다시 넣을 때 제자리(누른 뒤의 결정들 앞)를 찾는다.
  final int order;
  bool failed = false;
}

class StoreDiscoverViewModel extends AsyncNotifier<StoreDiscoverState> {
  int _serial = 0;

  /// 결정 저장과 되돌리기를 사용자가 한 순서대로 하나씩 서버에 보낸다(설계 3.4, F8).
  final _queue = SerialTaskQueue();

  /// 되돌리기가 아직 가져가지 않은 결정을 한 순서대로. 저장에 실패한 결정은 마지막일 때만 남는다
  /// (그 결정은 서버에 없어서, 되돌리기가 그것을 건너뛰고 서버를 부르면 그 앞 결정이 지워진다. F9).
  /// 되돌리기 한 번이 그 실패한 결정을 가져가면 다음 되돌리기는 평소대로 서버로 간다.
  final _decisions = <_Decision>[];

  /// 결정할 때마다 오른다. 되돌리기는 큐에서 늦게 끝나므로, 누른 뒤에 새 결정이 있었으면 그 결정의 알림을
  /// 닫지 않으려고 센다(08의 `decidedSince`와 같다).
  int _decisionCount = 0;

  @override
  Future<StoreDiscoverState> build() async {
    final result = await ref.read(storeDiscoverRepositoryProvider).fetchCards();
    return StoreDiscoverState(total: result.total, loaded: result.cards);
  }

  DiscoveryToast _toast(DiscoveryToastKind kind, {String? message}) =>
      DiscoveryToast(kind: kind, serial: ++_serial, message: message);

  /// [card]에 결정을 내린다. 카드는 바로 덱에서 빠지고 알림 문구가 뜨며, 서버 저장은 순서 큐에 넣고
  /// 기다리지 않는다(덱이 저장을 기다리지 않고 다음 카드를 받게). 저장에 실패하면 그 카드를 덱 맨 앞에
  /// 돌려놓고 `잠시 뒤 다시 시도해 주세요.`를 띄운다. 사장님의 하트는 서로 관심을 바로 알리지 않으므로
  /// 하트 알림만 있다.
  void decide(StoreCreatorCard card, SwipeOutcome outcome) {
    final current = state.value;
    if (current == null || current.done.contains(card.creatorId)) return;
    final toast = switch (outcome) {
      SwipeOutcome.pass => _toast(DiscoveryToastKind.pass),
      SwipeOutcome.like => _toast(DiscoveryToastKind.like),
      SwipeOutcome.hold => _toast(DiscoveryToastKind.hold),
    };
    state = AsyncData(
      current.copyWith(done: {...current.done, card.creatorId}, toast: toast),
    );

    // 앞에서 실패한 결정은 새 결정이 뒤에 오면 더는 "마지막 결정"이 아니다.
    _decisions.removeWhere((d) => d.failed);
    final decision = _Decision(card.creatorId, ++_decisionCount);
    _decisions.add(decision);

    final repository = ref.read(storeDiscoverRepositoryProvider);
    // 실패 처리를 큐의 일 안에 둔다. 큐 밖에서 받으면 바로 뒤의 되돌리기가 실패 표시보다 먼저 돌 수 있다.
    _queue.enqueue(() async {
      try {
        await repository.decide(card.creatorId, outcome);
      } catch (_) {
        _onSaveFailed(decision);
        return;
      }
      // 화면을 떠나도 저장은 끝까지 가고 결과만 버린다.
      if (!ref.mounted) return;
      // 저장(HOLD)이 늘거나 하트·넘김으로 바뀌면 머리 북마크의 저장 수가 따라가야 한다. 서버에 닿은
      // 뒤에 다시 읽어야 바뀐 수가 보인다.
      ref.invalidate(storeSavedPeopleProvider);
    });
  }

  void _onSaveFailed(_Decision decision) {
    decision.failed = true;
    // 뒤에 다른 결정이 있으면 이 결정은 되돌리기와 상관없다(서버의 마지막은 뒤의 결정이다).
    if (_decisions.isNotEmpty && !identical(_decisions.last, decision)) {
      _decisions.remove(decision);
    }
    if (!ref.mounted) return;
    final latest = state.value;
    if (latest == null) return;
    state = AsyncData(
      latest
          .putBack(decision.creatorId)
          .copyWith(
            toast: _toast(
              DiscoveryToastKind.notice,
              message: DiscoveryTexts.retryLater,
            ),
          ),
    );
  }

  /// 마지막 결정을 되돌린다. 되돌린 카드는 덱 맨 앞에 다시 놓인다. 앞의 저장이 모두 끝난 뒤에 서버에
  /// 보내서 서버가 결정과 되돌리기를 사용자가 한 순서대로 받는다(서로 관심이 된 하트는 서버가 막는다).
  /// 되돌릴 결정의 저장이 실패해 카드가 이미 덱 맨 앞에 돌아왔으면 서버를 부르지 않고 [UndoResult.undone]이다
  /// (F9, 조율자 결정으로 고침: 사용자가 되돌리려던 카드가 이미 앞에 있으니 따로 안내하지 않는다).
  Future<UndoResult> undoLast() {
    if (state.value == null) return Future.value(UndoResult.failed);
    // 누른 때의 마지막 결정이 이 되돌리기의 대상이다. 다음 되돌리기는 그 앞 결정을 본다.
    final target = _decisions.isEmpty ? null : _decisions.removeLast();
    final countAtPress = _decisionCount;
    return _queue.run(() async {
      // 앞의 저장을 기다리는 사이 화면을 떠났으면 서버에 보내지 않는다(되돌린 카드를 보여 줄 곳이 없다).
      if (!ref.mounted) return UndoResult.failed;
      // 실패한 결정은 서버에 없다. 서버를 부르면 그 앞 결정이 지워진다.
      if (target != null && target.failed) return UndoResult.undone;
      return _undoOnServer(target, () => _decisionCount != countAtPress);
    });
  }

  /// [decidedSince]가 true이면 되돌리기를 누른 뒤에 새 결정이 있었다. 그때는 카드만 되살리고 그 결정의
  /// 알림은 닫지 않는다.
  Future<UndoResult> _undoOnServer(
    _Decision? target,
    bool Function() decidedSince,
  ) async {
    final current = state.value;
    if (current == null) return UndoResult.failed;
    final String? creatorId;
    try {
      creatorId = await ref.read(storeDiscoverRepositoryProvider).undoLast();
    } catch (_) {
      // 서버에는 그 결정이 그대로 있다. 장부에서도 지우지 않아야 다음 되돌리기가 같은 결정을 노린다.
      if (target != null) _returnToLedger(target);
      return UndoResult.failed;
    }
    if (!ref.mounted) return UndoResult.undone;
    if (creatorId == null) return UndoResult.nothing;
    // 되돌린 결정이 저장이었을 수 있어 머리 북마크의 저장 수를 다시 읽는다.
    ref.invalidate(storeSavedPeopleProvider);
    final latest = state.value ?? current;
    if (latest.done.contains(creatorId)) {
      final restored = latest.putBack(creatorId);
      state = AsyncData(
        decidedSince() ? restored : restored.copyWith(clearToast: true),
      );
      return UndoResult.undone;
    }
    // 이 세션에서 결정하지 않은 카드(앱을 다시 켠 뒤의 되돌리기)면 오늘 목록을 새로 읽는다.
    try {
      final result = await ref
          .read(storeDiscoverRepositoryProvider)
          .fetchCards();
      if (!ref.mounted) return UndoResult.undone;
      state = AsyncData(
        StoreDiscoverState(total: result.total, loaded: result.cards),
      );
    } catch (_) {
      return UndoResult.failed;
    }
    return UndoResult.undone;
  }

  /// 서버가 되돌리지 못한 [decision]을 장부의 제자리, 곧 되돌리기를 누른 뒤에 한 결정들 앞에 다시 넣는다.
  void _returnToLedger(_Decision decision) {
    final index = _decisions.indexWhere((d) => d.order > decision.order);
    _decisions.insert(index < 0 ? _decisions.length : index, decision);
    // 저장에 실패한 결정은 마지막일 때만 남는다(F9). 다시 넣은 결정보다 앞선 실패는 더는 마지막이 아니다.
    _decisions.removeWhere((d) => d.failed && d.order < decision.order);
  }

  /// 안내 문구를 띄운다(되돌릴 수 없음, 저장 실패).
  void showNotice(String message) {
    final current = state.value;
    if (current == null) return;
    state = AsyncData(
      current.copyWith(
        toast: _toast(DiscoveryToastKind.notice, message: message),
      ),
    );
  }

  /// 3초가 지났거나 닫을 때. 그 사이 새 알림이 떴으면([serial]이 다르면) 건드리지 않는다.
  void dismissToast(int serial) {
    final current = state.value;
    if (current == null || current.toast?.serial != serial) return;
    state = AsyncData(current.copyWith(clearToast: true));
  }

  /// 오늘 목록을 다시 읽는다(불러오기 실패 뒤 `다시 시도`).
  void reload() => ref.invalidateSelf();
}
