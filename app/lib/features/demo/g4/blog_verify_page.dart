import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/cora_colors.dart';
import '../../../core/theme/cora_shapes.dart';
import '../../../core/theme/cora_text_styles.dart';
import '../../../core/ui/cora_page_header.dart';
import '../../../core/ui/cora_pill_button.dart';
import '../../../core/ui/cora_primary_button.dart';
import '../../blog_import/presentation/blog_import_text.dart';
import '../../blog_import/presentation/pages/blog_verify_page.dart' as real;
import '../demo_paths.dart';
import '../shared/demo_discovery_profile.dart';
import '../shared/demo_ui.dart';

/// 블로그 본인 확인 · 크리에이터 (시연 전용 화면, 캔버스 파일 없음).
///
/// 11/23 회의 (나) 설계 5-2.3·5-2.8의 화면이다. 실제 앱 `BlogVerifyPage`의 구성(안내 → 블로그 줄과 `블로그 열기` →
/// 코드 상자와 `복사` → 방법 세 줄, 아래 `확인하기`)과 문구(`BlogImportText`)를 그대로 옮겼다.
///
/// 서버가 없으므로 `확인하기`를 처음 누르면 코드를 못 찾은 안내를, 두 번째에는 확인됨 안내를 보인 뒤 실제 앱과 같은
/// 틈([real.BlogVerifyPage.verifiedPause]) 뒤에 가져오기 화면으로 바꿔 연다. `블로그 열기`는 시연이라 열지 않는다.
class BlogVerifyPage extends StatefulWidget {
  const BlogVerifyPage({super.key});

  @override
  State<BlogVerifyPage> createState() => _BlogVerifyPageState();
}

class _BlogVerifyPageState extends State<BlogVerifyPage> {
  int _checks = 0;
  bool _copied = false;
  Timer? _copiedTimer;
  Timer? _moveTimer;

  bool get _verified => _checks >= 2;

  @override
  void dispose() {
    _copiedTimer?.cancel();
    _moveTimer?.cancel();
    super.dispose();
  }

  Future<void> _copy() async {
    await Clipboard.setData(const ClipboardData(text: demoBlogCode));
    if (!mounted) return;
    setState(() => _copied = true);
    _copiedTimer?.cancel();
    _copiedTimer = Timer(real.BlogVerifyPage.copiedFor, () {
      if (mounted) setState(() => _copied = false);
    });
  }

  void _check() {
    if (_verified) return;
    setState(() => _checks++);
    if (!_verified) return;
    demoBlogVerified.value = true;
    // 확인됐다는 안내를 읽을 틈을 둔 뒤 가져오기 화면으로 바꿔 연다. 가져오기에서 닫으면 이 화면이 아니라 대표
    // 게시물 화면으로 돌아간다(실제 앱은 이 화면이 결과를 받아 함께 닫힌다).
    _moveTimer = Timer(real.BlogVerifyPage.verifiedPause, () {
      if (mounted) context.pushReplacement(DemoPaths.blogPick);
    });
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);
    final notice = _verified
        ? BlogImportText.verified
        : _checks == 1
        ? BlogImportText.notFound
        : null;
    // 카드(surface) 안의 작은 알약은 카드와 갈리는 `line` 바탕이다(실제 앱과 같다).
    Widget pill(String label, VoidCallback onPressed) => CoraPillButton(
      label: label,
      onPressed: onPressed,
      background: c.line,
      foreground: c.text,
      textStyle: CoraTextStyles.buttonMedium,
      height: 44,
      horizontalPadding: 16,
    );

    return DemoFrame(
      background: c.background,
      children: [
        Positioned.fill(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              CoraPageHeader(
                extent: 64,
                title: BlogImportText.verifyTitle,
                onBack: () =>
                    demoBack(context, fallback: 'NFeaturedPosts.dc.html'),
              ),
              Expanded(
                child: SingleChildScrollView(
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
                                  BlogImportText.blogAddress(demoBlogId),
                                  style: CoraTextStyles.fieldValue.copyWith(
                                    color: c.text,
                                  ),
                                ),
                              ),
                              // 시연이라 블로그를 열지 않는다.
                              pill(BlogImportText.openBlog, () {}),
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
                              Semantics(
                                label: BlogImportText.codeLabel(demoBlogCode),
                                excludeSemantics: true,
                                child: FittedBox(
                                  fit: BoxFit.scaleDown,
                                  child: Text(
                                    demoBlogCode,
                                    maxLines: 1,
                                    style: CoraTextStyles.digit.copyWith(
                                      fontSize: 28,
                                      letterSpacing: 2,
                                      // 고정폭 글꼴이 없어 숫자 너비만 고르게 맞춘다(실제 앱과 같다).
                                      fontFeatures: const [
                                        FontFeature.tabularFigures(),
                                      ],
                                      color: c.text,
                                    ),
                                  ),
                                ),
                              ),
                              const SizedBox(height: 16),
                              Semantics(
                                liveRegion: _copied,
                                child: pill(
                                  _copied
                                      ? BlogImportText.copied
                                      : BlogImportText.copy,
                                  _copy,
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
                ),
              ),
              Padding(
                padding: EdgeInsets.fromLTRB(16, 0, 16, bottom),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (notice != null)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(8, 0, 8, 12),
                        child: Semantics(
                          liveRegion: true,
                          child: Text(
                            notice,
                            textAlign: TextAlign.center,
                            style: CoraTextStyles.meta.copyWith(color: c.text),
                          ),
                        ),
                      ),
                    CoraPrimaryButton(
                      label: BlogImportText.check,
                      look: CoraPrimaryButtonLook.accent,
                      onPressed: _verified ? null : _check,
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
