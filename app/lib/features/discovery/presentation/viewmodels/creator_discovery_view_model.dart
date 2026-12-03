import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/async/serial_task_queue.dart';
import '../../../../core/ui/swipe_deck/swipe_physics.dart' show SwipeOutcome;
import '../../../principles/domain/principles_repository.dart';
import '../../../store_browse/domain/store_browse_repository.dart';
import '../../../store_browse/domain/store_detail.dart'
    show MyApplicationStatus;
import '../../domain/creator_deck_item.dart';
import '../../domain/discovery_card.dart';
import '../../domain/discovery_repository.dart';
import '../../domain/discovery_target.dart';
import '../../domain/undo_result.dart';
import '../creator_discovery_text.dart';
import '../discovery_text.dart';

export '../../domain/undo_result.dart';

/// 크리에이터의 발견(08). 화면을 떠나면 버리고 다시 열 때 오늘 목록을 새로 읽는다.
final creatorDiscoveryViewModelProvider =
    AsyncNotifierProvider.autoDispose<
      CreatorDiscoveryViewModel,
      CreatorDiscoveryState
    >(CreatorDiscoveryViewModel.new);

enum CreatorToastKind { pass, applied, notice }

/// 카드 위에 3초 뜨는 알림 문구 하나. [serial]이 바뀌면 새 알림이다(3초를 다시 센다).
class CreatorToast {
  const CreatorToast({required this.kind, required this.serial, this.message});

  final CreatorToastKind kind;
  final int serial;

  /// 안내 문구(`notice`).
  final String? message;
}

class CreatorDiscoveryState {
  const CreatorDiscoveryState({
    required this.total,
    required this.loaded,
    this.principlesMissing = false,
    this.done = const {},
    this.rounds = const {},
    this.toast,
    this.lastWasApply = false,
  });

  /// 오늘 목록 전체(이미 결정한 카드 포함).
  final int total;

  /// 불러온 카드를 추천 순서대로. 이 세션에서 결정한 카드도 남아 있다.
  final List<StoreCard> loaded;

  /// 협업 원칙을 아직 정하지 않았다(화면 위 띠를 보인다). 원칙을 읽지 못한 경우는 false다.
  final bool principlesMissing;

  /// 이 세션에서 결정해 덱에서 빠진 카드의 대상.
  final Set<DiscoveryTarget> done;

  /// 가게별로 덱에 돌아온 횟수([CreatorDeckItem.round]). 없으면 0이다.
  final Map<DiscoveryTarget, int> rounds;
  final CreatorToast? toast;

  /// 마지막으로 한 일이 가게 지원이다. 지원은 서버의 결정 기록에 없어서 이때 되돌리기를 누르면 그 전의
  /// 넘김이 대신 돌아온다. 그래서 다른 결정을 하기 전까지 되돌리기를 끈다.
  final bool lastWasApply;

  /// 아직 결정하지 않은 카드(덱에 넘기는 목록).
  List<StoreCard> get remaining => [
    for (final c in loaded)
      if (!done.contains(c.target)) c,
  ];

  /// 덱에 넘기는 항목. 가게 카드는 둘씩 묶인다. 짝은 불러온 원래 목록으로 정하고 끝난 카드는 그 안에서
  /// 빼서(`pairStores`), 한 장이 끝나도 눈앞의 짝이 바뀌지 않는다.
  List<CreatorDeckItem> get deckItems => pairStores(loaded, done, rounds);

  /// 오늘 이미 결정한 카드 수(되돌리기가 있을 수 있다는 뜻).
  int get decided => total - remaining.length;

  bool get canUndo => decided > 0 && !lastWasApply;

  /// [card]의 `{n} / {total}`에서 n. 불러오기 전에 이미 결정한 카드 수를 앞에 더한다.
  int positionOf(StoreCard card) =>
      (total - loaded.length) + loaded.indexOf(card) + 1;

  CreatorDiscoveryState copyWith({
    int? total,
    List<StoreCard>? loaded,
    bool? principlesMissing,
    Set<DiscoveryTarget>? done,
    Map<DiscoveryTarget, int>? rounds,
    CreatorToast? toast,
    bool clearToast = false,
    bool? lastWasApply,
  }) => CreatorDiscoveryState(
    total: total ?? this.total,
    loaded: loaded ?? this.loaded,
    principlesMissing: principlesMissing ?? this.principlesMissing,
    done: done ?? this.done,
    rounds: rounds ?? this.rounds,
    toast: clearToast ? null : (toast ?? this.toast),
    lastWasApply: lastWasApply ?? this.lastWasApply,
  );

  /// [targets]를 결정에서 빼서 덱에 돌려놓는다. 돌아온 가게는 [rounds]가 올라 덱에 새 항목으로 보인다.
  ///
  /// 01처럼 [loaded] 맨 앞으로 옮기지 않는다. 짝은 [loaded]의 차례로 정해져서 옮기면 뒤의 짝이 모두
  /// 바뀐다. 결정한 가게는 넘길 때 덱 맨 위였으므로(그 앞의 가게는 모두 끝났으므로) 제자리로 돌아와도
  /// 아직 고르지 않은 가게들보다 앞에 온다.
  CreatorDiscoveryState putBack(Iterable<DiscoveryTarget> targets) => copyWith(
    done: {...done}..removeAll(targets),
    rounds: {
      ...rounds,
      for (final target in targets) target: (rounds[target] ?? 0) + 1,
    },
  );
}

/// 이 세션에서 한 결정 하나(되돌리기 장부의 한 줄). 짝 넘김이면 [targets]가 둘(위, 아래 순서)이다.
class _Decision {
  _Decision(this.targets, this.order, {this.apply = false});

  /// 서버에 저장된(또는 저장할) 가게. 짝의 둘째만 실패하면 첫째 하나로 줄어든다.
  List<DiscoveryTarget> targets;

  /// 결정한 차례. 서버 되돌리기가 실패해 장부에 다시 넣을 때 제자리(누른 뒤의 결정들 앞)를 찾는다.
  final int order;

  /// 가게 지원이다. 지원은 서버의 결정 기록에 없어서 저장되면 장부에서 지운다.
  final bool apply;

  /// 저장이 실패해 카드가 이미 덱에 돌아왔다. 서버에는 이 결정이 없다.
  bool failed = false;
}

class CreatorDiscoveryViewModel extends AsyncNotifier<CreatorDiscoveryState> {
  int _serial = 0;

  /// 넘김·지원 저장과 되돌리기를 사용자가 한 순서대로 하나씩 서버에 보낸다(설계 3.4, F8).
  final _queue = SerialTaskQueue();

  /// 되돌리기가 아직 가져가지 않은 결정을 한 순서대로. 저장에 실패한 결정은 마지막일 때만 남는다
  /// (그 결정은 서버에 없어서, 되돌리기가 서버를 부르면 그 앞 결정이 지워진다. F9). 되돌리기 한 번이
  /// 그 실패한 결정을 가져가면 다음 되돌리기는 평소대로 서버로 간다. 짝 넘김은 한 줄이라 서버 되돌리기를
  /// 두 번 부르는 근거가 된다.
  final _decisions = <_Decision>[];

  /// 결정(넘김·짝 넘김·지원, D2에서 돌아와 끝난 가게)을 할 때마다 오른다. 되돌리기는 큐에서 늦게 끝나므로,
  /// 누른 뒤에 새 결정이 있었으면 그 결정이 정한 `lastWasApply`와 알림을 덮지 않으려고 센다.
  int _decisionCount = 0;

  @override
  Future<CreatorDiscoveryState> build() async {
    final listing = ref.read(discoveryRepositoryProvider).fetchCampaignCards();
    final missing = _principlesMissing();
    final list = await listing;
    return CreatorDiscoveryState(
      total: list.total,
      loaded: list.cards,
      principlesMissing: await missing,
    );
  }

  /// 협업 원칙을 정하지 않았으면 true. 원칙을 읽지 못하면 띠로 막지 않고 false다.
  Future<bool> _principlesMissing() async {
    try {
      return await ref.read(principlesRepositoryProvider).fetchMine() == null;
    } catch (_) {
      return false;
    }
  }

  /// 협업 원칙(09)에서 원칙을 저장하고 돌아왔을 때 `협업 원칙을 정하면…` 띠를 다시 맞춘다. 덱과 되돌리기 장부는 건드리지
  /// 않는다(09는 이 화면 위에 밀려 열려서 돌아오면 이 화면이 그대로 남아 있다).
  Future<void> refreshPrinciples() async {
    final missing = await _principlesMissing();
    final current = state.value;
    if (!ref.mounted || current == null) return;
    state = AsyncData(current.copyWith(principlesMissing: missing));
  }

  CreatorToast _toast(CreatorToastKind kind, {String? message}) =>
      CreatorToast(kind: kind, serial: ++_serial, message: message);

  /// 가게 카드 한 장에 결정을 내린다. 카드는 바로 덱에서 빠지고, 서버 저장은 순서 큐에 넣고 기다리지
  /// 않는다(덱이 저장을 기다리지 않고 다음 카드를 받게). 저장에 실패하면 그 카드를 덱에 돌려놓고
  /// `잠시 뒤 다시 시도해 주세요.`를 띄운다.
  ///
  /// 가게 카드는 오른쪽(지원)과 넘김만 있다. 넘김 알림은 바로 뜬다. 오른쪽은 가게 흐름의 `조건 그대로 지원`과
  /// 같은 호출이고, 되돌리기는 바로 꺼지지만(`lastWasApply`) 알림은 응답이 온 뒤에 뜬다. 응답에 따라 문구가
  /// 갈리기 때문이다(이미 지원했거나 오퍼가 온 가게, 서버 409는 이미 된 일로 보고 카드를 치운 채로 둔다).
  /// 가게에는 보류가 없어서 보내지 않고 아무것도 하지 않는다.
  void decide(StoreCard card, SwipeOutcome outcome) {
    final current = state.value;
    if (current == null || current.done.contains(card.target)) return;
    if (outcome == SwipeOutcome.hold) return;
    final target = card.target;
    final apply = outcome == SwipeOutcome.like;
    state = AsyncData(
      current.copyWith(
        done: {...current.done, target},
        toast: apply ? null : _toast(CreatorToastKind.pass),
        clearToast: apply,
        lastWasApply: apply,
      ),
    );
    final decision = _record([target], apply: apply);

    if (apply) {
      final stores = ref.read(storeBrowseRepositoryProvider);
      // 실패 처리를 큐의 일 안에 둔다. 큐 밖에서 받으면 바로 뒤의 되돌리기가 실패 표시보다 먼저 돌 수 있다.
      _queue.enqueue(() async {
        var alreadyApplied = false;
        try {
          await stores.apply(card.store.id);
        } on StoreBrowseFailure catch (error) {
          if (!error.conflict) return _onSaveFailed(decision, [target]);
          alreadyApplied = true;
        } catch (_) {
          return _onSaveFailed(decision, [target]);
        }
        // 지원은 서버의 결정 기록에 없어서 되돌리기 장부에도 남기지 않는다.
        _decisions.remove(decision);
        // 화면을 떠나도 저장은 끝까지 가고 결과만 버린다.
        if (!ref.mounted) return;
        final latest = state.value;
        if (latest == null) return;
        // 409는 이미 지원했거나 오퍼가 온 상태다. 지원했다고 말하지 않고 카드만 치운다.
        state = AsyncData(
          latest.copyWith(
            toast: alreadyApplied
                ? _toast(
                    CreatorToastKind.notice,
                    message: CreatorDiscoveryTexts.alreadyAppliedToast,
                  )
                : _toast(CreatorToastKind.applied),
          ),
        );
      });
      return;
    }

    final repository = ref.read(discoveryRepositoryProvider);
    _queue.enqueue(() async {
      try {
        await repository.decide(target, outcome);
      } catch (_) {
        _onSaveFailed(decision, [target]);
      }
    });
  }

  /// 짝 카드의 두 가게를 모두 넘긴다(설계 6.3). 두 가게는 바로 덱에서 빠지고 넘김 알림이 뜬다. 서버에는
  /// 가게마다 넘김을 하나씩 큐에서 차례로 보낸다(위, 아래 순서). 첫째가 실패하면 둘째는 보내지 않고 짝이
  /// 그대로 돌아온다. 둘째만 실패하면 첫째는 남기고 둘째만 한 장 카드로 돌아온다.
  void passPair(StorePair pair) {
    final current = state.value;
    if (current == null) return;
    // 이미 끝난 가게(D2에서 먼저 정한 것)는 다시 보내지 않는다.
    final targets = [
      for (final card in [pair.first, pair.second])
        if (!current.done.contains(card.target)) card.target,
    ];
    if (targets.isEmpty) return;
    state = AsyncData(
      current.copyWith(
        done: {...current.done, ...targets},
        toast: _toast(CreatorToastKind.pass),
        lastWasApply: false,
      ),
    );
    final decision = _record(targets);
    final repository = ref.read(discoveryRepositoryProvider);
    _queue.enqueue(() async {
      for (var index = 0; index < targets.length; index++) {
        try {
          await repository.decide(targets[index], SwipeOutcome.pass);
        } catch (_) {
          // 이미 저장한 앞 가게는 서버에 남는다. 장부도 그 가게만 되돌리게 줄인다.
          if (index > 0) decision.targets = targets.sublist(0, index);
          _onSaveFailed(decision, targets.sublist(index), partial: index > 0);
          return;
        }
      }
    });
  }

  /// 새 결정을 장부 끝에 적는다. 앞에서 실패한 결정은 새 결정이 뒤에 오면 더는 "마지막 결정"이 아니다.
  _Decision _record(List<DiscoveryTarget> targets, {bool apply = false}) {
    final decision = _Decision(targets, ++_decisionCount, apply: apply);
    _decisions
      ..removeWhere((d) => d.failed)
      ..add(decision);
    return decision;
  }

  /// [decision]의 저장이 실패했다. 저장하지 못한 [returned]를 덱에 돌려놓고 다시 시도 안내를 띄운다.
  /// [partial]이면(짝의 둘째만 실패) 앞 가게는 서버에 남아 있어 장부의 결정은 실패가 아니다.
  void _onSaveFailed(
    _Decision decision,
    List<DiscoveryTarget> returned, {
    bool partial = false,
  }) {
    final wasLast =
        _decisions.isNotEmpty && identical(_decisions.last, decision);
    if (!partial) {
      decision.failed = true;
      // 뒤에 다른 결정이 있으면 이 결정은 되돌리기와 상관없다(서버의 마지막은 뒤의 결정이다).
      if (!wasLast) _decisions.remove(decision);
    }
    if (!ref.mounted) return;
    final latest = state.value;
    if (latest == null) return;
    state = AsyncData(
      latest
          .putBack(returned)
          .copyWith(
            toast: _toast(
              CreatorToastKind.notice,
              message: DiscoveryTexts.retryLater,
            ),
            // 마지막 일이던 지원이 실패했으면 되돌리기를 다시 켠다. 뒤에 다른 결정이 있으면 그 결정이 정한다.
            lastWasApply: decision.apply && wasLast ? false : null,
          ),
    );
  }

  /// 가게 상세(D2)를 닫고 돌아왔을 때 부른다. D2는 이 뷰모델을 모르므로, 그 가게의 지금 상태를 서버에서
  /// 다시 읽어 지원했거나 오퍼가 와 있으면(`none`이 아니면) 그 가게를 끝난 것으로 친다. 그러면 짝 카드는 남은
  /// 가게의 한 장 카드가 된다(설계 6.3). 짝에서는 넘김만 받으므로, 이렇게 하지 않으면 방금 지원한 가게에
  /// 넘김이 가 버린다. 아무것도 정하지 않았거나 지원을 취소했으면 그대로 둔다. 읽지 못해도 그대로 둔다.
  ///
  /// 지원은 서버의 결정 기록에 없어서, 한 장 카드를 오른쪽으로 밀어 지원했을 때처럼 되돌리기를 끈다
  /// (`lastWasApply`).
  Future<void> syncStoreAfterDetail(String storeId) async {
    final current = state.value;
    if (current == null) return;
    final target = DiscoveryTarget.store(storeId);
    // 오늘 목록의 가게가 아니거나 이미 끝난 가게는 건드리지 않는다.
    if (current.done.contains(target) ||
        !current.loaded.any((card) => card.target == target)) {
      return;
    }
    final MyApplicationStatus status;
    try {
      status =
          (await ref.read(storeBrowseRepositoryProvider).fetchDetail(storeId))
              .myApplicationStatus;
    } catch (_) {
      return;
    }
    if (!ref.mounted || status == MyApplicationStatus.none) return;
    final latest = state.value ?? current;
    if (latest.done.contains(target)) return;
    _decisionCount++;
    state = AsyncData(
      latest.copyWith(
        done: {...latest.done, target},
        clearToast: true,
        lastWasApply: true,
      ),
    );
  }

  /// 마지막 결정을 되돌린다. 되돌린 카드는 덱 맨 앞에 다시 놓인다. 앞의 저장이 모두 끝난 뒤에 서버에
  /// 보내서 서버가 결정과 되돌리기를 사용자가 한 순서대로 받는다. 짝 넘김의 서버 되돌리기 두 번도 큐의 일
  /// 하나 안에서 이어서 부른다(그 사이에 다른 저장이 끼지 않게). 지원(가게 카드의 오른쪽)은 서버의 결정
  /// 기록에 없어서 되돌리지 못한다(지원 취소는 D2에서 한다).
  ///
  /// 되돌릴 결정의 저장이 실패해 카드가 이미 덱에 돌아왔으면 서버를 부르지 않고 [UndoResult.undone]이다
  /// (F9, 조율자 결정: 사용자가 되돌리려던 카드가 이미 덱에 있으니 따로 안내하지 않는다).
  Future<UndoResult> undoLast() {
    final current = state.value;
    if (current == null) return Future.value(UndoResult.failed);
    // 마지막이 지원이면 서버에는 되돌릴 결정이 그 전 것뿐이라 엉뚱한 카드가 돌아온다.
    if (current.lastWasApply) return Future.value(UndoResult.nothing);
    // 누른 때의 마지막 결정이 이 되돌리기의 대상이다. 다음 되돌리기는 그 앞 결정을 본다.
    final decision = _decisions.isEmpty ? null : _decisions.removeLast();
    final countAtPress = _decisionCount;
    return _queue.run(() async {
      // 앞의 저장을 기다리는 사이 화면을 떠났으면 서버에 보내지 않는다(되돌린 카드를 보여 줄 곳이 없다).
      if (!ref.mounted) return UndoResult.failed;
      // 실패한 결정은 서버에 없다. 서버를 부르면 그 앞 결정이 지워진다.
      if (decision != null && decision.failed) return UndoResult.undone;
      return _undoOnServer(decision, () => _decisionCount != countAtPress);
    });
  }

  /// [decision]은 누른 때의 마지막 결정이다(장부가 비었으면 null). [decidedSince]가 true이면 되돌리기를
  /// 누른 뒤에 새 결정이 있었다. 그때는 카드만 되살리고 그 결정이 정한 `lastWasApply`(뒤의 지원이 끈
  /// 되돌리기)와 알림은 건드리지 않는다.
  Future<UndoResult> _undoOnServer(
    _Decision? decision,
    bool Function() decidedSince,
  ) async {
    final current = state.value;
    if (current == null) return UndoResult.failed;
    // 짝의 둘째만 실패했으면 장부가 첫째 하나로 줄어 있다(큐에서 저장이 끝난 뒤라 지금 읽는다).
    final pair = decision != null && decision.targets.length == 2
        ? decision.targets
        : null;
    final DiscoveryTarget? target;
    try {
      target = await ref.read(discoveryRepositoryProvider).undoLast();
    } catch (_) {
      // 서버에는 그 결정이 그대로 있다. 장부에서도 지우지 않아야 다음 되돌리기가 같은 결정을 노린다.
      if (decision != null) _returnToLedger(decision);
      return UndoResult.failed;
    }
    if (!ref.mounted) return UndoResult.undone;
    if (target == null) return UndoResult.nothing;
    var latest = state.value ?? current;
    if (pair != null && pair.contains(target)) {
      // 짝을 넘긴 것이면 서버에는 가게마다 결정이 하나씩이라 되돌리기를 한 번 더 부른다. 돌아온 것이 짝의
      // 가게일 때만 짝을 되살리고, 아니거나 더 되돌릴 것이 없으면 첫 가게만 한 장 카드로 되살린다.
      var restored = {target};
      try {
        final second = await ref.read(discoveryRepositoryProvider).undoLast();
        if (second != null && pair.contains(second) && second != target) {
          restored = {target, second};
        }
      } catch (_) {
        // 첫 가게는 이미 서버에서 되돌렸다. 그 가게만 되살리고, 서버에 남은 다른 가게는 한 장 결정으로
        // 장부에 다시 넣어 다음 되돌리기가 그 가게를 되살리게 한다(짝이 다시 모인다).
        _returnToLedger(
          _Decision([
            for (final t in pair)
              if (t != target) t,
          ], decision!.order),
        );
      }
      if (!ref.mounted) return UndoResult.undone;
      latest = state.value ?? current;
      state = AsyncData(_afterUndo(latest.putBack(restored), decidedSince()));
      return UndoResult.undone;
    }
    if (latest.done.contains(target)) {
      // 이 세션에서 넘긴 카드면 그대로 다시 놓는다.
      state = AsyncData(_afterUndo(latest.putBack([target]), decidedSince()));
      return UndoResult.undone;
    }
    // 이 세션에서 결정하지 않은 카드(앱을 다시 켠 뒤의 되돌리기)면 오늘 목록을 새로 읽는다.
    try {
      final list = await ref
          .read(discoveryRepositoryProvider)
          .fetchCampaignCards();
      if (!ref.mounted) return UndoResult.undone;
      final reloaded = state.value ?? latest;
      final since = decidedSince();
      state = AsyncData(
        _afterUndo(
          reloaded.copyWith(
            total: list.total,
            loaded: list.cards,
            // 누른 뒤의 결정은 아직 큐에서 저장을 기다릴 수 있어 서버 목록에 남아 있다. 그 카드는 끝난 채로 둔다.
            done: since ? reloaded.done : const {},
          ),
          since,
        ),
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

  /// 되돌린 뒤의 상태. 되돌리기를 누른 뒤 새 결정이 없었을 때만 알림을 닫고 되돌리기를 다시 켠다.
  CreatorDiscoveryState _afterUndo(
    CreatorDiscoveryState state,
    bool decidedSince,
  ) => decidedSince
      ? state
      : state.copyWith(clearToast: true, lastWasApply: false);

  /// 안내 문구를 띄운다(되돌릴 수 없음, 저장 실패).
  void showNotice(String message) {
    final current = state.value;
    if (current == null) return;
    state = AsyncData(
      current.copyWith(
        toast: _toast(CreatorToastKind.notice, message: message),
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
