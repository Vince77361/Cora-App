import 'dart:async';
import 'dart:math' as math;

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../auth/domain/current_user_provider.dart';
import '../../../blog_import/domain/blog_import_repository.dart';
import '../../../blog_import/domain/blog_photo_import.dart';
import '../../../instagram_connect/domain/instagram_repository.dart';
import '../../domain/featured_post.dart';
import '../../domain/featured_posts_repository.dart';
import '../featured_posts_text.dart';

/// 대표 게시물 화면의 상태. [items]가 화면에 보이는 목록(저장 전의 바뀜 포함), [original]이 서버에 저장된 목록이다.
class FeaturedPostsState {
  const FeaturedPostsState({
    required this.items,
    required this.original,
    this.instagramHandle,
    this.saving = false,
    this.error,
  });

  final List<FeaturedPost> items;
  final List<FeaturedPost> original;

  /// 연동한 인스타그램 아이디(@ 없음). 연동하지 않았으면 null.
  final String? instagramHandle;
  final bool saving;

  /// 저장 실패 안내(서버 문구 또는 일반 문구).
  final String? error;

  bool get instagramConnected => instagramHandle != null;

  /// 저장하지 않은 바뀜이 있다(순서, 교체, 추가, 뺌). 저장된 행은 ID로, 초안은 늘 다른 것으로 본다.
  bool get dirty {
    if (items.length != original.length) return true;
    for (var i = 0; i < items.length; i++) {
      final id = items[i].id;
      if (id == null || id != original[i].id) return true;
    }
    return false;
  }

  /// 더 담을 수 있는 수. 한도가 4였을 때 4개를 골라 둔 크리에이터는 한도를 넘어도 음수가 되지 않게 0이다.
  int get remaining => math.max(0, FeaturedPostLimits.maxPosts - items.length);

  /// 한도를 넘어 남에게 보이지 않는 줄이 있다(이미 4개를 골라 둔 크리에이터). 하나를 빼기 전에는 저장할 수 없다.
  bool get hasHidden => items.length > FeaturedPostLimits.maxPosts;

  /// 이미 대표 게시물인 인스타그램 게시물 ID. 저장된 것과 화면에 있는 초안 모두다(서버는 저장된 것을 다시 가져오지 못하게
  /// 막으므로, 화면에서 뺀 것도 저장하기 전에는 다시 고를 수 없다).
  Set<String> get importedInstagramIds => {
    for (final post in [...original, ...items]) ?post.instagramMediaId,
  };

  FeaturedPostsState copyWith({
    List<FeaturedPost>? items,
    List<FeaturedPost>? original,
    String? instagramHandle,
    bool clearInstagram = false,
    bool? saving,
    String? error,
    bool clearError = false,
  }) => FeaturedPostsState(
    items: items ?? this.items,
    original: original ?? this.original,
    instagramHandle: clearInstagram
        ? null
        : (instagramHandle ?? this.instagramHandle),
    saving: saving ?? this.saving,
    error: clearError ? null : (error ?? this.error),
  );
}

/// `블로그에서 고르기`(와 교체)를 눌렀을 때 갈 곳(설계 5-2.2). 확인 여부는 본인 프로필 모델에 따로 두지 않고 확인 API의
/// `verified`로 본다(코드 받기는 여러 번 불러도 같은 코드와 지금 상태를 돌려준다).
enum BlogEntry {
  /// 프로필에 블로그 아이디가 없다. 안내와 `프로필 고치기`.
  needsBlogId,

  /// 아이디는 있지만 본인 확인 전이다. 본인 확인 화면으로.
  verify,

  /// 본인 확인이 끝났다. 가져오기 화면으로.
  pick,
}

/// 크리에이터 프로필 설정 화면(`대표 게시물 n / 3` 줄)과 대표 게시물 화면이 함께 쓴다. 자동 재시도는 끈다.
final featuredPostsViewModelProvider =
    AsyncNotifierProvider.autoDispose<
      FeaturedPostsViewModel,
      FeaturedPostsState
    >(FeaturedPostsViewModel.new, retry: (_, _) => null);

class FeaturedPostsViewModel extends AsyncNotifier<FeaturedPostsState> {
  FeaturedPostsRepository get _repo =>
      ref.read(featuredPostsRepositoryProvider);

  @override
  Future<FeaturedPostsState> build() async {
    ref.watch(currentUserIdProvider);
    final posts = await _repo.fetchMine();
    return FeaturedPostsState(
      items: posts,
      original: posts,
      instagramHandle: await _instagramHandle(),
    );
  }

  /// 연동 여부를 읽지 못해도 대표 게시물은 보여야 하므로 실패는 "연동 안 됨"으로 본다.
  Future<String?> _instagramHandle() async {
    try {
      return (await ref.read(instagramRepositoryProvider).fetch())?.handle;
    } on InstagramFailure {
      return null;
    }
  }

  /// 연동 화면을 다녀온 뒤 연동 여부를 다시 읽는다.
  Future<void> refreshInstagram() async {
    final handle = await _instagramHandle();
    final current = state.value;
    if (!ref.mounted || current == null) return;
    state = AsyncData(
      handle == null
          ? current.copyWith(clearInstagram: true)
          : current.copyWith(instagramHandle: handle),
    );
  }

  // 저장 중에는 목록을 바꾸지 않는다. 바꾼 뒤에는 지난 오류 안내를 지운다.
  void _edit(FeaturedPostsState Function(FeaturedPostsState) f) {
    final current = state.value;
    if (current == null || current.saving) return;
    state = AsyncData(f(current).copyWith(clearError: true));
  }

  /// 뒤에 붙인다. 한도를 넘는 것은 담지 않는다(화면이 먼저 막는다).
  void addAll(List<FeaturedPost> posts) => _edit(
    (s) => s.copyWith(
      items: [...s.items, ...posts].take(FeaturedPostLimits.maxPosts).toList(),
    ),
  );

  /// [index] 자리의 게시물을 [post]로 바꾼다(인스타·사진첩에서 골라 교체).
  void replaceAt(int index, FeaturedPost post) => _edit((s) {
    if (index < 0 || index >= s.items.length) return s;
    return s.copyWith(items: [...s.items]..[index] = post);
  });

  /// 블로그에서 가져온 초안을 담는다([replaceIndex]가 있으면 그 자리 교체, 아니면 뒤에 붙임). 서버가 받지 못한 사진이
  /// 있으면 아래 안내(`사진 {n}장은 가져오지 못했어요.`)를 남긴다 — 담기가 지난 안내를 지우므로 담은 뒤에 남긴다.
  void addFromBlog(BlogPhotoImport result, {int? replaceIndex}) {
    final drafts = result.drafts;
    if (drafts.isNotEmpty) {
      if (replaceIndex != null) {
        replaceAt(replaceIndex, drafts.first);
      } else {
        addAll(drafts);
      }
    }
    final current = state.value;
    if (result.failedCount <= 0 || current == null || current.saving) return;
    // 같은 문구가 연달아 와도 화면이 새 실패로 알아보게, 남아 있는 지난 안내를 먼저 비운다.
    final message = FeaturedPostsText.blogPhotosFailed(result.failedCount);
    if (current.error == message) {
      state = AsyncData(current.copyWith(clearError: true));
    }
    state = AsyncData(state.value!.copyWith(error: message));
  }

  void moveToFront(int index) => reorder(index, 0);

  void removeAt(int index) => _edit((s) {
    if (index < 0 || index >= s.items.length) return s;
    return s.copyWith(items: [...s.items]..removeAt(index));
  });

  /// [oldIndex]의 게시물을 [newIndex] 자리로 옮긴다(끌어 놓은 자리가 곧 새 번호이고 나머지는 한 칸씩 밀린다).
  void reorder(int oldIndex, int newIndex) => _edit((s) {
    final n = s.items.length;
    if (oldIndex < 0 || oldIndex >= n || newIndex < 0 || newIndex >= n) {
      return s;
    }
    if (oldIndex == newIndex) return s;
    final next = [...s.items];
    next.insert(newIndex, next.removeAt(oldIndex));
    return s.copyWith(items: next);
  });

  /// `블로그에서 고르기`로 갈 곳. 서버에 닿지 못했거나 거절되면 아래 안내([FeaturedPostsState.error])를 보이고 null이다.
  Future<BlogEntry?> blogEntry() async {
    final current = state.value;
    if (current == null || current.saving) return null;
    // 시도를 시작할 때 지난 안내를 비운다. 같은 실패가 연달아 나도 화면이 새 실패로 알아본다.
    if (current.error != null) {
      state = AsyncData(current.copyWith(clearError: true));
    }
    try {
      final v = await ref
          .read(blogImportRepositoryProvider)
          .startVerification();
      return v.verified ? BlogEntry.pick : BlogEntry.verify;
    } on BlogImportFailure catch (failure) {
      if (failure.kind == BlogImportFailureKind.noBlogId) {
        return BlogEntry.needsBlogId;
      }
      final latest = state.value;
      if (!ref.mounted || latest == null) return null;
      final message = failure.message;
      state = AsyncData(
        latest.copyWith(
          error: (message == null || message.trim().isEmpty)
              ? FeaturedPostsText.importFailed
              : message,
        ),
      );
      return null;
    }
  }

  /// 저장하지 않은 바뀜을 버리고 서버에 있는 목록([FeaturedPostsState.original])으로 되돌린다. 프로필 설정 화면이 이
  /// autoDispose provider를 계속 보고 있어 화면을 나가도 상태가 남으므로, `저장 안 함`을 고른 쪽이 직접 부른다.
  /// 저장 중에는 되돌리지 않는다.
  void discard() {
    final current = state.value;
    if (current == null || current.saving) return;
    state = AsyncData(
      current.copyWith(items: current.original, clearError: true),
    );
  }

  /// 목록 전체를 한 번에 저장한다. 저장되면(또는 바뀐 것이 없으면) true. 실패하면 목록을 그대로 두고 false.
  Future<bool> save() async {
    final current = state.value;
    if (current == null || current.saving) return false;
    if (!current.dirty) return true;
    // 한도를 넘는 줄이 남아 있으면 서버가 400으로 막는다. 부르기 전에 이유를 보인다.
    if (current.hasHidden) {
      state = AsyncData(
        current.copyWith(error: FeaturedPostsText.hiddenPostHint),
      );
      return false;
    }
    state = AsyncData(current.copyWith(saving: true, clearError: true));
    try {
      final saved = await _repo.replaceMine(current.items);
      if (!ref.mounted) return true;
      state = AsyncData(
        current.copyWith(
          items: saved,
          original: saved,
          saving: false,
          // current는 시작하기 전 상태라 지난 실패 문구가 남아 있다. 성공했는데 그 문구가 다시 뜨지 않게 비운다.
          clearError: true,
        ),
      );
      return true;
    } catch (error) {
      if (!ref.mounted) return false;
      final message = error is FeaturedPostsFailure ? error.message : null;
      state = AsyncData(
        current.copyWith(
          saving: false,
          error: (message == null || message.trim().isEmpty)
              ? FeaturedPostsText.saveFailed
              : message,
        ),
      );
      return false;
    }
  }
}
