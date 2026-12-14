import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../collaboration/presentation/viewmodels/collaboration_list_view_model.dart';
import '../../../proposals/domain/proposal.dart' show EndReason;
import '../../domain/offer_view.dart';
import '../../domain/received_offer.dart';
import '../../domain/received_offers_repository.dart';

/// 거절한 뒤 되돌릴 수 있는 시간. 서버도 30초 동안만 되돌려 준다. 테스트가 짧게 바꿔 끼운다.
final undoDeclineWindowProvider = Provider<Duration>(
  (ref) => const Duration(seconds: 30),
);

final receivedOffersViewModelProvider =
    AsyncNotifierProvider.autoDispose<
      ReceivedOffersViewModel,
      ReceivedOffersState
    >(ReceivedOffersViewModel.new, retry: (_, _) => null);

enum ReceivedOffersTab { newOffers, active }

/// 화면에 알릴 일. 문구는 화면이 정한다.
enum ReceivedOffersNotice {
  /// 그사이 상대나 다른 기기에서 이미 처리됐다(409).
  alreadyHandled,

  /// 수락·거절·되돌리기가 실패했다.
  failed,
}

class ReceivedOffersState {
  const ReceivedOffersState({
    required this.newOffers,
    this.tab = ReceivedOffersTab.newOffers,
    this.busy = false,
    this.accepted = false,
    this.notice,
    this.noticeMessage,
    this.staleVersion,
  });

  /// 새 오퍼. 도착한 순서이고 맨 앞이 지금 보이는 카드다. 방금 거절한 오퍼는 되돌릴 수 있는 동안
  /// 맨 앞에 `declined`로 남는다.
  final List<ReceivedOffer> newOffers;
  final ReceivedOffersTab tab;

  /// 수락·거절·되돌리기를 서버에 보내는 중. 그동안은 다시 누르지 못한다.
  final bool busy;

  /// 방금 수락했다: `수락했어요.` 안내를 보여 주는 중.
  final bool accepted;
  final ReceivedOffersNotice? notice;

  /// [notice]에 서버가 보낸 문구가 있으면 화면은 정해 둔 문구 대신 이것을 보인다.
  final String? noticeMessage;

  /// 수락하려던 판본이 최신이 아니었다: 카드 자리에 `이전 판본이라 수락할 수 없어요`를 보이는 중이다.
  /// 값은 상대가 보낸 최신 판본 번호다.
  final int? staleVersion;

  ReceivedOffer? get current => newOffers.isEmpty ? null : newOffers.first;

  /// 탭에 보이는 새 오퍼 수. 방금 거절한 오퍼는 세지 않는다.
  int get waitingCount =>
      newOffers.where((o) => o.view == OfferView.waiting).length;

  ReceivedOffersState copyWith({
    List<ReceivedOffer>? newOffers,
    ReceivedOffersTab? tab,
    bool? busy,
    bool? accepted,
    ReceivedOffersNotice? notice,
    String? noticeMessage,
    bool clearNotice = false,
    int? staleVersion,
    bool clearStaleVersion = false,
  }) => ReceivedOffersState(
    newOffers: newOffers ?? this.newOffers,
    tab: tab ?? this.tab,
    busy: busy ?? this.busy,
    accepted: accepted ?? this.accepted,
    notice: clearNotice ? null : (notice ?? this.notice),
    noticeMessage: clearNotice ? null : (noticeMessage ?? this.noticeMessage),
    staleVersion: clearStaleVersion
        ? null
        : (staleVersion ?? this.staleVersion),
  );
}

class ReceivedOffersViewModel extends AsyncNotifier<ReceivedOffersState> {
  Timer? _undoTimer;

  /// 이 화면을 연 동안 이미 서버에 "봤다"고 알린 (오퍼, 판본). 같은 카드가 다시 보여도 한 번만 알린다.
  final _seenSent = <(String, int)>{};

  @override
  Future<ReceivedOffersState> build() async {
    ref.onDispose(() => _undoTimer?.cancel());
    // 상태가 바뀔 때마다(처음 읽기, 다음 카드, 탭 바꾸기, 새로 읽기) 지금 카드가 보이는지 본다.
    listenSelf((_, next) {
      final value = next.value;
      if (value != null) _markSeen(value);
    });
    final loaded = await _load();
    _armIfDeclined(loaded);
    return loaded;
  }

  /// 새 오퍼 탭에 카드가 보이면 그 오퍼의 판본을 본 것으로 서버에 한 번 알린다("상대가 봤어요", 설계 6장의 A6).
  /// 카드 자리를 안내 칸(수락·거절 뒤, 이전 판본)이 차지하면 판본이 보이지 않으므로 부르지 않는다. 실패는 조용히
  /// 넘어간다: 읽음 표시는 상대를 위한 덤이라 카드에 답하는 일을 막을 이유가 없다.
  void _markSeen(ReceivedOffersState s) {
    final offer = s.current;
    if (s.tab != ReceivedOffersTab.newOffers ||
        s.accepted ||
        s.staleVersion != null ||
        offer == null ||
        offer.view != OfferView.waiting ||
        !offer.myTurn ||
        offer.canUndoDecline) {
      return;
    }
    if (!_seenSent.add((offer.id, offer.version))) return;
    unawaited(
      ref
          .read(receivedOffersRepositoryProvider)
          .markSeen(offer.id, offer.version)
          .then<void>((_) {}, onError: (_) {}),
    );
  }

  Future<ReceivedOffersState> _load() async {
    final repo = ref.read(receivedOffersRepositoryProvider);
    return ReceivedOffersState(newOffers: _mine(await repo.fetchNew()));
  }

  /// 내가 답할 차례인 오퍼만. 사장님이 판본을 보내 상대 차례가 된 오퍼는 새 오퍼 카드로 나오지 않는다.
  static List<ReceivedOffer> _mine(List<ReceivedOffer> offers) => [
    for (final offer in offers)
      if (offer.myTurn) offer,
  ];

  /// 맨 앞 카드가 방금 거절한 오퍼이면 되돌리기 시간을 센다.
  void _armIfDeclined(ReceivedOffersState s) {
    _undoTimer?.cancel();
    final head = s.current;
    if (head == null || head.view != OfferView.declined) return;
    _undoTimer = Timer(
      ref.read(undoDeclineWindowProvider),
      () => _dismiss(head.id),
    );
  }

  /// 되돌리기 시간이 지났거나 `다음 오퍼 보기`를 눌렀다: 거절한 카드를 걷어 내고 다음 카드로.
  void _dismiss(String id) {
    final s = state.value;
    final head = s?.current;
    if (!ref.mounted || s == null || head == null || head.id != id) return;
    if (head.view != OfferView.declined) return;
    _undoTimer?.cancel();
    final next = s.copyWith(newOffers: s.newOffers.skip(1).toList());
    state = AsyncData(next);
    _armIfDeclined(next);
  }

  void nextOffer() {
    final head = state.value?.current;
    if (head != null) _dismiss(head.id);
  }

  void selectTab(ReceivedOffersTab tab) {
    final s = state.value;
    if (s == null || s.tab == tab) return;
    state = AsyncData(s.copyWith(tab: tab, clearNotice: true));
  }

  /// 이유 시트에서 [reason]을 고른 뒤에만 부른다(시트를 닫으면 거절하지 않는다).
  Future<void> decline(EndReason reason) => _answer((repo, offer) async {
    await repo.decline(offer.id, reason);
    return (ReceivedOffersState s) {
      final declined = offer.copyWith(
        view: OfferView.declined,
        canUndoDecline: true,
      );
      return s.copyWith(newOffers: [declined, ...s.newOffers.skip(1)]);
    };
  });

  Future<void> undoDecline() => _answer((repo, offer) async {
    await repo.undoDecline(offer.id);
    return (ReceivedOffersState s) {
      final restored = offer.copyWith(
        view: OfferView.waiting,
        canUndoDecline: false,
      );
      return s.copyWith(newOffers: [restored, ...s.newOffers.skip(1)]);
    };
  });

  Future<void> accept() => _answer((repo, offer) async {
    await repo.accept(offer.id, offer.version);
    return (ReceivedOffersState s) =>
        s.copyWith(newOffers: s.newOffers.skip(1).toList(), accepted: true);
  });

  /// 맨 앞 카드에 답한다. 서버에 보낸 뒤 상태를 바꾸는 함수를 돌려받아 적용한다.
  Future<void> _answer(
    Future<ReceivedOffersState Function(ReceivedOffersState)> Function(
      ReceivedOffersRepository repo,
      ReceivedOffer offer,
    )
    send,
  ) async {
    final current = state.value;
    final offer = current?.current;
    if (current == null || offer == null || current.busy) return;
    _undoTimer?.cancel();
    state = AsyncData(current.copyWith(busy: true, clearNotice: true));
    try {
      final apply = await send(
        ref.read(receivedOffersRepositoryProvider),
        offer,
      );
      if (!ref.mounted) return;
      final latest = state.value ?? current;
      final next = apply(latest.copyWith(busy: false));
      state = AsyncData(next);
      _armIfDeclined(next);
      // 수락하면 서버가 협업을 만든다. 진행 중 탭은 열릴 때 새로 읽지만, 이미 열려 있던 목록이
      // 있으면 낡지 않게 무효화한다.
      if (next.accepted && !latest.accepted) {
        ref.invalidate(collaborationListViewModelProvider);
      }
    } on ReceivedOffersFailure catch (error) {
      if (!ref.mounted) return;
      final stale = error.staleVersion;
      if (stale != null) {
        // 그사이 상대가 새 판본을 보냈다. 카드를 지우지 않고 그 자리에서 알린다.
        final latest = state.value ?? current;
        state = AsyncData(
          latest.copyWith(busy: false, clearNotice: true, staleVersion: stale),
        );
      } else if (error.conflict) {
        await _refreshWith(
          ReceivedOffersNotice.alreadyHandled,
          message: error.message,
        );
      } else {
        final latest = state.value ?? current;
        state = AsyncData(
          latest.copyWith(busy: false, notice: ReceivedOffersNotice.failed),
        );
        _armIfDeclined(latest);
      }
    } catch (_) {
      if (!ref.mounted) return;
      final latest = state.value ?? current;
      state = AsyncData(
        latest.copyWith(busy: false, notice: ReceivedOffersNotice.failed),
      );
      _armIfDeclined(latest);
    }
  }

  /// 목록을 서버의 지금 상태로 맞추고 [notice]를 알린다(이미 처리된 오퍼를 눌렀을 때).
  Future<void> _refreshWith(
    ReceivedOffersNotice notice, {
    String? message,
  }) async {
    final current = state.value;
    try {
      final loaded = await _load();
      if (!ref.mounted) return;
      final next = loaded.copyWith(
        tab: current?.tab,
        notice: notice,
        noticeMessage: message,
      );
      state = AsyncData(next);
      _armIfDeclined(next);
    } catch (_) {
      if (!ref.mounted || current == null) return;
      state = AsyncData(
        current.copyWith(busy: false, notice: notice, noticeMessage: message),
      );
    }
  }

  /// `판본 {n} 보기`: 목록을 새로 읽어 그 오퍼의 새 카드를 보인다(Task 12 뒤에는 제안 상세를 연다).
  /// 못 읽으면 안내를 그대로 두고 실패를 알린다.
  Future<void> viewLatestVersion() async {
    var current = state.value;
    if (current == null || current.busy) return;
    // 시도를 시작할 때 지난 안내를 비운다. 같은 실패가 연달아 나도 화면이 새 실패로 알아본다.
    if (current.notice != null) {
      current = current.copyWith(clearNotice: true);
      state = AsyncData(current);
    }
    try {
      final loaded = await _load();
      if (!ref.mounted) return;
      final next = loaded.copyWith(tab: current.tab);
      state = AsyncData(next);
      _armIfDeclined(next);
    } catch (_) {
      if (!ref.mounted) return;
      state = AsyncData(current.copyWith(notice: ReceivedOffersNotice.failed));
    }
  }

  /// 연동하고 돌아온 뒤처럼 서버의 지금 상태로 새 오퍼 목록을 다시 맞춘다. 실패하면 보던 내용을 둔다.
  Future<void> refresh() async {
    final current = state.value;
    if (current == null) return;
    try {
      final fresh = _mine(
        await ref.read(receivedOffersRepositoryProvider).fetchNew(),
      );
      if (!ref.mounted) return;
      final latest = state.value ?? current;
      // 거절을 되돌릴 수 있는 동안의 맨 앞 카드는 서버 목록과 다르게 로컬에서만 들고 있다.
      final head = latest.current;
      final keepHead = head != null && head.view == OfferView.declined;
      final next = latest.copyWith(
        newOffers: keepHead
            ? [head, ...fresh.where((o) => o.id != head.id)]
            : fresh,
      );
      state = AsyncData(next);
      _armIfDeclined(next);
    } catch (_) {
      // 못 읽어도 보던 카드는 그대로다.
    }
  }

  /// `확인`: 수락 안내를 닫고 진행 중 탭으로 간다.
  void confirmAccepted() {
    final s = state.value;
    if (s == null) return;
    state = AsyncData(
      s.copyWith(
        accepted: false,
        tab: ReceivedOffersTab.active,
        clearNotice: true,
      ),
    );
  }
}
