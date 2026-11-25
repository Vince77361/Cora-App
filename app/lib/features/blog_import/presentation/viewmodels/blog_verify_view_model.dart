import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../auth/domain/current_user_provider.dart';
import '../../domain/blog_import_repository.dart';
import '../../domain/blog_verification.dart';
import '../blog_import_text.dart';

/// 블로그 본인 확인 화면의 상태.
class BlogVerifyState {
  const BlogVerifyState({
    required this.verification,
    this.checking = false,
    this.notFound = false,
    this.error,
  });

  final BlogVerification verification;

  /// `확인하기`를 눌러 서버가 RSS를 읽는 중.
  final bool checking;

  /// 방금 확인했지만 소개글에서 코드를 찾지 못했다.
  final bool notFound;

  /// 확인하기 실패 안내(5-2.5 문구 또는 서버 문구).
  final String? error;

  bool get verified => verification.verified;

  BlogVerifyState copyWith({
    BlogVerification? verification,
    bool? checking,
    bool? notFound,
    String? error,
    bool clearError = false,
  }) => BlogVerifyState(
    verification: verification ?? this.verification,
    checking: checking ?? this.checking,
    notFound: notFound ?? this.notFound,
    error: clearError ? null : (error ?? this.error),
  );
}

/// 화면을 닫으면 버린다(다시 열면 서버의 지금 상태를 읽는다). 자동 재시도는 끈다(`다시 시도`가 있다).
final blogVerifyViewModelProvider =
    AsyncNotifierProvider.autoDispose<BlogVerifyViewModel, BlogVerifyState>(
      BlogVerifyViewModel.new,
      retry: (_, _) => null,
    );

class BlogVerifyViewModel extends AsyncNotifier<BlogVerifyState> {
  BlogImportRepository get _repo => ref.read(blogImportRepositoryProvider);

  /// 열 때 코드를 받는다. 서버는 이미 받은 코드와 확인 여부를 그대로 돌려주므로 여러 번 열어도 코드가 바뀌지 않는다.
  /// 아이디가 없으면 [BlogImportFailure]가 그대로 오류 상태가 되어 화면이 프로필 고치기를 보인다.
  @override
  Future<BlogVerifyState> build() async {
    ref.watch(currentUserIdProvider);
    return BlogVerifyState(verification: await _repo.startVerification());
  }

  /// 서버가 RSS를 한 번 읽어 소개글에서 코드를 찾는다. 누를 때만 읽는다(속도 제한 10분 5번이 서버에 있다).
  Future<void> check() async {
    final current = state.value;
    if (current == null || current.checking || current.verified) return;
    state = AsyncData(
      current.copyWith(checking: true, notFound: false, clearError: true),
    );
    try {
      final v = await _repo.checkVerification();
      if (!ref.mounted) return;
      state = AsyncData(
        current.copyWith(
          verification: v,
          checking: false,
          notFound: !v.verified,
          clearError: true,
        ),
      );
    } on BlogImportFailure catch (failure) {
      if (!ref.mounted) return;
      state = AsyncData(
        current.copyWith(checking: false, error: checkErrorText(failure)),
      );
    }
  }

  /// 확인하기 실패의 안내(설계 5-2.5). 블로그 없음·너무 자주·그 밖의 4xx는 서버 문구를 그대로, 서버 오류(네이버 쪽
  /// 실패를 서버가 500으로 보낸다)는 네이버 연결 문구, 우리 서버에 닿지 못했으면 연결 문구다.
  static String checkErrorText(BlogImportFailure failure) {
    final message = failure.message;
    return switch (failure.kind) {
      BlogImportFailureKind.network => BlogImportText.connectionUnstable,
      BlogImportFailureKind.rateLimited => _orElse(
        message,
        BlogImportText.rateLimited,
      ),
      BlogImportFailureKind.noBlogId => _orElse(
        message,
        BlogImportText.noBlogId,
      ),
      _ => _orElse(message, BlogImportText.naverUnavailable),
    };
  }

  static String _orElse(String? message, String fallback) =>
      (message == null || message.trim().isEmpty) ? fallback : message;
}
