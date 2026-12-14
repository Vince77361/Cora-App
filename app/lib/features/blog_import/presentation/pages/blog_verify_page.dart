import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/browser/in_app_browser.dart';
import '../../../../core/navigation/app_routes.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_page_header.dart';
import '../../../../core/ui/cora_pill_button.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../../core/ui/cora_toast.dart';
import '../../domain/blog_import_repository.dart';
import '../blog_import_text.dart';
import '../viewmodels/blog_verify_view_model.dart';

/// 블로그 본인 확인(설계 5-2.3·5-2.8, 캔버스 밖이라 토큰과 공용 위젯으로 그린다). 크리에이터가 받은 코드를 블로그
/// 소개글에 붙여 넣고 `확인하기`를 누르면 서버가 RSS에서 찾는다. 확인되면 잠깐 알린 뒤 가져오기 화면을 열고,
/// 거기서 돌려받은 것(고른 초안)을 이 화면을 연 대표 게시물 화면에 그대로 돌려준다.
class BlogVerifyPage extends ConsumerStatefulWidget {
  const BlogVerifyPage({super.key, required this.slots});

  /// 가져올 수 있는 남은 칸 수. 가져오기 화면에 그대로 넘긴다.
  final int slots;

  /// `복사했어요`가 보이는 시간.
  static const copiedFor = Duration(seconds: 2);

  /// 확인됐다는 안내를 읽을 틈. 이 뒤에 가져오기 화면으로 간다.
  static const verifiedPause = Duration(milliseconds: 1500);

  @override
  ConsumerState<BlogVerifyPage> createState() => _BlogVerifyPageState();
}

class _BlogVerifyPageState extends ConsumerState<BlogVerifyPage> {
  bool _copied = false;
  Timer? _copiedTimer;
  Timer? _moveTimer;

  @override
  void dispose() {
    _copiedTimer?.cancel();
    _moveTimer?.cancel();
    super.dispose();
  }

  void _back() {
    if (context.canPop()) {
      context.pop();
    } else {
      context.go(AppRoutes.creatorFeaturedPosts);
    }
  }

  Future<void> _copy(String code) async {
    await Clipboard.setData(ClipboardData(text: code));
    if (!mounted) return;
    setState(() => _copied = true);
    _copiedTimer?.cancel();
    _copiedTimer = Timer(BlogVerifyPage.copiedFor, () {
      if (mounted) setState(() => _copied = false);
    });
  }

  /// 앱 안 브라우저로 내 블로그를 연다(계획 1). 포트가 `m.blog.naver.com/{아이디}` 모양만 연다.
  void _openBlog(String blogId) {
    ref
        .read(inAppBrowserProvider)
        .open(Uri.https('m.blog.naver.com', '/$blogId'));
  }

  /// 확인되면 안내를 [BlogVerifyPage.verifiedPause]만큼 보인 뒤 가져오기 화면을 연다. 이 화면 위에 밀어 넣고 돌아온
  /// 값으로 이 화면을 닫는다: go_router의 바꿔 넣기(pushReplacement)는 이 화면을 연 쪽의 기다림을 끝내 주지 않아서다.
  void _moveToPickSoon() {
    if (_moveTimer != null) return;
    _moveTimer = Timer(BlogVerifyPage.verifiedPause, () async {
      if (!mounted) return;
      final result = await context.push<Object?>(
        AppRoutes.creatorBlogPick,
        extra: widget.slots,
      );
      if (mounted) context.pop(result);
    });
  }

  void _editProfile() => context.push(AppRoutes.creatorProfileEdit);

  static String? _serverMessage(Object error) {
    final message = error is BlogImportFailure ? error.message : null;
    return (message == null || message.trim().isEmpty) ? null : message;
  }

  @override
  Widget build(BuildContext context) {
    ref.listen(blogVerifyViewModelProvider, (previous, next) {
      if (next.value?.verified == true && previous?.value?.verified != true) {
        _moveToPickSoon();
      }
      // 확인하기 실패(서버 문구·네이버 연결 문구)는 토스트로 띄운다. 뷰모델이 확인을 시작할 때 error를 비우므로 같은
      // 문구가 또 나도 매번 뜬다. `코드를 찾지 못했어요`(notFound)는 실패가 아니라 확인 결과라 아래 줄에 둔다.
      final error = next.value?.error;
      if (error != null && error != previous?.value?.error) {
        showCoraToast(context, error);
      }
    });
    final async = ref.watch(blogVerifyViewModelProvider);
    final value = async.value;
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);

    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            CoraPageHeader(title: BlogImportText.verifyTitle, onBack: _back),
            Expanded(
              child: switch (async) {
                AsyncData(:final value) => _Body(
                  blogId: value.verification.blogId,
                  code: value.verification.code,
                  copied: _copied,
                  onOpenBlog: () => _openBlog(value.verification.blogId),
                  onCopy: () => _copy(value.verification.code),
                ),
                AsyncError(:final error)
                    when error is BlogImportFailure &&
                        error.kind == BlogImportFailureKind.noBlogId =>
                  CoraStateView.empty(
                    title: BlogImportText.noBlogId,
                    actionLabel: BlogImportText.editProfile,
                    onAction: _editProfile,
                  ),
                // 서버가 4xx 문구를 보냈으면 그 이유를 설명 자리에 보인다(대표 게시물 화면이 아래 안내로 서버 문구를
                // 보이는 것과 같다). 문구가 없으면(5xx·끊김) F8 기본 설명이다.
                AsyncError(:final error) => CoraStateView.loadFailed(
                  title: BlogImportText.loadFailed,
                  description:
                      _serverMessage(error) ??
                      BlogImportText.connectionUnstable,
                  onRetry: () => ref.invalidate(blogVerifyViewModelProvider),
                ),
                _ => const CoraStateView.loading(),
              },
            ),
            if (value != null)
              Padding(
                padding: EdgeInsets.fromLTRB(16, 0, 16, bottom),
                child: _Footer(
                  notice: value.verified
                      ? BlogImportText.verified
                      : value.notFound
                      ? BlogImportText.notFound
                      : null,
                  onCheck: value.checking || value.verified
                      ? null
                      : ref.read(blogVerifyViewModelProvider.notifier).check,
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _Body extends StatelessWidget {
  const _Body({
    required this.blogId,
    required this.code,
    required this.copied,
    required this.onOpenBlog,
    required this.onCopy,
  });

  final String blogId;
  final String code;
  final bool copied;
  final VoidCallback onOpenBlog;
  final VoidCallback onCopy;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    // 카드(surface) 안의 작은 알약은 카드와 갈리는 `line` 바탕이다(라이트·다크 모두 카드보다 한 단계 짙다).
    Widget pill(String label, VoidCallback onPressed) => CoraPillButton(
      label: label,
      onPressed: onPressed,
      background: c.line,
      foreground: c.text,
      textStyle: CoraTextStyles.buttonMedium,
      height: 44,
      horizontalPadding: 16,
    );

    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8),
            child: Text(
              BlogImportText.verifyIntro,
              style: CoraTextStyles.body.copyWith(
                height: 1.5,
                color: c.textSecondary,
              ),
            ),
          ),
          const SizedBox(height: 20),
          DecoratedBox(
            decoration: BoxDecoration(
              color: c.surface,
              borderRadius: BorderRadius.circular(CoraRadius.field),
            ),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(18, 12, 12, 12),
              child: Row(
                spacing: 12,
                children: [
                  Expanded(
                    child: Text(
                      BlogImportText.blogAddress(blogId),
                      style: CoraTextStyles.fieldValue.copyWith(color: c.text),
                    ),
                  ),
                  pill(BlogImportText.openBlog, onOpenBlog),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          DecoratedBox(
            decoration: BoxDecoration(
              color: c.surface,
              borderRadius: BorderRadius.circular(CoraRadius.xl),
            ),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 24, 16, 16),
              child: Column(
                children: [
                  // 한 글자씩 끊어 읽히거나 `CORA`가 한 낱말로 읽히지 않게 띄어 쓴 라벨 하나로 읽힌다(설계 5-2.8).
                  Semantics(
                    label: BlogImportText.codeLabel(code),
                    excludeSemantics: true,
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(
                        code,
                        maxLines: 1,
                        style: CoraTextStyles.digit.copyWith(
                          fontSize: 28,
                          letterSpacing: 2,
                          // 글꼴에 고정폭 글꼴이 따로 없어 숫자 너비를 고르게 맞춘다.
                          fontFeatures: const [FontFeature.tabularFigures()],
                          color: c.text,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  Semantics(
                    liveRegion: copied,
                    child: pill(
                      copied ? BlogImportText.copied : BlogImportText.copy,
                      onCopy,
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 24),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 8,
              children: [
                for (final step in const [
                  BlogImportText.step1,
                  BlogImportText.step2,
                  BlogImportText.step3,
                ])
                  Text(
                    step,
                    style: CoraTextStyles.bodySmall.copyWith(
                      color: c.textSecondary,
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// 아래 고정: 확인 결과 안내(스크린 리더가 바로 읽게 liveRegion)와 `확인하기`.
class _Footer extends StatelessWidget {
  const _Footer({required this.notice, required this.onCheck});

  final String? notice;
  final VoidCallback? onCheck;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (notice != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(8, 0, 8, 12),
            child: Semantics(
              liveRegion: true,
              child: Text(
                notice!,
                textAlign: TextAlign.center,
                style: CoraTextStyles.meta.copyWith(color: c.text),
              ),
            ),
          ),
        CoraPrimaryButton(
          label: BlogImportText.check,
          look: CoraPrimaryButtonLook.accent,
          onPressed: onCheck,
        ),
      ],
    );
  }
}
