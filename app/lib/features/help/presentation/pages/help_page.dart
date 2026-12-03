import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/navigation/role_entry.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_page_header.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_secondary_button.dart';
import '../../../onboarding/presentation/viewmodels/me_view_model.dart';
import '../../domain/faq.dart';
import '../help_text.dart';
import '../viewmodels/help_view_model.dart';

/// E8 고객센터(NHelp / DarkNHelp). 머리, 제목, 검색 칸, 자주 묻는 질문 목록, 아래 고정 두 버튼.
class HelpPage extends ConsumerStatefulWidget {
  const HelpPage({super.key});

  @visibleForTesting
  static const searchBoxKey = ValueKey<String>('HelpPage.searchBox');
  @visibleForTesting
  static const listKey = ValueKey<String>('HelpPage.list');
  @visibleForTesting
  static const termsButtonKey = ValueKey<String>('HelpPage.termsButton');
  @visibleForTesting
  static const inquiryButtonKey = ValueKey<String>('HelpPage.inquiryButton');
  @visibleForTesting
  static ValueKey<String> rowKey(int index) =>
      ValueKey<String>('HelpPage.row.$index');

  @override
  ConsumerState<HelpPage> createState() => _HelpPageState();
}

class _HelpPageState extends ConsumerState<HelpPage> {
  void _back() {
    if (context.canPop()) {
      context.pop();
      return;
    }
    final role = ref.read(meViewModelProvider).value?.role;
    context.go(role == null ? AppRoutes.splash : roleHomePath(role));
  }

  // 약관 문서와 문의 메일은 다음 커밋에서 연결한다.
  void _openTerms() {}

  void _inquire() {}

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(helpViewModelProvider);
    final vm = ref.read(helpViewModelProvider.notifier);
    final visible = state.visible;
    // 키보드가 올라오면 아래 버튼을 접어 질문 목록이 가려지지 않게 한다(캔버스에는 키보드가 없다).
    final keyboardOpen = MediaQuery.viewInsetsOf(context).bottom > 0;
    final bottom = MediaQuery.viewPaddingOf(context).bottom;
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            CoraPageHeader(title: HelpTexts.title, onBack: _back, extent: 64),
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 8),
                      child: Semantics(
                        header: true,
                        child: Text(
                          HelpTexts.heading,
                          style: CoraTextStyles.title.copyWith(
                            color: context.colors.text,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 14),
                    _SearchBox(onChanged: vm.search),
                    const SizedBox(height: 14),
                    if (visible.isEmpty)
                      const _NoResults()
                    else
                      _FaqList(
                        items: visible,
                        isOpen: state.isOpen,
                        onToggle: vm.toggle,
                      ),
                  ],
                ),
              ),
            ),
            if (!keyboardOpen)
              Padding(
                padding: EdgeInsets.fromLTRB(
                  16,
                  0,
                  16,
                  bottom > 32 ? bottom : 32,
                ),
                child: Row(
                  children: [
                    Expanded(
                      flex: 10,
                      child: KeyedSubtree(
                        key: HelpPage.termsButtonKey,
                        child: CoraSecondaryButton(
                          label: HelpTexts.viewTerms,
                          tone: CoraSecondaryTone.subtle,
                          fitLabel: true,
                          onPressed: _openTerms,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      flex: 16,
                      child: KeyedSubtree(
                        key: HelpPage.inquiryButtonKey,
                        child: CoraPrimaryButton(
                          label: HelpTexts.inquire,
                          look: CoraPrimaryButtonLook.accent,
                          fitLabel: true,
                          onPressed: _inquire,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// 검색 칸(높이 52, 알약, 좌우 18, 돋보기 18과 글 사이 10).
class _SearchBox extends StatelessWidget {
  const _SearchBox({required this.onChanged});

  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Container(
      key: HelpPage.searchBoxKey,
      height: 52,
      padding: const EdgeInsets.symmetric(horizontal: 18),
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(CoraRadius.pill),
      ),
      child: Row(
        children: [
          ExcludeSemantics(
            child: CustomPaint(
              size: const Size.square(18),
              painter: _SearchIconPainter(c.textSecondary),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Semantics(
              label: HelpTexts.searchLabel,
              child: TextField(
                onChanged: onChanged,
                textInputAction: TextInputAction.search,
                style: CoraTextStyles.listLabel.copyWith(color: c.text),
                cursorColor: c.text,
                decoration: InputDecoration(
                  hintText: HelpTexts.searchHint,
                  hintStyle: CoraTextStyles.listLabel.copyWith(
                    color: c.textSecondary,
                  ),
                  isCollapsed: true,
                  isDense: true,
                  contentPadding: EdgeInsets.zero,
                  border: InputBorder.none,
                  enabledBorder: InputBorder.none,
                  focusedBorder: InputBorder.none,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// 캔버스의 돋보기(24 칸의 원 `cx 11 cy 11 r 7`과 선 `M20 20l-4-4`, 선 2.2).
class _SearchIconPainter extends CustomPainter {
  const _SearchIconPainter(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 24, size.height / 24);
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.2
      ..strokeCap = StrokeCap.round;
    canvas.drawCircle(const Offset(11, 11), 7, paint);
    canvas.drawLine(const Offset(20, 20), const Offset(16, 16), paint);
  }

  @override
  bool shouldRepaint(covariant _SearchIconPainter old) => old.color != color;
}

/// 질문 목록 상자(둥근 22, `surface`, 위아래 4).
class _FaqList extends StatelessWidget {
  const _FaqList({
    required this.items,
    required this.isOpen,
    required this.onToggle,
  });

  final List<Faq> items;
  final bool Function(Faq faq) isOpen;
  final void Function(Faq faq) onToggle;

  @override
  Widget build(BuildContext context) {
    return Container(
      key: HelpPage.listKey,
      width: double.infinity,
      padding: const EdgeInsets.symmetric(vertical: 4),
      decoration: BoxDecoration(
        color: context.colors.surface,
        borderRadius: BorderRadius.circular(CoraRadius.panel),
      ),
      child: Column(
        children: [
          for (final faq in items)
            _FaqRow(
              key: HelpPage.rowKey(faqs.indexOf(faq)),
              faq: faq,
              open: isOpen(faq),
              onTap: () => onToggle(faq),
            ),
        ],
      ),
    );
  }
}

class _FaqRow extends StatelessWidget {
  const _FaqRow({
    super.key,
    required this.faq,
    required this.open,
    required this.onTap,
  });

  final Faq faq;
  final bool open;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Semantics(
          button: true,
          expanded: open,
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: onTap,
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 52),
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 16,
                  vertical: 6,
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        faq.question,
                        style: CoraTextStyles.listLabel.copyWith(color: c.text),
                      ),
                    ),
                    const SizedBox(width: 10),
                    ExcludeSemantics(
                      child: Text(
                        open ? '−' : '+',
                        style: CoraTextStyles.bodyLarge.copyWith(
                          fontSize: 18,
                          fontWeight: FontWeight.w400,
                          color: c.iconMuted,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
        if (open)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 14),
            child: Text(
              faq.answer,
              style: CoraTextStyles.bodySmall.copyWith(
                height: 1.6,
                color: c.textSecondary,
              ),
            ),
          ),
      ],
    );
  }
}

class _NoResults extends StatelessWidget {
  const _NoResults();

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 32, horizontal: 8),
      child: Center(
        child: Text(
          HelpTexts.noResults,
          textAlign: TextAlign.center,
          style: CoraTextStyles.bodySmall.copyWith(
            color: context.colors.textSecondary,
          ),
        ),
      ),
    );
  }
}
