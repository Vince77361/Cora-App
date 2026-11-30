import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../auth/domain/current_user_provider.dart';
import '../../domain/collaboration.dart';
import '../../domain/collaboration_repository.dart';

/// 받은 오퍼 화면 `진행 중` 탭의 협업 목록과 요약 상자의 두 수. 화면이 열려 있는 동안만 살아 있고, 다시
/// 열면 서버에서 새로 읽는다. 제출·취소로 협업이 바뀌면 다른 화면이 이것을 무효화한다. Riverpod의 자동
/// 재시도는 끈다.
///
/// 진행 중인 협업 뒤에, 정산은 끝났지만 지급이 아직 안 끝난 협업(계좌 등록 전, 지급 대기, 지급 실패)을
/// 이어 붙인다. 서버의 진행 중 목록은 정산 완료를 빼므로 이 줄들이 없으면 크리에이터가 계좌를 등록하러
/// 갈 입구가 앱 안에 없다.
///
/// 서버는 통합 2 전까지 브랜드 협업도 내려 준다. 그 줄을 열 화면이 없어서 줄도 수도 가게 오퍼만 센다.
final collaborationListViewModelProvider =
    AsyncNotifierProvider.autoDispose<
      CollaborationListViewModel,
      CollaborationListState
    >(CollaborationListViewModel.new, retry: (_, _) => null);

/// 진행 중 탭의 줄과 요약 상자의 `진행 중`·`올린 게시물 조회수`.
class CollaborationListState {
  const CollaborationListState({
    required this.rows,
    required this.activeCount,
    required this.totalViews,
  });

  /// 탭에 보이는 줄: 진행 중인 가게 오퍼 + 지급을 기다리는 끝난 가게 오퍼.
  final List<Collaboration> rows;

  /// 서버가 진행 중이라 한 가게 오퍼의 수. 지급 대기 줄은 일이 끝난 협업이라 탭에 보여도 세지 않는다(설계 F12).
  final int activeCount;

  /// 진행 중과 끝난 가게 오퍼 전체의 지금 조회수 합. 아직 조회수가 없는 협업은 0으로 센다(설계 F12).
  /// 끝난 목록을 읽지 못하면 null이다(요약 상자가 `–`를 보인다).
  final int? totalViews;
}

class CollaborationListViewModel extends AsyncNotifier<CollaborationListState> {
  @override
  Future<CollaborationListState> build() async {
    ref.watch(currentUserIdProvider);
    final repo = ref.read(collaborationRepositoryProvider);
    final activeFuture = repo.fetchActive();
    // 끝난 목록을 못 읽어도 진행 중 목록은 보이게 한다(홈의 협업 읽기와 같은 방식). 그때 조회수 합은
    // 모른다고 둔다. 진행 중인 것만 더한 작은 수를 보이면 크리에이터가 그것을 사실로 읽는다(설계 4).
    final doneFuture = repo.fetchDone().then<List<Collaboration>?>(
      (list) => list,
      onError: (Object _) => null,
    );
    final active = (await activeFuture).where((c) => c.isStoreOffer).toList();
    final done = (await doneFuture)?.where((c) => c.isStoreOffer).toList();
    return CollaborationListState(
      rows: [
        ...active,
        // 지급이 끝나면(done) 목록에서 빠진다.
        for (final c in done ?? const <Collaboration>[])
          if (_awaitsPayout(c)) c,
      ],
      activeCount: active.length,
      totalViews: done == null
          ? null
          : [
              ...active,
              ...done,
            ].fold<int>(0, (sum, c) => sum + (c.currentViews ?? 0)),
    );
  }

  static bool _awaitsPayout(Collaboration c) =>
      c.stage == CollaborationStage.settled &&
      switch (c.payoutStatus) {
        PayoutStatus.needsAccount ||
        PayoutStatus.pending ||
        PayoutStatus.failed => true,
        PayoutStatus.none || PayoutStatus.done => false,
      };
}
