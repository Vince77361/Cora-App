import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../proposals/domain/proposal.dart';
import '../../domain/creator_interests_repository.dart';

/// 크리에이터 03의 세 칸(캔버스 이름 그대로). `저장`은 늘 비고, `보낸 관심`은 지원한 가게, `보낸 제안`은 내가 먼저
/// 보낸 제안(F6)이다(광고주 통합 1, M18).
enum InterestTab {
  saved,
  sent,
  proposals;

  /// `?tab=` 쿼리 값. 모르는 값은 저장 탭이다. 옛 값(`held`는 저장, `mutual`은 보낸 관심, `offers`는 보낸 제안)도
  /// 새 탭으로 읽는다.
  static InterestTab fromQuery(String? value) => switch (value) {
    'sent' || 'mutual' => InterestTab.sent,
    'proposals' || 'offers' => InterestTab.proposals,
    _ => InterestTab.saved,
  };
}

class InterestsState {
  const InterestsState({
    required this.applied,
    required this.proposals,
    this.tab = InterestTab.saved,
  });

  /// 저장한 가게. 서버에 크리에이터의 가게 저장이 없어 늘 빈 목록이다.
  List<AppliedStore> get saved => const [];

  /// 보낸 관심: 지원한 가게(서버 순서).
  final List<AppliedStore> applied;

  /// 보낸 제안: 내가 먼저 보낸 제안(서버 순서).
  final List<ProposalRow> proposals;
  final InterestTab tab;

  int count(InterestTab tab) => switch (tab) {
    InterestTab.saved => saved.length,
    InterestTab.sent => applied.length,
    InterestTab.proposals => proposals.length,
  };

  InterestsState copyWith({
    List<AppliedStore>? applied,
    List<ProposalRow>? proposals,
    InterestTab? tab,
  }) => InterestsState(
    applied: applied ?? this.applied,
    proposals: proposals ?? this.proposals,
    tab: tab ?? this.tab,
  );
}

/// 03을 여는 방식. [tab]은 처음 고를 탭이다(`?tab=`).
typedef InterestsScope = ({InterestTab tab});

/// 03의 상태. 화면을 떠나면 버리고 다시 열 때 목록을 새로 읽는다.
final interestsViewModelProvider = AsyncNotifierProvider.autoDispose
    .family<InterestsViewModel, InterestsState, InterestsScope>(
      InterestsViewModel.new,
      // 실패는 자동으로 다시 읽지 않고 `다시 시도`를 누를 때만 읽는다.
      retry: (_, _) => null,
    );

class InterestsViewModel extends AsyncNotifier<InterestsState> {
  InterestsViewModel(this.scope);

  final InterestsScope scope;

  @override
  Future<InterestsState> build() async {
    final lists = await _fetch();
    return InterestsState(
      applied: lists.applied,
      proposals: lists.proposals,
      tab: scope.tab,
    );
  }

  /// 두 목록을 나란히 읽는다. 하나라도 실패하면 03 전체가 다시 시도 상태다(두 칸이 한 화면의 본문이다).
  /// `Future.wait`는 첫 실패를 감싸지 않고 그대로 던진다.
  Future<({List<AppliedStore> applied, List<ProposalRow> proposals})>
  _fetch() async {
    final repo = ref.read(creatorInterestsRepositoryProvider);
    final results = await Future.wait<Object>([
      repo.fetchAppliedStores(),
      repo.fetchSentProposals(),
    ]);
    return (
      applied: results[0] as List<AppliedStore>,
      proposals: results[1] as List<ProposalRow>,
    );
  }

  void selectTab(InterestTab tab) {
    final current = state.value;
    if (current == null || current.tab == tab) return;
    state = AsyncData(current.copyWith(tab: tab));
  }

  /// 가게 상세나 제안 상세에서 돌아온 뒤 목록을 다시 읽는다(그 사이 지원하거나 제안했을 수 있다). 실패하면 보던
  /// 목록을 그대로 둔다.
  Future<void> refresh() async {
    try {
      final fresh = await _fetch();
      final current = state.value;
      if (!ref.mounted || current == null) return;
      state = AsyncData(
        current.copyWith(applied: fresh.applied, proposals: fresh.proposals),
      );
    } catch (_) {
      // 보던 값 유지.
    }
  }

  void reload() => ref.invalidateSelf();
}
