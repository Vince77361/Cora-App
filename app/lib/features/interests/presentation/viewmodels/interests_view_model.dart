import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/ui/swipe_deck/swipe_physics.dart' show SwipeOutcome;
import '../../../discovery/domain/discovery_repository.dart';
import '../../domain/interest_card.dart';
import '../../domain/interests_repository.dart';
import '../../domain/match_info.dart';

/// 03의 탭. 서버는 저장한 카드를 목록 하나로 주고 앱이 상태로 가른다: 저장은 `held`(HOLD), 보낸 관심은
/// `waiting` + `mutual`(LIKE, 서로 관심 포함)이다. 크리에이터의 03에는 보낸 제안 탭이 없어서 [proposals]는 옛
/// 링크(`?tab=proposals`)를 읽는 데만 쓴다(화면이 저장 탭으로 바꾼다).
enum InterestTab {
  saved,
  sent,
  proposals;

  /// `?tab=` 쿼리 값. 모르는 값은 저장 탭이다. 옛 값(`held`는 저장, `mutual`은 보낸 관심)은 새 탭으로 읽는다.
  static InterestTab fromQuery(String? value) => switch (value) {
    'sent' || 'mutual' => InterestTab.sent,
    'proposals' || 'offers' => InterestTab.proposals,
    _ => InterestTab.saved,
  };

  /// 이 탭의 카드 자리에 [state]인 카드가 들어가는가. 보낸 제안 탭에는 카드가 없다.
  bool includes(InterestState state) => switch (this) {
    InterestTab.saved => state == InterestState.held,
    InterestTab.sent =>
      state == InterestState.waiting || state == InterestState.mutual,
    InterestTab.proposals => false,
  };
}

/// 카드 위에 3초 뜨는 알림 문구. [serial]이 바뀌면 새 알림이다(3초를 다시 센다).
class InterestsNotice {
  const InterestsNotice(this.serial, this.message);

  final int serial;
  final String message;
}

class InterestsState {
  const InterestsState({
    required this.cards,
    this.tab = InterestTab.saved,
    this.notice,
  });

  /// 내가 저장한 카드 전부(서버 순서).
  final List<InterestCard> cards;
  final InterestTab tab;
  final InterestsNotice? notice;

  int count(InterestTab tab) =>
      cards.where((c) => tab.includes(c.state)).length;

  /// 지금 탭에 보이는 카드.
  List<InterestCard> get visible => [
    for (final c in cards)
      if (tab.includes(c.state)) c,
  ];

  InterestsState copyWith({
    List<InterestCard>? cards,
    InterestTab? tab,
    InterestsNotice? notice,
    bool clearNotice = false,
  }) => InterestsState(
    cards: cards ?? this.cards,
    tab: tab ?? this.tab,
    notice: clearNotice ? null : (notice ?? this.notice),
  );
}

/// 03을 여는 방식. [tab]은 처음 고를 탭이다(`?tab=`).
typedef InterestsScope = ({InterestTab tab});

/// 03 저장함의 상태. 화면을 떠나면 버리고 다시 열 때 목록을 새로 읽는다.
final interestsViewModelProvider = AsyncNotifierProvider.autoDispose
    .family<InterestsViewModel, InterestsState, InterestsScope>(
      InterestsViewModel.new,
      // 실패는 자동으로 다시 읽지 않고 `다시 시도`를 누를 때만 읽는다.
      retry: (_, _) => null,
    );

class InterestsViewModel extends AsyncNotifier<InterestsState> {
  InterestsViewModel(this.scope);

  final InterestsScope scope;
  int _serial = 0;

  @override
  Future<InterestsState> build() async {
    final cards = await ref.read(interestsRepositoryProvider).fetchSaved();
    return InterestsState(cards: cards, tab: scope.tab);
  }

  InterestsNotice _notice(String message) =>
      InterestsNotice(++_serial, message);

  void selectTab(InterestTab tab) {
    final current = state.value;
    if (current == null || current.tab == tab) return;
    state = AsyncData(current.copyWith(tab: tab));
  }

  /// 보류한 카드를 관심이나 넘김으로 바꾼다. 서로 관심이 닿았으면 그 협업 id를 돌려준다. 실패하면 던지고
  /// 아무것도 바꾸지 않는다(안내는 부른 쪽이 한다).
  Future<String?> decideHeld(
    InterestCard card,
    SwipeOutcome outcome, {
    required String message,
  }) async {
    final result = await ref
        .read(discoveryRepositoryProvider)
        .decide(card.target, outcome);
    if (!ref.mounted) return null;
    final fresh = await _reload();
    if (!ref.mounted) return null;
    final current = state.value;
    if (current != null) {
      if (fresh != null) {
        state = AsyncData(
          _merge(current, fresh).copyWith(notice: _notice(message)),
        );
      } else {
        // 결정은 저장됐는데 목록을 다시 읽지 못했다. 카드가 옛 상태로 남아 다시 누르게 되지 않도록 지금
        // 목록에서 바꿔 준다(넘김은 목록에서 빼고, 관심은 응답 대기로 보인다. 서로 관심이면 협업 id를 모르는 채
        // 응답 대기로 보이지만 곧 열리는 05가 알려 준다).
        final next = [
          for (final c in current.cards)
            if (c == card)
              if (outcome == SwipeOutcome.pass)
                ...const <InterestCard>[]
              else
                c.copyWith(
                  state: result.matched
                      ? InterestState.mutual
                      : InterestState.waiting,
                  collaborationId: result.collaborationId,
                )
            else
              c,
        ];
        state = AsyncData(
          _merge(current, next).copyWith(notice: _notice(message)),
        );
      }
    }
    return result.matched ? result.collaborationId : null;
  }

  /// 목록을 다시 읽는다(다른 화면에서 돌아온 뒤).
  Future<void> refresh() async {
    final fresh = await _reload();
    final current = state.value;
    if (!ref.mounted || fresh == null || current == null) return;
    state = AsyncData(_merge(current, fresh));
  }

  Future<List<InterestCard>?> _reload() async {
    try {
      return await ref.read(interestsRepositoryProvider).fetchSaved();
    } catch (_) {
      return null;
    }
  }

  InterestsState _merge(InterestsState current, List<InterestCard> fresh) =>
      current.copyWith(cards: fresh);

  /// 05에 필요한 정보를 읽는다. 실패하면 던진다.
  Future<MatchInfo> loadMatch(String collaborationId) =>
      ref.read(interestsRepositoryProvider).fetchMatch(collaborationId);

  /// 안내 문구를 띄운다.
  void showNotice(String message) {
    final current = state.value;
    if (current == null) return;
    state = AsyncData(current.copyWith(notice: _notice(message)));
  }

  /// 3초가 지났을 때. 그 사이 새 알림이 떴으면([serial]이 다르면) 건드리지 않는다.
  void dismissNotice(int serial) {
    final current = state.value;
    if (current == null || current.notice?.serial != serial) return;
    state = AsyncData(current.copyWith(clearNotice: true));
  }

  void reload() => ref.invalidateSelf();
}
