import 'package:flutter/material.dart';

import '../../../../core/navigation/cora_transitions.dart';
import '../../../../core/ui/cora_field_box.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../offer_terms/presentation/widgets/offer_sheet_frame.dart';
import '../../../production/presentation/widgets/draft_confirm_sheet.dart';
import '../edit_profile_text.dart';

/// 자유 꼬리표를 입력하는 시트(캔버스 밖). 다듬은 꼬리표를 돌려주고, 그냥 닫으면 null이다.
Future<String?> showAddTagSheet(BuildContext context) {
  FocusManager.instance.primaryFocus?.unfocus();
  return Navigator.of(context, rootNavigator: true).push<String>(
    CoraTransitions.sheet<String>(const AddTagSheet()).createRoute(context),
  );
}

/// 자유 꼬리표를 지울지 묻는다(캔버스 밖). `지우기`면 true, `취소`나 바깥을 누르면 null이다.
Future<bool?> showRemoveTagSheet(BuildContext context) => showDraftConfirmSheet(
  context,
  message: EditProfileText.removeTagTitle,
  yes: EditProfileText.removeTag,
  no: EditProfileText.cancel,
);

class AddTagSheet extends StatefulWidget {
  const AddTagSheet({super.key});

  static const fieldKey = ValueKey<String>('addTag.field');

  @override
  State<AddTagSheet> createState() => _AddTagSheetState();
}

class _AddTagSheetState extends State<AddTagSheet> {
  final _controller = TextEditingController();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  // 입력 칸이 이미 `#`·공백을 떼므로 비었는지만 보면 된다.
  bool get _canAdd => _controller.text.isNotEmpty;

  void _add() {
    if (!_canAdd) return;
    FocusManager.instance.primaryFocus?.unfocus();
    Navigator.of(context).pop<String>(cleanTagInput(_controller.text));
  }

  @override
  Widget build(BuildContext context) {
    return OfferSheetFrame(
      title: EditProfileText.addTagTitle,
      fields: [
        CoraFieldBox(
          fieldKey: AddTagSheet.fieldKey,
          label: EditProfileText.addTagField,
          hint: EditProfileText.addTagHint,
          controller: _controller,
          onChanged: (_) => setState(() {}),
          inputFormatters: [tagInputFormatter],
          onSubmitted: (_) => _add(),
        ),
      ],
      actions: [
        CoraPrimaryButton(
          label: EditProfileText.addTagConfirm,
          look: CoraPrimaryButtonLook.accent,
          onPressed: _canAdd ? _add : null,
        ),
      ],
    );
  }
}
