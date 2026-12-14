import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../domain/place_link_card.dart';
import '../../domain/place_link_repository.dart';
import '../viewmodels/pending_place_links_view_model.dart';
import 'place_link_confirm_card.dart';
import '../../../../core/ui/cora_toast.dart';

/// A2에서 체험단 후기 글을 넣은 직후, 다음 화면으로 가기 전에 올라오는 확인 시트(설계 7.1, 캔버스 밖).
///
/// 답하거나 닫으면 끝난다(부른 쪽이 원래 흐름으로 이어 간다). 닫으면 카드는 답 없이 대기로 남아 게시글
/// 목록 화면에 다시 보인다. 서버가 답을 거절하면(409 등) 시트를 닫고 서버 문구를 안내로 띄운다. 그 답은
/// 이 흐름에서 되돌릴 수 없으므로 흐름은 그대로 이어 간다.
Future<void> showPlaceLinkConfirmSheet(
  BuildContext context,
  PlaceLinkCard card,
) async {
  final c = context.colors;
  final message = await showModalBottomSheet<String>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: c.background,
    barrierColor: c.scrim.withValues(alpha: 0.4),
    elevation: 0,
    showDragHandle: false,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(CoraRadius.xxl)),
    ),
    builder: (_) => PlaceLinkConfirmSheet(card: card),
  );
  // 시트가 닫힌 뒤에는 화면 쪽 context로 안내를 띄운다.
  if (message != null && context.mounted) showCoraToast(context, message);
}

class PlaceLinkConfirmSheet extends ConsumerStatefulWidget {
  const PlaceLinkConfirmSheet({super.key, required this.card});

  final PlaceLinkCard card;

  @override
  ConsumerState<PlaceLinkConfirmSheet> createState() =>
      _PlaceLinkConfirmSheetState();
}

class _PlaceLinkConfirmSheetState extends ConsumerState<PlaceLinkConfirmSheet> {
  bool _busy = false;

  Future<void> _answer(bool yes) async {
    if (_busy) return;
    setState(() => _busy = true);
    final repo = ref.read(placeLinkRepositoryProvider);
    String? message;
    try {
      if (yes) {
        await repo.confirm(widget.card.id);
      } else {
        await repo.reject(widget.card.id);
      }
    } on PlaceLinkFailure catch (failure) {
      message = placeLinkFailureMessage(failure);
    }
    if (mounted) Navigator.of(context).pop(message);
  }

  @override
  Widget build(BuildContext context) {
    final bottom = math.max(24.0, MediaQuery.viewPaddingOf(context).bottom);
    return SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(16, 28, 16, bottom),
      child: PlaceLinkConfirmCard(
        card: widget.card,
        enabled: !_busy,
        onAnswer: _answer,
      ),
    );
  }
}
