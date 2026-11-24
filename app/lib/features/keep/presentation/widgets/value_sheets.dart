import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/navigation/cora_transitions.dart';
import '../../../../core/ui/cora_field_box.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_secondary_button.dart';
import '../../../offer_terms/presentation/widgets/offer_sheet_frame.dart';
import '../keep_text.dart';
import '../viewmodels/keep_entry_edit_view_model.dart'
    show keepFeeMax, keepFeeMin, keepFeeStep;

/// 날짜를 고르는 시트(캔버스 밖). 오늘부터 2년 뒤까지 고른다. 저장하면 `(date: 날짜)`, 비우면 `(date: null)`,
/// 그냥 닫으면 null이다.
Future<({DateTime? date})?> showAvailableDateSheet(
  BuildContext context, {
  required DateTime today,
  DateTime? initial,
  required String title,
}) {
  FocusManager.instance.primaryFocus?.unfocus();
  return Navigator.of(context, rootNavigator: true).push<({DateTime? date})>(
    CoraTransitions.sheet<({DateTime? date})>(
      AvailableDateSheet(today: today, initial: initial, title: title),
    ).createRoute(context),
  );
}

class AvailableDateSheet extends StatefulWidget {
  const AvailableDateSheet({
    super.key,
    required this.today,
    required this.title,
    this.initial,
  });

  /// 한국 날짜로 오늘. 이보다 앞은 고르지 못한다.
  final DateTime today;
  final DateTime? initial;
  final String title;

  @override
  State<AvailableDateSheet> createState() => _AvailableDateSheetState();
}

class _AvailableDateSheetState extends State<AvailableDateSheet> {
  /// 사용자가 달력에서 고른 날. 안 골랐으면 null이고, 그때 `저장`은 처음 값을 그대로 돌려준다(지난 날짜도 오늘로 바꾸지
  /// 않는다).
  DateTime? _chosen;

  /// 달력이 처음 보여 줄 날. 달력은 오늘보다 앞을 보여 주지 못해 지난 값은 오늘로 보이게만 한다.
  DateTime get _shown {
    final base = widget.initial ?? widget.today;
    final day = DateTime(base.year, base.month, base.day);
    return day.isBefore(widget.today) ? widget.today : day;
  }

  /// `저장`이 돌려줄 값.
  DateTime get _result {
    final initial = widget.initial;
    if (_chosen != null) return _chosen!;
    if (initial == null) return _shown;
    return DateTime(initial.year, initial.month, initial.day);
  }

  @override
  Widget build(BuildContext context) {
    return OfferSheetFrame(
      title: widget.title,
      fields: [
        CalendarDatePicker(
          initialDate: _shown,
          firstDate: widget.today,
          lastDate: DateTime(
            widget.today.year + 2,
            widget.today.month,
            widget.today.day,
          ),
          onDateChanged: (date) => _chosen = date,
        ),
      ],
      actions: [
        CoraPrimaryButton(
          label: KeepTexts.editSave,
          look: CoraPrimaryButtonLook.accent,
          onPressed: () =>
              Navigator.of(context).pop<({DateTime? date})>((date: _result)),
        ),
        if (widget.initial != null)
          CoraSecondaryButton(
            label: KeepTexts.editClear,
            onPressed: () =>
                Navigator.of(context).pop<({DateTime? date})>((date: null)),
          ),
      ],
    );
  }
}

/// 희망 제작비를 적는 시트(캔버스 밖). 1만 원 단위로 1만 원부터 1,000만 원까지 받는다. 저장하면 `(fee: 금액)`,
/// 비우면 `(fee: null)`, 그냥 닫으면 null이다.
Future<({int? fee})?> showHopeFeeSheet(
  BuildContext context, {
  required String title,
  int? initial,
}) {
  FocusManager.instance.primaryFocus?.unfocus();
  return Navigator.of(context, rootNavigator: true).push<({int? fee})>(
    CoraTransitions.sheet<({int? fee})>(
      HopeFeeSheet(title: title, initial: initial),
    ).createRoute(context),
  );
}

class HopeFeeSheet extends StatefulWidget {
  const HopeFeeSheet({super.key, required this.title, this.initial});

  final String title;
  final int? initial;

  static const valueKey = ValueKey<String>('hopeFee.value');

  @override
  State<HopeFeeSheet> createState() => _HopeFeeSheetState();
}

class _HopeFeeSheetState extends State<HopeFeeSheet> {
  late final _value = TextEditingController(
    text: widget.initial?.toString() ?? '',
  );
  String? _error;

  @override
  void dispose() {
    _value.dispose();
    super.dispose();
  }

  void _save() {
    final fee = int.tryParse(_value.text.trim());
    if (fee == null ||
        fee < keepFeeMin ||
        fee > keepFeeMax ||
        fee % keepFeeStep != 0) {
      setState(() => _error = KeepTexts.feeRangeMessage);
      return;
    }
    FocusManager.instance.primaryFocus?.unfocus();
    Navigator.of(context).pop<({int? fee})>((fee: fee));
  }

  @override
  Widget build(BuildContext context) {
    return OfferSheetFrame(
      title: widget.title,
      error: _error,
      fields: [
        CoraFieldBox(
          fieldKey: HopeFeeSheet.valueKey,
          label: KeepTexts.editFeeField,
          controller: _value,
          onChanged: (_) => setState(() => _error = null),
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
          onPressed: _save,
        ),
        if (widget.initial != null)
          CoraSecondaryButton(
            label: KeepTexts.editClear,
            onPressed: () =>
                Navigator.of(context).pop<({int? fee})>((fee: null)),
          ),
      ],
    );
  }
}
