import 'package:flutter/material.dart';

import '../../../../core/navigation/cora_transitions.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_secondary_button.dart';
import '../../../offer_terms/presentation/widgets/offer_sheet_frame.dart';
import '../edit_profile_text.dart';

/// 가능한 시작일을 고르는 시트(캔버스 밖). 오늘부터 2년 뒤까지 고른다. `정하기`면 `(date: 날짜)`, `지우기`면
/// `(date: null)`, 그냥 닫으면 null이다. [today]는 한국 날짜다. 모양은 보관함의 날짜 시트(keep `value_sheets`)를 따른다.
Future<({DateTime? date})?> showAvailableFromSheet(
  BuildContext context, {
  required DateTime today,
  DateTime? initial,
}) {
  FocusManager.instance.primaryFocus?.unfocus();
  return Navigator.of(context, rootNavigator: true).push<({DateTime? date})>(
    CoraTransitions.sheet<({DateTime? date})>(
      AvailableFromSheet(today: today, initial: initial),
    ).createRoute(context),
  );
}

class AvailableFromSheet extends StatefulWidget {
  const AvailableFromSheet({super.key, required this.today, this.initial});

  /// 한국 날짜로 오늘. 이보다 앞은 고르지 못한다.
  final DateTime today;

  /// 지금 정해 둔 날. 오늘보다 앞이면 `지우기`만 의미가 있고 달력은 오늘을 보인다.
  final DateTime? initial;

  @override
  State<AvailableFromSheet> createState() => _AvailableFromSheetState();
}

class _AvailableFromSheetState extends State<AvailableFromSheet> {
  /// 달력에서 고른 날. 안 골랐으면 null이고, 그때 `정하기`는 달력이 처음 보인 날을 돌려준다.
  DateTime? _chosen;

  // 달력은 오늘보다 앞을 보이지 못해 지난 값은 오늘로 보이게만 한다.
  DateTime get _shown {
    final base = widget.initial ?? widget.today;
    final day = DateTime(base.year, base.month, base.day);
    return day.isBefore(widget.today) ? widget.today : day;
  }

  @override
  Widget build(BuildContext context) {
    final today = widget.today;
    return OfferSheetFrame(
      title: EditProfileText.dateSheetTitle,
      fields: [
        CalendarDatePicker(
          initialDate: _shown,
          firstDate: today,
          lastDate: DateTime(today.year + 2, today.month, today.day),
          onDateChanged: (date) => _chosen = date,
        ),
      ],
      actions: [
        CoraPrimaryButton(
          label: EditProfileText.dateSet,
          look: CoraPrimaryButtonLook.accent,
          onPressed: () => Navigator.of(
            context,
          ).pop<({DateTime? date})>((date: _chosen ?? _shown)),
        ),
        if (widget.initial != null)
          CoraSecondaryButton(
            label: EditProfileText.dateClear,
            onPressed: () =>
                Navigator.of(context).pop<({DateTime? date})>((date: null)),
          ),
      ],
    );
  }
}
