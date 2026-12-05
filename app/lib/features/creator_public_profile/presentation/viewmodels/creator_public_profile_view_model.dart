import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../reports/domain/reported_post_ids.dart';
import '../../domain/creator_public_profile.dart';
import '../../domain/creator_public_profile_repository.dart';

/// 프로필 화면의 값. 볼 수 없는 크리에이터(404)는 실패와 달리 다시 시도해도 같아서 오류가 아니라 이 값의
/// [notFound]로 구분한다.
class CreatorPublicProfileState {
  const CreatorPublicProfileState.found(CreatorPublicProfile this.profile);
  const CreatorPublicProfileState.notFound() : profile = null;

  final CreatorPublicProfile? profile;

  bool get notFound => profile == null;
}

/// 크리에이터마다 하나씩 만들고 화면을 떠나면 버린다. 실패는 자동으로 다시 읽지 않고 오류 화면의 `다시 시도`를
/// 누를 때만 다시 읽는다(재시도가 끝날 때까지 로딩으로 남지 않게).
final creatorPublicProfileViewModelProvider = AsyncNotifierProvider.autoDispose
    .family<CreatorPublicProfileViewModel, CreatorPublicProfileState, String>(
      CreatorPublicProfileViewModel.new,
      retry: (_, _) => null,
    );

class CreatorPublicProfileViewModel
    extends AsyncNotifier<CreatorPublicProfileState> {
  CreatorPublicProfileViewModel(this.creatorId);

  final String creatorId;

  @override
  Future<CreatorPublicProfileState> build() async {
    // 크게 보기에서 신고하면 신고 시트가 세션 목록에 남기고, 프로필과 크게 보기가 이 값을 같이 보고 그 게시물을 뺀다.
    ref.listen(reportedPostIdsProvider, (previous, next) {
      for (final id in next.difference(previous ?? const <String>{})) {
        removePost(id);
      }
    });
    try {
      var profile = await ref
          .read(creatorPublicProfileRepositoryProvider)
          .fetch(creatorId);
      // 다시 읽은 프로필에도 이미 신고한 게시물은 넣지 않는다(서버 반영 전에 읽었을 수 있다).
      for (final id in ref.read(reportedPostIdsProvider)) {
        profile = profile.withoutPost(id);
      }
      return CreatorPublicProfileState.found(profile);
    } on CreatorPublicProfileNotFound {
      return const CreatorPublicProfileState.notFound();
    }
  }

  void reload() => ref.invalidateSelf();

  /// 신고한 대표 게시물을 화면에서 바로 뺀다(프로필과 크게 보기가 함께 이 값을 본다).
  void removePost(String postId) {
    final profile = state.value?.profile;
    if (profile == null) return;
    state = AsyncData(
      CreatorPublicProfileState.found(profile.withoutPost(postId)),
    );
  }
}
