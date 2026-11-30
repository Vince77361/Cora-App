import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/theme/cora_bid_tokens.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shadows.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/canvas_text.dart';
import '../../../../core/ui/cora_network_photo.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../../core/ui/interest_icons.dart';
import '../../../../core/ui/swipe_deck/swipe_deck.dart';
import '../../../discovery/presentation/widgets/discovery_toast.dart';
import '../../../offer_terms/presentation/offer_terms_text.dart';
import '../../domain/bid_budget.dart';
import '../../domain/bid_candidate.dart';
import '../../domain/bid_text.dart';
import '../viewmodels/bid_deck_view_model.dart';
import '../widgets/bid_card.dart';

/// 빠른 입찰 B4(캔버스 NBidding / DarkNBidding). 남은 예산을 보며 크리에이터 카드를 넘기고, 고른 금액으로
/// 입찰한다. 오른쪽은 입찰, 왼쪽은 넘김이고 위로는 받지 않는다. 카드 넘기기 수치는 기존 덱 그대로다.
///
/// 입찰은 카드가 먼저 날아간 뒤 화면 밖에서 서버 답을 기다리고, 보냈을 때만 덱에서 빠진다. 예산 409면 카드가
/// 스프링으로 돌아오고 예산을 다시 읽는다. 넘김은 바로 보내고 저장은 뒤에서 한다(설계 Ruling B11).
class BidDeckPage extends ConsumerStatefulWidget {
  const BidDeckPage({super.key, this.first});

  /// 맨 앞에 둘 크리에이터(`?first=`, 결과의 다시 입찰).
  final String? first;

  // 캔버스 문구.
  static const title = '빠른 입찰';
  static String sentCount(int n) => '입찰 $n건';
  static const remainingLabel = '남은 예산';
  static String totalLabel(int amount) => '총 ${wonComma(amount)}';
  static const passLabel = '넘기기';
  static const bidLabel = '입찰하기';
  static const close = '닫기';

  // [제안] 설계 5.3 문구.
  static const stampLabels = {
    SwipeOutcome.like: '입찰',
    SwipeOutcome.pass: '넘김',
    // 위로 밀기는 받지 않으므로 `저장` 도장을 띄우지 않는다.
    SwipeOutcome.hold: '',
  };
  static const short = '남은 예산이 부족해요.';
  static String placedToast(String name, int amount) =>
      '$name님에게 ${won(amount)} 입찰했어요.';
  static const allSeenTitle = '지금 입찰할 수 있는 크리에이터를 모두 봤어요.';
  static const allSeenBody = '넘긴 크리에이터는 다음 주에 다시 나와요.';
  static const resultsAction = '입찰 결과 보기';
  static const emptyTitle = '아직 입찰할 수 있는 크리에이터가 없어요.';
  static const emptyBody = '인스타그램을 연동하고 대표 게시물을 올린 크리에이터가 여기에 나와요.';

  /// B7(Task 7) 전까지 머리의 `입찰 {n}건`과 `입찰 결과 보기`가 여는 준비 중 화면의 제목. // [제안]
  static const resultsTitle = '입찰 결과';

  // [제안] 캔버스에 없는 상태 문구.
  static const loadFailed = '빠른 입찰을 불러오지 못했어요.';
  static const retryLater = '잠시 뒤 다시 시도해 주세요.';

  @override
  ConsumerState<BidDeckPage> createState() => _BidDeckPageState();
}

class _BidDeckPageState extends ConsumerState<BidDeckPage> {
  final _controller = SwipeDeckController();

  /// 예산 화면을 열어 둔 동안. 예산 없음 알림이 여러 번 와도 한 번만 연다.
  bool _openingBudget = false;

  /// 입찰 넘기기를 시작할 때 화면에 보이던 금액. 카드가 날아가는 동안 칩이 바뀌어도 이 금액으로 보낸다.
  int? _swipeAmount;

  /// 카드 위에 3초 뜨는 알림. 새 알림마다 [_toastSerial]이 올라 3초를 다시 센다.
  String? _toast;
  int _toastSerial = 0;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  BidDeckViewModel get _vm =>
      ref.read(bidDeckViewModelProvider(widget.first).notifier);

  void _showToast(String message) => setState(() {
    _toast = message;
    _toastSerial++;
  });

  void _close() {
    if (context.canPop()) {
      context.pop();
    } else {
      context.go(AppRoutes.storeProposals);
    }
  }

  void _openResults() => context.push(
    AppRoutes.storeComingSoon(BidDeckPage.resultsTitle),
    extra: AppRoutes.stacked,
  );

  /// 예산 화면을 연다. 저장하고 오면 예산을 다시 읽는다. 예산이 없어 연 것([required])인데 저장하지 않고 오면
  /// 입찰할 수 없으므로 이 화면도 닫는다.
  Future<void> _openBudget({bool required = false}) async {
    if (_openingBudget) return;
    _openingBudget = true;
    final saved = await context.push<bool>(AppRoutes.storeBidBudget);
    _openingBudget = false;
    if (!mounted) return;
    if (saved == true) {
      try {
        await _vm.reloadBudget();
      } on Exception {
        // 다시 읽지 못하면 지금 값을 둔다. 입찰할 때 서버가 다시 확인한다.
      }
      return;
    }
    final state = ref.read(bidDeckViewModelProvider(widget.first)).value;
    if (required && (state?.needsBudget ?? false)) _close();
  }

  /// 덱은 이 Future가 끝나야 카드를 보낸다. 입찰이 안 되면 [SwipeCardReturned]로 카드를 돌려놓는다.
  Future<void> _onSwiped(BidCandidate card, SwipeOutcome outcome) async {
    if (outcome != SwipeOutcome.like) {
      _vm.pass(card);
      return;
    }
    final amount =
        _swipeAmount ??
        ref.read(bidDeckViewModelProvider(widget.first)).value!.amount;
    _swipeAmount = null;
    final result = await _vm.bid(card, amount: amount);
    if (!mounted) return;
    switch (result) {
      case BidOutcome.placed:
        _showToast(BidDeckPage.placedToast(card.displayName, amount));
      case BidOutcome.budgetShort:
        // 버튼 위 `남은 예산이 부족해요.`가 다시 읽은 예산으로 보인다.
        throw const SwipeCardReturned();
      case BidOutcome.failed:
        final state = ref.read(bidDeckViewModelProvider(widget.first)).value;
        if (!(state?.needsBudget ?? false)) {
          _showToast(_vm.lastFailureMessage ?? BidDeckPage.retryLater);
        }
        throw const SwipeCardReturned();
    }
  }

  @override
  Widget build(BuildContext context) {
    final provider = bidDeckViewModelProvider(widget.first);
    ref.listen(provider, (_, next) {
      if (next.value?.needsBudget ?? false) _openBudget(required: true);
    });
    final async = ref.watch(provider);
    final state = async.value;

    final Widget body;
    if (state != null) {
      body = _Body(
        state: state,
        controller: _controller,
        onSwiped: _onSwiped,
        onPickAmount: _vm.pickAmount,
        onBidStart: (amount) => _swipeAmount = amount,
        onOpenBudget: _openBudget,
        onOpenResults: _openResults,
      );
    } else if (async.hasError) {
      body = CoraStateView.loadFailed(
        title: BidDeckPage.loadFailed,
        onRetry: () => ref.invalidate(provider),
      );
    } else {
      body = const CoraStateView.loading();
    }

    final c = context.colors;
    return Scaffold(
      backgroundColor: c.background,
      body: SafeArea(
        bottom: false,
        child: Stack(
          children: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _Header(
                  sentCount: state?.budget.sentCount,
                  onClose: _close,
                  onOpenResults: _openResults,
                ),
                Expanded(child: body),
              ],
            ),
            if (_toast != null)
              Positioned(
                top: _Header.height + 12,
                left: 22,
                right: 22,
                child: DiscoveryToastBanner(
                  key: ValueKey(_toastSerial),
                  message: _toast!,
                  onDismiss: () {
                    if (mounted) setState(() => _toast = null);
                  },
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// 머리(캔버스 `grid-template-columns: 60px 1fr 88px`, 높이 64, 좌우 8): 닫기 X, 가운데 `빠른 입찰` 알약,
/// 오른쪽 `입찰 {n}건`. 캔버스에서 `입찰 {n}건`이 결과 화면(NBidResult)으로 가는 링크라 B4 머리의 `결과`를 이
/// 링크로 둔다.
class _Header extends StatelessWidget {
  const _Header({
    required this.sentCount,
    required this.onClose,
    required this.onOpenResults,
  });

  final int? sentCount;
  final VoidCallback onClose;
  final VoidCallback onOpenResults;

  static const height = 64.0;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final count = sentCount;
    return SizedBox(
      height: height,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8),
        child: Row(
          children: [
            SizedBox(
              width: 60,
              child: Align(
                alignment: Alignment.centerLeft,
                child: Semantics(
                  container: true,
                  button: true,
                  label: BidDeckPage.close,
                  onTap: onClose,
                  child: ExcludeSemantics(
                    child: CoraPressable(
                      onTap: onClose,
                      child: SizedBox.square(
                        dimension: 44,
                        child: Center(
                          child: InterestIcon(ClosePainter(c.text), size: 20),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
            Expanded(
              child: Center(
                child: Semantics(
                  header: true,
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      color: c.stepPill,
                      borderRadius: BorderRadius.circular(CoraRadius.pill),
                      boxShadow: CoraShadows.stepPill(c.stepPillShadow),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 8,
                      ),
                      child: Text(
                        BidDeckPage.title,
                        maxLines: 1,
                        style: canvasText(13, FontWeight.w500, c.onStepPill),
                      ),
                    ),
                  ),
                ),
              ),
            ),
            SizedBox(
              width: 88,
              child: count == null
                  ? null
                  : Semantics(
                      container: true,
                      button: true,
                      label:
                          '${BidDeckPage.sentCount(count)}, ${BidDeckPage.resultsTitle}',
                      onTap: onOpenResults,
                      child: ExcludeSemantics(
                        child: CoraPressable(
                          onTap: onOpenResults,
                          child: Padding(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 10,
                            ),
                            child: Align(
                              alignment: Alignment.centerRight,
                              widthFactor: 1,
                              heightFactor: 1,
                              // 큰 글자에서 88 칸을 넘지 않게 줄여 맞춘다.
                              child: FittedBox(
                                fit: BoxFit.scaleDown,
                                child: Text(
                                  BidDeckPage.sentCount(count),
                                  maxLines: 1,
                                  style: canvasText(
                                    13,
                                    FontWeight.w500,
                                    c.textSecondary,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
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
    required this.state,
    required this.controller,
    required this.onSwiped,
    required this.onPickAmount,
    required this.onBidStart,
    required this.onOpenBudget,
    required this.onOpenResults,
  });

  final BidDeckState state;
  final SwipeDeckController controller;
  final Future<void> Function(BidCandidate, SwipeOutcome) onSwiped;
  final ValueChanged<int> onPickAmount;

  /// 덱이 입찰 넘기기를 받아 카드를 날리기 시작할 때 그때 고른 금액으로 불린다.
  final ValueChanged<int> onBidStart;
  final VoidCallback onOpenBudget;
  final VoidCallback onOpenResults;

  @override
  Widget build(BuildContext context) {
    // 예산이 없으면 예산 화면이 곧 위로 열린다. 그 아래는 비워 둔다.
    if (state.needsBudget) return const SizedBox.shrink();
    final c = context.colors;
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);
    final empty = state.cards.isEmpty;
    final section = _Section(
      budget: state.budget,
      onOpenBudget: onOpenBudget,
      deck: empty
          ? null
          : SwipeDeck<BidCandidate>(
              controller: controller,
              items: state.cards,
              onSwiped: onSwiped,
              stampLabels: BidDeckPage.stampLabels,
              // 위로 밀기는 받지 않고, 금액이 남은 예산보다 크면 입찰 쪽도 받지 않는다(카드가 돌아온다).
              // 덱은 카드를 날리기 직전에 이것을 부르므로, 받는 입찰이면 지금 보이는 금액을 여기서 잡아 둔다.
              accepts: (outcome) {
                switch (outcome) {
                  case SwipeOutcome.pass:
                    return true;
                  case SwipeOutcome.hold:
                    return false;
                  case SwipeOutcome.like:
                    final ok = !state.short && !state.placing;
                    if (ok) onBidStart(state.amount);
                    return ok;
                }
              },
              prefetch: (context, card) =>
                  CoraNetworkPhoto.precache(context, card.coverUrl),
              cardBuilder: (context, card) =>
                  BidCard(candidate: card, amount: state.amount),
              empty: const SizedBox.shrink(),
            ),
    );
    if (empty) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          section,
          const SizedBox(height: 16),
          state.sawAny
              ? CoraStateView.empty(
                  title: BidDeckPage.allSeenTitle,
                  description: BidDeckPage.allSeenBody,
                  actionLabel: BidDeckPage.resultsAction,
                  onAction: onOpenResults,
                )
              : const CoraStateView.empty(
                  title: BidDeckPage.emptyTitle,
                  description: BidDeckPage.emptyBody,
                ),
        ],
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // 카드 사진이 330까지 자라고, 작은 화면에서는 줄어든다. 남는 자리는 칩과 단추 사이에 둔다(캔버스는
        // 단추를 화면 아래에 붙인다).
        Expanded(
          child: Align(
            alignment: Alignment.topCenter,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Flexible(child: section),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 14, 16, 0),
                  // 카드가 날아가거나 서버 답을 기다리는 동안은 칩을 잠근다(보이는 금액과 보내는 금액이 같게).
                  child: ListenableBuilder(
                    listenable: controller,
                    builder: (context, _) => _AmountChips(
                      selected: state.amount,
                      onPick: controller.busy || state.placing
                          ? null
                          : onPickAmount,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
        if (state.short)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            child: Row(
              children: [
                const Spacer(),
                const SizedBox(width: 10),
                Expanded(
                  child: Semantics(
                    liveRegion: true,
                    child: Text(
                      BidDeckPage.short,
                      textAlign: TextAlign.center,
                      style: CoraTextStyles.meta.copyWith(
                        color: c.textSecondary,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          )
        else
          const SizedBox(height: 12),
        Padding(
          padding: EdgeInsets.fromLTRB(16, 0, 16, bottom),
          child: ListenableBuilder(
            listenable: controller,
            builder: (context, _) {
              final busy = controller.busy || state.placing;
              return Row(
                children: [
                  Expanded(
                    child: _ActionButton(
                      label: BidDeckPage.passLabel,
                      background: c.surfaceMuted,
                      foreground: c.onSurfaceMuted,
                      weight: FontWeight.w500,
                      onTap: busy
                          ? null
                          : () => controller.swipe(SwipeOutcome.pass),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _ActionButton(
                      label: BidDeckPage.bidLabel,
                      background: c.accent,
                      foreground: c.onAccent,
                      weight: FontWeight.w700,
                      // 남은 예산이 모자라면 꺼진다(꺼진 모양은 기본 버튼의 라임 꺼짐과 같다).
                      enabled: !state.short,
                      onTap: busy || state.short
                          ? null
                          : () => controller.swipe(SwipeOutcome.like),
                    ),
                  ),
                ],
              );
            },
          ),
        ),
      ],
    );
  }
}

/// 예산과 카드를 담는 상자(캔버스 `section`): 좌우 16, 안쪽 16, 모서리 28, 화면 바탕에 그림자 0 16 40.
class _Section extends StatelessWidget {
  const _Section({
    required this.budget,
    required this.onOpenBudget,
    required this.deck,
  });

  final BidBudget budget;
  final VoidCallback onOpenBudget;

  /// 카드 덱. 카드가 없으면 null이고 예산만 보인다.
  final Widget? deck;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    // 사진 330 + 12 + 숫자 칸. 작은 화면에서는 [Flexible]이 줄이고 사진이 그만큼 줄어든다.
    final deckHeight =
        CoraBidTokens.photoHeight + 12 + BidCard.statsHeight(context);
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: c.background,
          borderRadius: BorderRadius.circular(CoraRadius.xxl),
          boxShadow: CoraShadows.floating,
        ),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _BudgetBlock(budget: budget, onTap: onOpenBudget),
              if (deck != null) ...[
                const SizedBox(height: 16),
                Flexible(
                  child: SizedBox(height: deckHeight, child: deck),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// `남은 예산` / `총 …` / 남은 금액(28/900)과 6 높이 막대. 누르면 예산 화면이 열린다.
class _BudgetBlock extends StatelessWidget {
  const _BudgetBlock({required this.budget, required this.onTap});

  final BidBudget budget;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final total = budget.amount ?? 0;
    final left = budget.remaining ?? 0;
    // 캔버스는 정수 퍼센트로 반올림한다(Math.round(left / total * 100) + '%').
    final ratio = total <= 0 ? 0.0 : (left / total * 100).round() / 100;
    final meta = canvasText(13, FontWeight.w400, c.textSecondary);
    return Semantics(
      container: true,
      button: true,
      label:
          '${BidDeckPage.remainingLabel} ${wonComma(left)}, ${BidDeckPage.totalLabel(total)}',
      onTap: onTap,
      child: ExcludeSemantics(
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.baseline,
                textBaseline: TextBaseline.alphabetic,
                children: [
                  Expanded(
                    child: Text(BidDeckPage.remainingLabel, style: meta),
                  ),
                  Text(BidDeckPage.totalLabel(total), style: meta),
                ],
              ),
              const SizedBox(height: 2),
              Text(
                wonComma(left),
                style: canvasText(
                  28,
                  FontWeight.w900,
                  c.text,
                  spacingEm: -0.04,
                ),
              ),
              const SizedBox(height: 10),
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
            ],
          ),
        ),
      ),
    );
  }
}

/// 금액 칩 셋(캔버스 `radiogroup`): 높이 44 알약, 사이 8, 글자 14/500. 고른 칩은 `surfaceSelected`(라이트
/// #E3E5E9, 다크 #F2F3F5)에 `onSurfaceSelected`, 나머지는 `surface`에 `text`다.
class _AmountChips extends StatelessWidget {
  const _AmountChips({required this.selected, required this.onPick});

  final int selected;

  /// null이면 칩을 누를 수 없다.
  final ValueChanged<int>? onPick;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Row(
      children: [
        for (final (i, amount) in BidRules.amounts.indexed) ...[
          if (i > 0) const SizedBox(width: 8),
          Expanded(
            child: Semantics(
              container: true,
              inMutuallyExclusiveGroup: true,
              checked: amount == selected,
              button: true,
              enabled: onPick != null,
              label: won(amount),
              onTap: onPick == null ? null : () => onPick!(amount),
              child: ExcludeSemantics(
                child: CoraPressable(
                  onTap: onPick == null ? null : () => onPick!(amount),
                  child: SizedBox(
                    height: CoraBidTokens.chipHeight,
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: amount == selected
                            ? c.surfaceSelected
                            : c.surface,
                        borderRadius: BorderRadius.circular(CoraRadius.pill),
                      ),
                      child: Center(
                        child: FittedBox(
                          fit: BoxFit.scaleDown,
                          child: Text(
                            won(amount),
                            maxLines: 1,
                            style: canvasText(
                              14,
                              FontWeight.w500,
                              amount == selected ? c.onSurfaceSelected : c.text,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ],
    );
  }
}

/// 아래 단추(높이 58 알약, 글자 16). 꺼지면 기본 버튼의 라임 꺼짐처럼 `surface` 바탕에 보조색 500 글자다.
class _ActionButton extends StatelessWidget {
  const _ActionButton({
    required this.label,
    required this.background,
    required this.foreground,
    required this.weight,
    required this.onTap,
    this.enabled = true,
  });

  final String label;
  final Color background;
  final Color foreground;
  final FontWeight weight;
  final VoidCallback? onTap;

  /// 꺼진 모양. 날아가는 동안처럼 잠깐 누르지 못하는 때([onTap]이 null)는 모양을 바꾸지 않는다.
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      button: true,
      enabled: enabled,
      label: label,
      onTap: onTap,
      child: ExcludeSemantics(
        child: CoraPressable(
          onTap: onTap,
          child: SizedBox(
            height: CoraBidTokens.actionHeight,
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: enabled ? background : c.surface,
                borderRadius: BorderRadius.circular(CoraRadius.pill),
              ),
              child: Center(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(
                    label,
                    maxLines: 1,
                    style: canvasText(
                      16,
                      enabled ? weight : FontWeight.w500,
                      enabled ? foreground : c.textSecondary,
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
