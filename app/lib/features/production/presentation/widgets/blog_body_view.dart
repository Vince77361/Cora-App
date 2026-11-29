// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 화면·저장소는 태그 before-advertiser-merge에 있다.

import 'package:flutter/material.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/ui/cora_network_photo.dart';
import '../../domain/draft_comment.dart';
import '../../../../core/ui/canvas_text.dart';
import 'comment_list.dart';

/// 블로그 편의 검토 화면(캔버스 밖): 글 본문과 사진을 보고, 댓글을 본문 전체나 고른 사진에 남긴다. `본문 전체`를 누르면
/// 본문, 사진을 누르면 그 사진이 댓글이 가리킬 곳이다.
class BlogBodyView extends StatelessWidget {
  const BlogBodyView({
    super.key,
    required this.bodyText,
    required this.images,
    required this.targetBody,
    required this.targetImage,
    required this.comments,
    required this.selectedId,
    required this.onBody,
    required this.onImage,
    required this.onPick,
  });

  final String bodyText;
  final List<String?> images;

  /// 댓글이 본문으로 가는가(아니면 [targetImage]번째 사진).
  final bool targetBody;
  final int targetImage;
  final List<DraftComment> comments;
  final String? selectedId;
  final VoidCallback onBody;
  final ValueChanged<int> onImage;
  final ValueChanged<DraftComment> onPick;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 10,
            children: [
              Align(
                alignment: Alignment.centerLeft,
                child: _Chip(
                  label: '본문 전체',
                  selected: targetBody,
                  onTap: onBody,
                ),
              ),
              GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: onBody,
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    color: c.surface,
                    borderRadius: BorderRadius.circular(CoraRadius.panel),
                  ),
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Text(
                      bodyText,
                      style: canvasText(
                        15,
                        FontWeight.w400,
                        c.text,
                        height: 1.6,
                      ),
                    ),
                  ),
                ),
              ),
              for (var i = 0; i < images.length; i++)
                _Photo(
                  index: i + 1,
                  url: images[i],
                  selected: !targetBody && targetImage == i + 1,
                  onTap: () => onImage(i + 1),
                ),
            ],
          ),
        ),
        CommentList(comments: comments, selectedId: selectedId, onTap: onPick),
      ],
    );
  }
}

class _Chip extends StatelessWidget {
  const _Chip({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      button: true,
      selected: selected,
      label: label,
      onTap: onTap,
      child: ExcludeSemantics(
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: selected ? c.accent : c.surface,
              borderRadius: BorderRadius.circular(CoraRadius.pill),
            ),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14),
              child: SizedBox(
                height: 36,
                child: Center(
                  widthFactor: 1,
                  child: Text(
                    label,
                    style: canvasText(
                      13,
                      FontWeight.w500,
                      selected ? c.onAccent : c.text,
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

class _Photo extends StatelessWidget {
  const _Photo({
    required this.index,
    required this.url,
    required this.selected,
    required this.onTap,
  });

  final int index;
  final String? url;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      button: true,
      selected: selected,
      label: '$index번째 사진',
      onTap: onTap,
      child: ExcludeSemantics(
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          child: DecoratedBox(
            position: DecorationPosition.foreground,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(CoraRadius.sm),
              border: selected ? Border.all(color: c.accent, width: 4) : null,
            ),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(CoraRadius.sm),
              child: SizedBox(
                height: 220,
                child: CoraNetworkPhoto(url: url, fit: BoxFit.cover),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
