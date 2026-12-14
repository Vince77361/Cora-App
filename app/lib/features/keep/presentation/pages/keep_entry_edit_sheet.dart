import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/navigation/cora_transitions.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/time/clock.dart';
import '../../../../core/time/kst.dart';
import '../../../../core/ui/cora_field_box.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/theme/cora_toast_tokens.dart';
import '../../../../core/ui/cora_toast.dart';
import '../../../../core/ui/canvas_text.dart';
import '../../../offer_terms/presentation/widgets/offer_sheet_frame.dart';
import '../../domain/keep_entry.dart';
import '../keep_text.dart';
import '../viewmodels/keep_entry_edit_view_model.dart';
import '../widgets/value_sheets.dart';

/// 보관함 줄의 편집 시트를 연다(캔버스 밖). `가능한 날`과 `희망 제작비`를 고치고 `저장`한다. 저장했으면 서버가 돌려준
/// 줄이고, 그냥 닫으면 null이다.
Future<KeepEntry?> showKeepEntryEditSheet(
  BuildContext context,
  KeepEntry entry,
) {
  FocusManager.instance.primaryFocus?.unfocus();
  return Navigator.of(context, rootNavigator: true).push<KeepEntry>(
    CoraTransitions.sheet<KeepEntry>(
      KeepEntryEditSheet(entry: entry),
    ).createRoute(context),
  );
}

class KeepEntryEditSheet extends ConsumerStatefulWidget {
  const KeepEntryEditSheet({super.key, required this.entry});

  final KeepEntry entry;

  static const feeKey = ValueKey<String>('keepEdit.fee');
  static const dateKey = ValueKey<String>('keepEdit.date');

  @override
  ConsumerState<KeepEntryEditSheet> createState() => _KeepEntryEditSheetState();
}

class _KeepEntryEditSheetState extends ConsumerState<KeepEntryEditSheet> {
  late final _fee = TextEditingController(
    text: widget.entry.hopeFee?.toString() ?? '',
  );

  KeepEditKey get _key => keepEditKeyOf(widget.entry);

  @override
  void dispose() {
    _fee.dispose();
    super.dispose();
  }

  Future<void> _pickDate(KeepEntryEditState state) async {
    final kst = toKst(ref.read(clockProvider).now());
    final picked = await showAvailableDateSheet(
      context,
      today: DateTime(kst.year, kst.month, kst.day),
      initial: state.availableFrom,
      title: KeepTexts.editAvailable,
    );
    if (picked == null || !mounted) return;
    ref
        .read(keepEntryEditViewModelProvider(_key).notifier)
        .setAvailableFrom(picked.date);
  }

  Future<void> _save() async {
    FocusManager.instance.primaryFocus?.unfocus();
    final updated = await ref
        .read(keepEntryEditViewModelProvider(_key).notifier)
        .save();
    if (updated != null && mounted) {
      Navigator.of(context).pop<KeepEntry>(updated);
    }
  }

  @override
  Widget build(BuildContext context) {
    // 저장 실패는 시트 위 토스트로 띄운다(시트는 열어 둬서 다시 시도할 수 있다). 뷰모델이 저장을 시작할 때 failure를
    // 비우므로 같은 실패가 또 나도 매번 뜬다. 희망 제작비 범위 검증(error)은 입력칸 옆에 그대로 둔다.
    ref.listen(keepEntryEditViewModelProvider(_key), (prev, next) {
      final failure = next.failure;
      if (failure != null && failure != prev?.failure) {
        showCoraToast(
          context,
          failure,
          bottomOffset: CoraToastTokens.aboveActionBar,
        );
      }
    });
    final state = ref.watch(keepEntryEditViewModelProvider(_key));
    final vm = ref.read(keepEntryEditViewModelProvider(_key).notifier);
    return OfferSheetFrame(
      title: widget.entry.counterpart.name,
      error: state.error,
      fields: [
        _DateBox(
          key: KeepEntryEditSheet.dateKey,
          label: KeepTexts.editAvailable,
          value: availableFromLabel(state.availableFrom),
          onTap: state.busy ? null : () => _pickDate(state),
        ),
        CoraFieldBox(
          fieldKey: KeepEntryEditSheet.feeKey,
          label: KeepTexts.editFeeField,
          controller: _fee,
          enabled: !state.busy,
          onChanged: vm.setFeeText,
          keyboardType: TextInputType.number,
          inputFormatters: [
            FilteringTextInputFormatter.digitsOnly,
            LengthLimitingTextInputFormatter(8),
          ],
          onSubmitted: (_) => _save(),
        ),
      ],
      actions: [
        CoraPrimaryButton(
          label: KeepTexts.editSave,
          look: CoraPrimaryButtonLook.accent,
          onPressed: state.busy ? null : _save,
        ),
      ],
    );
  }
}

/// 날짜를 보이고 누르면 고르게 하는 칸. 모양은 [CoraFieldBox]와 같다(모서리 20, `surface`, 안쪽 14 / 18).
class _DateBox extends StatelessWidget {
  const _DateBox({
    super.key,
    required this.label,
    required this.value,
    required this.onTap,
  });

  final String label;
  final String value;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      button: true,
      enabled: onTap != null,
      label: '$label $value',
      onTap: onTap,
      child: ExcludeSemantics(
        child: CoraPressable(
          onTap: onTap,
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: c.surface,
              borderRadius: BorderRadius.circular(CoraRadius.field),
            ),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    label,
                    style: canvasText(12, FontWeight.w400, c.textSecondary),
                  ),
                  const SizedBox(height: 4),
                  Text(value, style: canvasText(16, FontWeight.w500, c.text)),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
