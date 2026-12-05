import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../auth/domain/current_user_provider.dart';

/// 이번 실행 동안 내가 신고한(이미 신고했거나 없어진 것까지 포함해 목록에서 빼도 되는) 대표 게시물 id.
///
/// 신고는 어느 화면(릴스 칸, 프로필 크게 보기)에서든 할 수 있고, 그 결과를 다른 화면이 알아야 한다: 크게 보기에서
/// 신고하고 돌아온 릴스 피드가 방금 신고한 칸을 그대로 두면 안 된다. 서버도 다시 읽을 때 신고자에게서 그 칸을 빼지만
/// 앱의 메모리 목록은 그때까지 모르므로, 신고 시트가 여기에 넣고 목록을 쥔 쪽이 듣고 거른다. 앱을 다시 켜거나 로그인한 계정이 바뀌면 비운다.
final reportedPostIdsProvider = NotifierProvider<ReportedPostIds, Set<String>>(
  ReportedPostIds.new,
);

class ReportedPostIds extends Notifier<Set<String>> {
  @override
  Set<String> build() {
    // 신고 목록은 계정의 것이다. 로그아웃 뒤 다른 계정으로 들어와도 앱을 다시 켜지 않으면 이전 계정이
    // 신고한 칸이 새 계정의 릴스·프로필에서 계속 숨겨지므로, 사용자가 바뀔 때 목록을 새로 시작한다.
    ref.watch(currentUserIdProvider);
    return const {};
  }

  void add(String postId) {
    if (state.contains(postId)) return;
    state = {...state, postId};
  }
}
