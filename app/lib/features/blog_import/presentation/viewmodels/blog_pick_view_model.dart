import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../auth/domain/current_user_provider.dart';
import '../../../featured_posts/presentation/featured_posts_text.dart';
import '../../domain/blog_import_repository.dart';
import '../../domain/blog_photo_import.dart';
import '../../domain/blog_post_candidate.dart';
import '../../domain/naver_image_hosts.dart';
import '../blog_import_text.dart';

/// 사진 칸을 눌렀을 때의 결과. 한도를 넘으면 화면이 기존 `pickLimit` 안내를 띄운다.
enum BlogPickToggle { picked, unpicked, limitReached, ignored }

/// 블로그에서 가져오기 화면의 상태.
class BlogPickState {
  const BlogPickState({
    required this.posts,
    required this.limit,
    this.picked = const [],
    this.rightsConfirmed = false,
    this.busy = false,
    this.error,
  });

  final List<BlogPostCandidate> posts;

  /// 고를 수 있는 수(대표 게시물 화면이 넘긴 남은 칸, 교체면 1).
  final int limit;

  /// 고른 사진, 누른 차례대로.
  final List<BlogPhotoPick> picked;

  /// `내가 찍었거나 써도 되는 사진이에요` 체크.
  final bool rightsConfirmed;

  /// 서버가 사진을 복사하는 중.
  final bool busy;

  /// 가져오기 실패 안내(아래 고정 영역).
  final String? error;

  bool get canAdd => picked.isNotEmpty && rightsConfirmed && !busy;

  /// 고른 차례(1부터). 안 골랐으면 null.
  int? orderOf(String postLink, String imageUrl) {
    final i = picked.indexOf(
      BlogPhotoPick(postLink: postLink, imageUrl: imageUrl),
    );
    return i < 0 ? null : i + 1;
  }

  BlogPickState copyWith({
    List<BlogPhotoPick>? picked,
    bool? rightsConfirmed,
    bool? busy,
    String? error,
    bool clearError = false,
  }) => BlogPickState(
    posts: posts,
    limit: limit,
    picked: picked ?? this.picked,
    rightsConfirmed: rightsConfirmed ?? this.rightsConfirmed,
    busy: busy ?? this.busy,
    error: clearError ? null : (error ?? this.error),
  );
}

/// 인자는 남은 칸 수. 화면을 닫으면 버리고(다시 열면 서버 캐시나 RSS를 다시 읽는다), 자동 재시도는 끈다
/// (RSS 읽기는 사용자별 10분 5번이라 `다시 시도`를 눌렀을 때만 읽는다).
final blogPickViewModelProvider = AsyncNotifierProvider.autoDispose
    .family<BlogPickViewModel, BlogPickState, int>(
      BlogPickViewModel.new,
      retry: (_, _) => null,
    );

class BlogPickViewModel extends AsyncNotifier<BlogPickState> {
  BlogPickViewModel(this.slots);

  final int slots;

  BlogImportRepository get _repo => ref.read(blogImportRepositoryProvider);

  @override
  Future<BlogPickState> build() async {
    ref.watch(currentUserIdProvider);
    final posts = await _repo.listPosts();
    return BlogPickState(posts: posts, limit: slots < 0 ? 0 : slots);
  }

  /// 이 사진을 고를 수 있는지. 미리 보기 호스트가 허용 목록에 없거나(서버를 믿지 않는 이중 검사) 글 제목이 비어
  /// 저장할 한 줄 설명이 없으면 고를 수 없다.
  static bool pickable(BlogPostCandidate post, String imageUrl) =>
      post.hasCaption && isAllowedNaverImageUrl(imageUrl);

  /// [post]의 [imageUrl] 칸을 누른다. 고를 수 없는 칸은 무시하고, 남은 칸을 넘는 새 칸은
  /// [BlogPickToggle.limitReached].
  BlogPickToggle toggle(BlogPostCandidate post, String imageUrl) {
    final s = state.value;
    if (s == null || s.busy || !pickable(post, imageUrl)) {
      return BlogPickToggle.ignored;
    }
    final pick = BlogPhotoPick(postLink: post.link, imageUrl: imageUrl);
    if (s.picked.contains(pick)) {
      state = AsyncData(
        s.copyWith(
          picked: [
            for (final p in s.picked)
              if (p != pick) p,
          ],
          clearError: true,
        ),
      );
      return BlogPickToggle.unpicked;
    }
    if (s.picked.length >= s.limit) return BlogPickToggle.limitReached;
    state = AsyncData(
      s.copyWith(picked: [...s.picked, pick], clearError: true),
    );
    return BlogPickToggle.picked;
  }

  void setRightsConfirmed(bool value) {
    final s = state.value;
    if (s == null || s.busy) return;
    state = AsyncData(s.copyWith(rightsConfirmed: value, clearError: true));
  }

  /// 고른 사진을 서버로 가져온다. 하나라도 가져오면 초안과 못 가져온 수를 돌려주고(화면이 이 값으로 닫힌다), 모두
  /// 못 가져왔거나 거절되면 안내를 남기고 null이다(고른 것은 그대로 두어 다시 누를 수 있다).
  Future<BlogPhotoImport?> importPicked() async {
    final s = state.value;
    if (s == null || !s.canAdd) return null;
    state = AsyncData(s.copyWith(busy: true, clearError: true));
    try {
      final result = await _repo.importPhotos(
        s.picked,
        rightsConfirmed: s.rightsConfirmed,
      );
      if (!ref.mounted) return result.drafts.isEmpty ? null : result;
      if (result.drafts.isEmpty) {
        state = AsyncData(
          s.copyWith(
            busy: false,
            error: FeaturedPostsText.blogPhotosFailed(result.failedCount),
          ),
        );
        return null;
      }
      // s는 시작하기 전 상태라 지난 실패 문구가 남아 있을 수 있다. 성공했는데 그 문구가 다시 뜨지 않게 비운다.
      state = AsyncData(s.copyWith(busy: false, clearError: true));
      return result;
    } catch (error) {
      if (!ref.mounted) return null;
      state = AsyncData(s.copyWith(busy: false, error: errorText(error)));
      return null;
    }
  }

  /// 목록·가져오기 실패의 안내(설계 5-2.5). 서버 4xx 문구(본인 확인 전·블로그 없음·너무 자주 등)는 그대로, 서버 오류
  /// (네이버 쪽 실패를 서버가 500으로 보낸다)는 네이버 연결 문구, 우리 서버에 닿지 못했으면 기존 F8 연결 문구다.
  static String errorText(Object error) {
    if (error is! BlogImportFailure) return FeaturedPostsText.importFailed;
    final message = error.message;
    final hasMessage = message != null && message.trim().isNotEmpty;
    return switch (error.kind) {
      BlogImportFailureKind.network => BlogImportText.connectionUnstable,
      BlogImportFailureKind.server => BlogImportText.naverUnavailable,
      _ when hasMessage => message,
      BlogImportFailureKind.rateLimited => BlogImportText.rateLimited,
      _ => FeaturedPostsText.importFailed,
    };
  }
}
