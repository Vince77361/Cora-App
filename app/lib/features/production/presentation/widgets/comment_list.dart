// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 화면·저장소는 태그 before-advertiser-merge에 있다.

import 'package:flutter/material.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_production_tokens.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../domain/draft_comment.dart';
import '../../../../core/ui/canvas_text.dart';
import '../production_text.dart';

/// 댓글 목록(캔버스 `ul`, 좌우 12): 위치 글자와 내용이 한 줄에 놓이고, 고른 줄은 연한 라임 바탕이다.
/// 줄을 누르면 [onTap]이 불려 그 위치로 간다.
class CommentList extends StatelessWidget {
  const CommentList({
    super.key,
    required this.comments,
    required this.selectedId,
    required this.onTap,
  });

  final List<DraftComment> comments;
  final String? selectedId;
  final ValueChanged<DraftComment> onTap;

  @override
  Widget build(BuildContext context) {
    if (comments.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final comment in comments)
            _Row(
              comment: comment,
              selected: comment.id == selectedId,
              onTap: () => onTap(comment),
            ),
        ],
      ),
    );
  }
}

class _Row extends StatelessWidget {
  const _Row({
    required this.comment,
    required this.selected,
    required this.onTap,
  });

  final DraftComment comment;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    // 고른 줄은 라이트·다크 모두 연한 라임 바탕이라 글자는 어둡게 둔다(다크 캔버스는 이 바탕에 밝은 글자를 얹어 읽을 수 없다).
    final place = selected ? CoraProductionTokens.onSelectedRow : c.text;
    final body = selected
        ? CoraProductionTokens.onSelectedRow
        : c.textSecondary;
    final isSecond = comment.anchor.kind == AnchorKind.second;
    return Semantics(
      container: true,
      button: true,
      selected: selected,
      onTap: onTap,
      child: ExcludeSemantics(
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: selected ? CoraProductionTokens.selectedRow : null,
              borderRadius: BorderRadius.circular(CoraRadius.sm),
            ),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.baseline,
                textBaseline: TextBaseline.alphabetic,
                spacing: 12,
                children: [
                  SizedBox(
                    width: isSecond ? 42 : 76,
                    child: Text(
                      commentPlace(comment.anchor),
                      style: canvasText(13, FontWeight.w500, place),
                    ),
                  ),
                  Expanded(
                    child: Text(
                      comment.text,
                      style: canvasText(
                        14,
                        FontWeight.w400,
                        body,
                        height: 1.45,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
