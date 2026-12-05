import 'package:flutter_riverpod/flutter_riverpod.dart';

/// 이번 실행 동안 내가 신고한(이미 신고했거나 없어진 것까지 포함해 목록에서 빼도 되는) 대표 게시물 id.
///
/// 신고는 어느 화면(릴스 칸, 프로필 크게 보기)에서든 할 수 있고, 그 결과를 다른 화면이 알아야 한다: 크게 보기에서
/// 신고하고 돌아온 릴스 피드가 방금 신고한 칸을 그대로 두면 안 된다. 서버도 다시 읽을 때 신고자에게서 그 칸을 빼지만
/// 앱의 메모리 목록은 그때까지 모르므로, 신고 시트가 여기에 넣고 목록을 쥔 쪽이 듣고 거른다. 앱을 다시 켜면 비운다.
final reportedPostIdsProvider = NotifierProvider<ReportedPostIds, Set<String>>(
  ReportedPostIds.new,
);

class ReportedPostIds extends Notifier<Set<String>> {
  @override
  Set<String> build() => const {};

  void add(String postId) {
    if (state.contains(postId)) return;
    state = {...state, postId};
  }
}
