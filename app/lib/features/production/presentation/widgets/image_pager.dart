// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 화면·저장소는 태그 before-advertiser-merge에 있다.

import 'package:flutter/material.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_production_tokens.dart';
import '../../../../core/ui/cora_network_photo.dart';
import '../../domain/draft_comment.dart';
import '../../../../core/ui/canvas_text.dart';
import 'comment_list.dart';
import 'draft_video_player.dart';

/// 카드뉴스 편의 검토 화면: 장을 넘겨 보는 칸(영상 칸과 같은 300 높이)과 `n / 전체`, 고른 댓글 상자, 댓글 목록. 지금 보는
/// 장이 댓글이 가리킬 곳이다. 댓글 줄을 누르면 그 장으로 간다.
class ImagePager extends StatefulWidget {
  const ImagePager({
    super.key,
    required this.images,
    required this.page,
    required this.comments,
    required this.selected,
    required this.onPage,
    required this.onSelect,
  });

  /// 서명 주소. 파일을 정리했으면 null이다.
  final List<String?> images;

  /// 지금 보는 장(1부터).
  final int page;
  final List<DraftComment> comments;
  final DraftComment? selected;
  final ValueChanged<int> onPage;
  final ValueChanged<DraftComment> onSelect;

  @override
  State<ImagePager> createState() => _ImagePagerState();
}

class _ImagePagerState extends State<ImagePager> {
  late final PageController _controller = PageController(
    initialPage: widget.page - 1,
  );

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _pick(DraftComment comment) {
    widget.onSelect(comment);
    final page = comment.anchor.position ?? 1;
    if (_controller.hasClients) {
      _controller.animateToPage(
        page - 1,
        duration: const Duration(milliseconds: 250),
        curve: Curves.easeOut,
      );
    }
    widget.onPage(page);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final selected = widget.selected;
    final showBubble =
        selected != null && (selected.anchor.position ?? 1) == widget.page;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SizedBox(
          height: 300,
          child: Stack(
            fit: StackFit.expand,
            children: [
              ColoredBox(color: c.photoPlaceholder),
              PageView.builder(
                controller: _controller,
                itemCount: widget.images.length,
                onPageChanged: (i) => widget.onPage(i + 1),
                itemBuilder: (_, i) => Semantics(
                  label: '${i + 1}번째 장',
                  image: true,
                  child: CoraNetworkPhoto(
                    url: widget.images[i],
                    fit: BoxFit.contain,
                    background: c.photoPlaceholder,
                  ),
                ),
              ),
              Positioned(
                left: 14,
                top: 12,
                child: IgnorePointer(
                  child: Text(
                    '${widget.page} / ${widget.images.length}',
                    style: canvasText(14, FontWeight.w500, c.onPhoto).copyWith(
                      shadows: const [
                        Shadow(
                          color: CoraProductionTokens.timeShadow,
                          blurRadius: 6,
                          offset: Offset(0, 1),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              if (showBubble)
                Positioned(
                  left: 16,
                  right: 56,
                  bottom: 16,
                  child: SelectedCommentBubble(comment: selected),
                ),
            ],
          ),
        ),
        CommentList(
          comments: widget.comments,
          selectedId: selected?.id,
          onTap: _pick,
        ),
      ],
    );
  }
}
