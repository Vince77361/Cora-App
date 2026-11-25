import 'package:flutter/material.dart';

import '../../../../core/text/utf16_length_limiting_formatter.dart';
import '../../../../core/ui/cora_field_box.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../chat/presentation/widgets/chat_sheet.dart';
import '../../domain/collaboration.dart';
import '../store_collaboration_text.dart';

/// `문제가 있어요`를 누르면 올라오는 시트(설계 4.6): 사유 넷 중 하나, 설명(200자, 선택), `운영팀에 알리기`.
/// 대화방의 신고 시트와 같은 틀(`chat_sheet.dart`)이라 모양과 키보드 동작이 같다.
///
/// [onSubmit]은 성공하거나 이미 결정돼 최신 상태로 바뀌었으면 null, 실패하면 시트에 보일 문구를 돌려준다.
/// null이면 시트가 `true`로 닫히고, 문구가 있으면 쓴 글을 잃지 않게 시트를 연 채 그 문구를 보인다.
Future<bool?> showDeliveryDisputeSheet(
  BuildContext context, {
  required Future<String?> Function(DeliveryDisputeReason reason, String? note)
  onSubmit,
}) => showChatSheet<bool>(
  context,
  (_) => DeliveryDisputeSheet(onSubmit: onSubmit),
);

class DeliveryDisputeSheet extends StatefulWidget {
  const DeliveryDisputeSheet({super.key, required this.onSubmit});

  final Future<String?> Function(DeliveryDisputeReason reason, String? note)
  onSubmit;

  @override
  State<DeliveryDisputeSheet> createState() => _DeliveryDisputeSheetState();
}

class _DeliveryDisputeSheetState extends State<DeliveryDisputeSheet>
    with ChatSheetAction {
  final _detail = TextEditingController();
  DeliveryDisputeReason? _reason;

  @override
  void dispose() {
    _detail.dispose();
    super.dispose();
  }

  /// 공백뿐인 설명은 없는 것으로 보낸다(서버도 같게 저장한다).
  String? get _note {
    final text = _detail.text.trim();
    return text.isEmpty ? null : text;
  }

  @override
  Widget build(BuildContext context) => ChatSheetBody(
    children: [
      const ChatSheetHeading(
        title: deliverySheetTitle,
        body: deliverySheetNote,
      ),
      const SizedBox(height: 8),
      for (final reason in DeliveryDisputeReason.values)
        ChatReasonRow(
          label: deliveryReasonLabel(reason),
          picked: _reason == reason,
          onTap: busy ? null : () => setState(() => _reason = reason),
        ),
      const SizedBox(height: 12),
      CoraFieldBox(
        label: deliveryDetailLabel,
        controller: _detail,
        enabled: !busy,
        inputFormatters: const [
          Utf16LengthLimitingFormatter(deliveryDetailMax),
        ],
        minLines: 3,
        maxLines: 5,
        keyboardType: TextInputType.multiline,
        textInputAction: TextInputAction.newline,
        onChanged: (_) {},
      ),
      const SizedBox(height: 20),
      if (error != null) ChatSheetError(text: error!),
      CoraPrimaryButton(
        label: deliverySend,
        onPressed: _reason == null || busy
            ? null
            : () => runAction(() => widget.onSubmit(_reason!, _note)),
      ),
    ],
  );
}
