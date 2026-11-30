import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/bid_repository.dart';
import '../../domain/bid_result.dart';

/// 입찰 결과(B7). 화면을 떠나면 버리고 다시 열 때 이번 주 결과를 새로 읽는다.
final bidResultsViewModelProvider =
    AsyncNotifierProvider.autoDispose<BidResultsViewModel, BidResults>(
      BidResultsViewModel.new,
      retry: (_, _) => null,
    );

class BidResultsViewModel extends AsyncNotifier<BidResults> {
  BidRepository get _repo => ref.read(bidRepositoryProvider);

  @override
  Future<BidResults> build() => _repo.fetchResults();

  /// 결제·진행 화면에서 돌아왔을 때 다시 읽는다(결제했으면 줄이 `결제했어요`로 바뀐다). 실패하면 지금 줄을
  /// 그대로 둔다. 화면에 이미 보이는 결과를 오류 화면으로 덮을 만큼의 일이 아니라서다.
  Future<void> refresh() async {
    final BidResults fresh;
    try {
      fresh = await _repo.fetchResults();
    } on Exception {
      return;
    }
    // 기다리는 사이 화면이 닫혀 이 뷰모델이 버려졌으면 상태에 손대지 않는다(riverpod이 던진다).
    if (!ref.mounted) return;
    state = AsyncData(fresh);
  }
}
