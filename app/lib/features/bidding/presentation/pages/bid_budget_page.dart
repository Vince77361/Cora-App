import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_field_box.dart';
import '../../../../core/ui/cora_page_header.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_select_card.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../../core/ui/cora_toast.dart';
import '../../../offer_terms/presentation/offer_terms_text.dart';
import '../../domain/bid_budget.dart';
import '../../domain/bid_repository.dart';
import '../viewmodels/bid_budget_view_model.dart';

/// 이번 주 입찰 예산(설계 5.2, 시안 없음). 역할 고르기(A1)의 선택 카드와 보상 설정(F1)의 머리·아래 단추 모양을
/// 그대로 쓴다. 저장하면 `true`를 돌려주며 닫힌다(빠른 입찰이 예산을 다시 읽는다).
class BidBudgetPage extends ConsumerStatefulWidget {
  const BidBudgetPage({super.key});

  // 문구는 설계 5.2 그대로다. [제안] 7번 계획 문구.
  static const title = '이번 주에 얼마까지 쓸까요?';
  static const description = '월요일 0시에 새로 시작해요. 서비스 수수료는 결제할 때 따로 보여 드려요.';
  static const customLabel = '직접 입력';
  static const fieldLabel = '금액 (원)';
  static const stepError = '3만 원 이상, 1만 원 단위로 넣어 주세요.';
  static const save = '이 예산으로 입찰하기';

  // [제안] 불러오기 실패 제목과 저장 실패 기본 문구(서버 409 문구가 있으면 그것을 쓴다).
  static const loadFailed = '예산을 불러오지 못했어요.';
  static const saveFailed = '잠시 뒤 다시 시도해 주세요.';

  @override
  ConsumerState<BidBudgetPage> createState() => _BidBudgetPageState();
}

class _BidBudgetPageState extends ConsumerState<BidBudgetPage> {
  final _custom = TextEditingController();

  /// 고른 빠른 선택 금액. 직접 입력을 고르면 null이다.
  int? _preset;
  bool _customPicked = false;

  /// 처음 불러온 예산으로 고른 값을 한 번만 채운다(그 뒤에는 사용자가 고른 것을 둔다).
  bool _filled = false;
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    _custom.dispose();
    super.dispose();
  }

  void _fill(BidBudget budget) {
    if (_filled) return;
    _filled = true;
    final amount = budget.amount;
    if (amount == null) return;
    if (BidRules.budgetPresets.contains(amount)) {
      _preset = amount;
    } else {
      _customPicked = true;
      _custom.text = '$amount';
    }
  }

  void _pickPreset(int amount) => setState(() {
    _preset = amount;
    _customPicked = false;
    _error = null;
  });

  void _pickCustom() => setState(() {
    _preset = null;
    _customPicked = true;
    _error = null;
  });

  bool get _canSave =>
      !_saving &&
      (_preset != null || (_customPicked && _custom.text.isNotEmpty));

  Future<void> _save() async {
    final amount = _customPicked ? int.tryParse(_custom.text) : _preset;
    if (amount == null || !BidRules.isValidBudget(amount)) {
      setState(() => _error = BidBudgetPage.stepError);
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await ref.read(bidBudgetViewModelProvider.notifier).save(amount);
    } on BidFailure catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      // 저장 실패는 토스트로 띄운다. 3만 원 단위 입력 검증(stepError)은 입력칸 옆에 그대로 둔다.
      // 저장을 누를 때마다 직접 부르므로 같은 실패가 또 나도 매번 뜬다.
      showCoraToast(context, e.message ?? BidBudgetPage.saveFailed);
      return;
    }
    if (!mounted) return;
    _saving = false;
    // 빠른 입찰이 열었으면 돌아가 예산을 다시 읽게 하고, 바로 열렸으면 빠른 입찰로 간다.
    if (context.canPop()) {
      context.pop(true);
    } else {
      context.go(AppRoutes.storeBids);
    }
  }

  void _back() {
    if (context.canPop()) {
      context.pop(false);
    } else {
      // 예산 없이 빠른 입찰로 가면 다시 이 화면이 열리므로 제안함으로 간다.
      context.go(AppRoutes.storeProposals);
    }
  }

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(bidBudgetViewModelProvider);
    final Widget body;
    if (async.value case final budget?) {
      _fill(budget);
      body = _form(context);
    } else if (async.hasError) {
      body = CoraStateView.loadFailed(
        title: BidBudgetPage.loadFailed,
        onRetry: () => ref.invalidate(bidBudgetViewModelProvider),
      );
    } else {
      body = const CoraStateView.loading();
    }
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            CoraPageHeader(onBack: _back, extent: 64),
            Expanded(child: body),
          ],
        ),
      ),
    );
  }

  Widget _form(BuildContext context) {
    final c = context.colors;
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(16, 20, 16, 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Semantics(
                        header: true,
                        child: Text(
                          BidBudgetPage.title,
                          style: CoraTextStyles.title.copyWith(color: c.text),
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        BidBudgetPage.description,
                        style: CoraTextStyles.bodySmall.copyWith(
                          color: c.textSecondary,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 20),
                for (final amount in BidRules.budgetPresets) ...[
                  CoraSelectCard(
                    title: won(amount),
                    selected: !_customPicked && _preset == amount,
                    onTap: () => _pickPreset(amount),
                  ),
                  const SizedBox(height: 8),
                ],
                CoraSelectCard(
                  title: BidBudgetPage.customLabel,
                  selected: _customPicked,
                  onTap: _pickCustom,
                ),
                if (_customPicked) ...[
                  const SizedBox(height: 8),
                  CoraFieldBox(
                    label: BidBudgetPage.fieldLabel,
                    controller: _custom,
                    keyboardType: TextInputType.number,
                    maxLength: 8,
                    inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                    onChanged: (_) => setState(() => _error = null),
                    onSubmitted: (_) {
                      if (_canSave) _save();
                    },
                  ),
                ],
              ],
            ),
          ),
        ),
        Padding(
          padding: EdgeInsets.fromLTRB(16, 0, 16, bottom),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (_error != null)
                Padding(
                  padding: const EdgeInsets.fromLTRB(8, 0, 8, 8),
                  child: Semantics(
                    liveRegion: true,
                    child: Text(
                      _error!,
                      style: CoraTextStyles.meta.copyWith(
                        color: c.textSecondary,
                      ),
                    ),
                  ),
                ),
              CoraPrimaryButton(
                label: BidBudgetPage.save,
                onPressed: _canSave ? _save : null,
                look: CoraPrimaryButtonLook.accent,
              ),
            ],
          ),
        ),
      ],
    );
  }
}
