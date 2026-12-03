import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/place_link_card.dart';
import '../../domain/place_link_repository.dart';

/// 답하지 않은 확인 카드 목록(게시글 목록 화면의 맨 위). 화면을 떠나면 버리고 다시 열면 새로 읽는다.
final pendingPlaceLinksViewModelProvider =
    AsyncNotifierProvider.autoDispose<
      PendingPlaceLinksViewModel,
      List<PlaceLinkCard>
    >(PendingPlaceLinksViewModel.new, retry: (_, _) => null);

class PendingPlaceLinksViewModel extends AsyncNotifier<List<PlaceLinkCard>> {
  /// 서버에 닿지 못했을 때의 문구(A2의 같은 상황과 같다).
  static const unreachable = '서버에 연결하지 못했어요.';

  @override
  Future<List<PlaceLinkCard>> build() =>
      ref.read(placeLinkRepositoryProvider).pending();

  /// [id] 카드에 답한다. [yes]이면 `맞아요`, 아니면 `아니에요`다.
  ///
  /// 성공하면 카드가 목록에서 빠지고 null을 돌려준다. 실패하면 카드는 그대로 두고 화면이 보일 문구를
  /// 돌려준다: 서버가 보낸 문구(`이미 답한 확인이에요.` 등)가 있으면 그대로, 없으면 [unreachable]이다.
  Future<String?> answer(String id, bool yes) async {
    final repo = ref.read(placeLinkRepositoryProvider);
    try {
      if (yes) {
        await repo.confirm(id);
      } else {
        await repo.reject(id);
      }
    } on PlaceLinkFailure catch (failure) {
      return placeLinkFailureMessage(failure);
    }
    final current = state.value;
    if (ref.mounted && current != null) {
      state = AsyncData([
        for (final card in current)
          if (card.id != id) card,
      ]);
    }
    return null;
  }
}

/// 답이 거절됐을 때 화면이 보일 문구. 서버가 보낸 문구가 있으면 그대로, 없으면 [PendingPlaceLinksViewModel.unreachable]이다.
String placeLinkFailureMessage(PlaceLinkFailure failure) =>
    failure.message ?? PendingPlaceLinksViewModel.unreachable;
