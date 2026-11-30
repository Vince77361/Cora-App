import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/theme/cora_bid_tokens.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shadows.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/time/clock.dart';
import '../../../../core/ui/canvas_text.dart';
import '../../../../core/ui/cora_network_photo.dart';
import '../../../../core/ui/cora_page_header.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../offers/domain/offer_view.dart';
import '../../domain/bid_result.dart';
import '../../domain/bid_text.dart';
import '../viewmodels/bid_results_view_model.dart';

/// 입찰 결과 B7(캔버스 NBidResult / DarkNBidResult). 이번 주 예산을 얼마나 썼는지, 수락·대기·거절 수, 보낸
/// 입찰마다 상태 문장과 동작을 보인다(설계 5.4).
class BidResultsPage extends ConsumerWidget {
  const BidResultsPage({super.key});

  // 캔버스 문구.
  static const title = '입찰 결과';
  static const budgetLabel = '이번 주 입찰 예산';
  static String usedOf(int budget) => '/ ${wonComma(budget)} 사용';
  static const acceptedLabel = '수락';
  static const waitingLabel = '대기';
  static const declinedLabel = '거절';
  static const payLabel = '결제하기';
  static const rebidLabel = '다시 입찰';
  static const keepBidding = '계속 입찰하기';

  // [제안] 캔버스에 없는 문구(설계 5.4).
  static const progressLabel = '진행 보기';
  static const empty = '이번 주에 보낸 입찰이 없어요.';
  static const loadFailed = '입찰 결과를 불러오지 못했어요.';

  /// B4 위에서 열렸으면 닫아서 그 덱으로 돌아가고, 아래에 아무것도 없으면 B4를 연다(캔버스의 뒤로와 `계속
  /// 입찰하기`는 둘 다 NBidding으로 간다).
  static void _backToDeck(BuildContext context) {
    if (context.canPop()) {
      context.pop();
    } else {
      context.go(AppRoutes.storeBids);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(bidResultsViewModelProvider);
    final results = async.value;
    final c = context.colors;

    final Widget body;
    if (results != null) {
      body = _Body(results: results);
    } else if (async.hasError) {
      body = CoraStateView.loadFailed(
        title: loadFailed,
        onRetry: () => ref.invalidate(bidResultsViewModelProvider),
      );
    } else {
      body = const CoraStateView.loading();
    }

    return Scaffold(
      backgroundColor: c.background,
      body: SafeArea(
        bottom: false,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            CoraPageHeader(title: title, onBack: () => _backToDeck(context)),
            Expanded(child: body),
          ],
        ),
      ),
    );
  }
}

class _Body extends ConsumerWidget {
  const _Body({required this.results});

  final BidResults results;

  /// 결제나 협업 진행을 열고, 돌아오면 결과를 다시 읽는다(그사이 결제했으면 줄이 바뀐다).
  Future<void> _open(BuildContext context, WidgetRef ref, String path) async {
    await context.push(path);
    // 그사이 다른 경로로 가서 이 화면이 사라졌으면 다시 읽을 곳이 없다.
    if (!context.mounted) return;
    await ref.read(bidResultsViewModelProvider.notifier).refresh();
  }

  void _onAction(BuildContext context, WidgetRef ref, BidResult r) {
    switch (bidResultAction(r)) {
      case BidResultAction.pay:
        _open(context, ref, AppRoutes.storePay(r.collaborationId!));
      case BidResultAction.viewProgress:
        _open(context, ref, AppRoutes.storeCollaboration(r.collaborationId!));
      case BidResultAction.rebid:
        // 결과를 덮는 새 B4로 간다. 밀어 넣으면 아래에 옛 B4(지난 예산·카드)가 남아 닫았을 때 그리로 돌아가서,
        // 경로를 통째로 바꾼다. 새 B4를 닫으면 B4의 기본 동작대로 제안함으로 간다.
        context.go(AppRoutes.storeBidsFirst(r.creatorId));
      case BidResultAction.waiting:
      case BidResultAction.none:
        break;
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(clockProvider).now();
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
            children: [
              _BudgetSection(results: results),
              const SizedBox(height: 16),
              if (results.bids.isEmpty)
                const _EmptyRow()
              else
                for (final (i, r) in results.bids.indexed) ...[
                  if (i > 0) const SizedBox(height: 10),
                  _ResultRow(
                    result: r,
                    now: now,
                    onAction: () => _onAction(context, ref, r),
                  ),
                ],
            ],
          ),
        ),
        Padding(
          padding: EdgeInsets.fromLTRB(16, 0, 16, bottom),
          child: CoraPrimaryButton(
            label: BidResultsPage.keepBidding,
            fitLabel: true,
            onPressed: () => BidResultsPage._backToDeck(context),
          ),
        ),
      ],
    );
  }
}

/// 예산 상자(캔버스 `section`): 안쪽 20, 모서리 28. `이번 주 입찰 예산` 13, 쓴 금액 32/900(-0.05em)과
/// `/ {예산} 사용` 14가 글자 바닥을 맞춰 8 떨어지고, 6 높이 막대, 숫자 세 칸(13)이 같은 너비로 놓인다.
class _BudgetSection extends StatelessWidget {
  const _BudgetSection({required this.results});

  final BidResults results;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final b = Theme.of(context).brightness;
    final budget = results.budget;
    // 캔버스 막대는 쓴 비율의 정수 퍼센트(180,000 / 500,000 → 36%)다.
    final ratio = budget == null || budget <= 0
        ? 0.0
        : ((results.used / budget * 100).round() / 100).clamp(0.0, 1.0);
    final secondary = canvasText(13, FontWeight.w400, c.textSecondary);
    final counts = results.counts;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: CoraBidTokens.resultBudgetSurface(c, b),
        borderRadius: BorderRadius.circular(CoraRadius.xxl),
      ),
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(BidResultsPage.budgetLabel, style: secondary),
            const SizedBox(height: 6),
            // 쓴 금액과 `/ {예산} 사용`을 한 문단으로 둔다. 글자 바닥이 맞고, 큰 금액·큰 글자에서는 뒤쪽이 다음
            // 줄로 넘어간다(캔버스의 글자 바닥 맞춤 flex와 같은 모양).
            Text.rich(
              TextSpan(
                children: [
                  TextSpan(
                    text: wonComma(results.used),
                    style: canvasText(
                      32,
                      FontWeight.w900,
                      CoraBidTokens.resultUsed(c, b),
                      spacingEm: -0.05,
                    ),
                  ),
                  // 예산을 아직 정하지 않은 주는 나눌 예산이 없어 쓴 금액만 보인다.
                  if (budget != null) ...[
                    const WidgetSpan(child: SizedBox(width: 8)),
                    TextSpan(
                      text: BidResultsPage.usedOf(budget),
                      style: canvasText(14, FontWeight.w400, c.textSecondary),
                    ),
                  ],
                ],
              ),
              semanticsLabel: budget == null
                  ? wonComma(results.used)
                  : '${wonComma(results.used)} ${BidResultsPage.usedOf(budget)}',
            ),
            const SizedBox(height: 12),
            ClipRRect(
              borderRadius: BorderRadius.circular(3),
              child: SizedBox(
                height: 6,
                child: DecoratedBox(
                  decoration: BoxDecoration(color: c.progressTrack),
                  child: FractionallySizedBox(
                    alignment: Alignment.centerLeft,
                    widthFactor: ratio,
                    child: ColoredBox(color: c.progressFill),
                  ),
                ),
              ),
            ),
            const SizedBox(height: 14),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                for (final (label, n) in [
                  (BidResultsPage.acceptedLabel, counts.accepted),
                  (BidResultsPage.waitingLabel, counts.waiting),
                  (BidResultsPage.declinedLabel, counts.declined),
                ])
                  Expanded(
                    child: Text.rich(
                      TextSpan(
                        style: canvasText(
                          13,
                          FontWeight.w400,
                          CoraBidTokens.resultBudgetText(c, b),
                        ),
                        children: [
                          TextSpan(
                            text: label,
                            style: TextStyle(color: c.textSecondary),
                          ),
                          TextSpan(text: ' $n'),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// 줄 상자(캔버스 `li`): 안쪽 14, 모서리 24, `surface` 바탕, 사이 12로 사진·이름과 문장·동작.
class _RowBox extends StatelessWidget {
  const _RowBox({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: context.colors.surface,
      borderRadius: BorderRadius.circular(CoraRadius.xl),
    ),
    child: Padding(padding: const EdgeInsets.all(14), child: child),
  );
}

class _ResultRow extends StatelessWidget {
  const _ResultRow({
    required this.result,
    required this.now,
    required this.onAction,
  });

  final BidResult result;
  final DateTime now;
  final VoidCallback onAction;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final r = result;
    final line = bidResultLine(r, now);
    final action = bidResultAction(r);
    // 캔버스는 수락 줄의 문장만 진한 글자이고 나머지는 보조색이다. 결제한 줄도 수락 쪽이라 진하게 둔다.
    final lineColor = r.view == OfferView.accepted ? c.text : c.textSecondary;
    return _RowBox(
      child: Row(
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(CoraRadius.md),
            child: SizedBox.square(
              dimension: CoraBidTokens.resultPhotoSize,
              child: ExcludeSemantics(
                child: CoraNetworkPhoto(
                  url: r.creatorPhotoUrl,
                  alignment: CoraBidTokens.resultPhotoAlignment,
                  background: CoraBidTokens.photoBackdrop,
                ),
              ),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  r.creatorName,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: canvasText(15, FontWeight.w700, c.text),
                ),
                Text(line, style: canvasText(13, FontWeight.w400, lineColor)),
              ],
            ),
          ),
          if (action != BidResultAction.none) ...[
            const SizedBox(width: 12),
            switch (action) {
              BidResultAction.waiting => Padding(
                padding: const EdgeInsets.symmetric(horizontal: 6),
                child: Text(
                  BidResultsPage.waitingLabel,
                  style: canvasText(13, FontWeight.w400, c.textSecondary),
                ),
              ),
              // `결제하기`: 라이트 흰 알약에 그림자 0 2px 8px(0.10), 다크 #F2F3F5에 그림자 없음. 단계 머리글
              // 알약 토큰과 값이 같다.
              BidResultAction.pay => _RowAction(
                label: BidResultsPage.payLabel,
                background: c.stepPill,
                foreground: c.onStepPill,
                shadow: CoraShadows.stepPill(c.stepPillShadow),
                onTap: onAction,
              ),
              // `다시 입찰`: 두 모드 모두 흰 알약에 #17181C, 그림자 없음. `진행 보기`도 같은 모양이다.
              _ => _RowAction(
                label: action == BidResultAction.rebid
                    ? BidResultsPage.rebidLabel
                    : BidResultsPage.progressLabel,
                background: c.chipAction,
                foreground: c.onChipAction,
                onTap: onAction,
              ),
            },
          ],
        ],
      ),
    );
  }
}

/// 줄 오른쪽 알약(높이 40, 좌우 14, 글자 13/500).
class _RowAction extends StatelessWidget {
  const _RowAction({
    required this.label,
    required this.background,
    required this.foreground,
    required this.onTap,
    this.shadow,
  });

  final String label;
  final Color background;
  final Color foreground;
  final List<BoxShadow>? shadow;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    button: true,
    label: label,
    onTap: onTap,
    child: ExcludeSemantics(
      child: CoraPressable(
        onTap: onTap,
        child: ConstrainedBox(
          // 큰 글자에서는 알약이 위아래로 자란다.
          constraints: const BoxConstraints(
            minHeight: CoraBidTokens.resultActionHeight,
          ),
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: background,
              borderRadius: BorderRadius.circular(CoraRadius.pill),
              boxShadow: shadow,
            ),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
              child: Center(
                widthFactor: 1,
                heightFactor: 1,
                child: Text(
                  label,
                  maxLines: 1,
                  style: canvasText(13, FontWeight.w500, foreground),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

/// 빈 목록. 캔버스에 없어 줄 상자 모양에 보조색 13 문장을 둔다. // [제안]
class _EmptyRow extends StatelessWidget {
  const _EmptyRow();

  @override
  Widget build(BuildContext context) => _RowBox(
    child: Text(
      BidResultsPage.empty,
      textAlign: TextAlign.center,
      style: canvasText(13, FontWeight.w400, context.colors.textSecondary),
    ),
  );
}
