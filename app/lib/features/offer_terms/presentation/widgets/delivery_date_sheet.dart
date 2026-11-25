import 'package:flutter/material.dart';

import '../../../../core/navigation/cora_transitions.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../store_onboarding/presentation/widgets/store_icons.dart';
import 'offer_sheet_frame.dart';

/// 판본을 낼 때 고를 수 있는 납품일의 범위: 오늘(한국)+4일부터 +60일까지. 서버의
/// `DELIVERY_MIN_LEAD_DAYS`·`DELIVERY_MAX_DAYS`와 같은 값이다(수락 때 결제 기한 3일 + 하루, 보관 기간 상한).
/// 서버가 최종으로 검사하고, 앱은 어긋난 날짜를 고르지 못하게만 한다.
const deliveryMinLeadDays = 4;
const deliveryMaxDays = 60;

/// [today](한국 날짜) 기준으로 고를 수 있는 첫날과 마지막 날.
({DateTime first, DateTime last}) deliveryDateRange(DateTime today) => (
  first: DateTime(today.year, today.month, today.day + deliveryMinLeadDays),
  last: DateTime(today.year, today.month, today.day + deliveryMaxDays),
);

/// 납품일 줄을 눌렀을 때 여는 시트(캔버스 밖): `결제 후 14일 안`으로 되돌리는 선택지와 달력. 고르면
/// `(date: 날짜)`, `결제 후 14일 안`을 누르면 `(date: null)`, 그냥 닫으면 null을 돌려준다.
Future<({DateTime? date})?> showDeliveryDateSheet(
  BuildContext context, {
  required DateTime today,
  required DateTime? selected,
}) {
  FocusManager.instance.primaryFocus?.unfocus();
  return Navigator.of(context, rootNavigator: true).push<({DateTime? date})>(
    CoraTransitions.sheet<({DateTime? date})>(
      DeliveryDateSheet(today: today, selected: selected),
    ).createRoute(context),
  );
}

class DeliveryDateSheet extends StatefulWidget {
  const DeliveryDateSheet({
    super.key,
    required this.today,
    required this.selected,
  });

  /// 한국 날짜로 오늘. 범위가 여기서 정해진다.
  final DateTime today;

  /// 지금 정해진 날짜. 없으면 `결제 후 14일 안`이다.
  final DateTime? selected;

  static const title = '납품일';
  static const fourteenDays = '결제 후 14일 안';
  static const confirm = '이 날짜로 정하기';

  @override
  State<DeliveryDateSheet> createState() => _DeliveryDateSheetState();
}

class _DeliveryDateSheetState extends State<DeliveryDateSheet> {
  late final _range = deliveryDateRange(widget.today);

  /// 달력에서 고른 날(달력이 보이는 선택과 같다). 처음에는 정해진 날짜가 범위 안일 때만 이어받고, 아니면(날짜가
  /// 없거나, 앞 판본의 날짜가 그사이 너무 가까워졌다면) 고를 수 있는 첫날이다.
  late DateTime _chosen = _inRange(widget.selected)
      ? _day(widget.selected!)
      : _range.first;

  static DateTime _day(DateTime d) => DateTime(d.year, d.month, d.day);

  bool _inRange(DateTime? d) {
    if (d == null) return false;
    final day = _day(d);
    return !day.isBefore(_range.first) && !day.isAfter(_range.last);
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return OfferSheetFrame(
      title: DeliveryDateSheet.title,
      fields: [
        _FourteenDaysRow(
          selected: widget.selected == null,
          onTap: () =>
              Navigator.of(context).pop<({DateTime? date})>((date: null)),
        ),
        // 달력은 보관함의 날짜 시트(AvailableDateSheet)와 같은 기본 달력이다. 기본 오늘 표시는 `primary`(라임)라
        // 라이트에서 흰 바탕에 거의 안 보여, 오늘의 글자와 테두리만 본문색으로 바꾼다.
        Theme(
          data: Theme.of(context).copyWith(
            datePickerTheme: DatePickerThemeData(
              todayForegroundColor: WidgetStateProperty.resolveWith(
                (states) =>
                    states.contains(WidgetState.selected) ? null : colors.text,
              ),
              todayBorder: BorderSide(color: colors.text),
            ),
          ),
          child: CalendarDatePicker(
            initialDate: _chosen,
            firstDate: _range.first,
            lastDate: _range.last,
            currentDate: widget.today,
            onDateChanged: (date) => _chosen = _day(date),
          ),
        ),
      ],
      actions: [
        CoraPrimaryButton(
          label: DeliveryDateSheet.confirm,
          look: CoraPrimaryButtonLook.accent,
          onPressed: () =>
              Navigator.of(context).pop<({DateTime? date})>((date: _chosen)),
        ),
      ],
    );
  }
}

/// `결제 후 14일 안` 선택지. 날짜를 비우는 길이라 달력 위에 따로 둔다. 지금 값이면 체크가 붙는다.
class _FourteenDaysRow extends StatelessWidget {
  const _FourteenDaysRow({required this.selected, required this.onTap});

  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      button: true,
      selected: selected,
      onTap: onTap,
      child: ExcludeSemantics(
        child: CoraPressable(
          onTap: onTap,
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: c.surface,
              borderRadius: BorderRadius.circular(CoraRadius.lg),
            ),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 56),
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 16,
                  vertical: 10,
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        DeliveryDateSheet.fourteenDays,
                        style: CoraTextStyles.bodyLarge.copyWith(color: c.text),
                      ),
                    ),
                    if (selected)
                      StoreIcon(StoreIconPainter.selected(c.text), size: 18),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
