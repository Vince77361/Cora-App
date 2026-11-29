// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 화면·저장소는 태그 before-advertiser-merge에 있다.

import 'package:flutter/material.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/ui/canvas_text.dart';
import '../production_text.dart';

/// 댓글 입력줄(캔버스: 높이 50, 안쪽 0 6 0 16, 알약, `surface` 바탕, 40 크기 라임 보내기 버튼). 300자를 넘기면 보내기가
/// 꺼지고 `300자까지 남길 수 있어요.`가 보인다. [onSend]는 성공하면 true를 돌려주고, 그러면 입력을 비운다.
class CommentComposer extends StatefulWidget {
  const CommentComposer({
    super.key,
    required this.hint,
    required this.onSend,
    this.notice,
  });

  final String hint;
  final Future<bool> Function(String text) onSend;

  /// 보낸 결과 안내(서버 문구나 일반 실패 문구).
  final String? notice;

  static const maxChars = 300;

  @override
  State<CommentComposer> createState() => _CommentComposerState();
}

class _CommentComposerState extends State<CommentComposer> {
  final _controller = TextEditingController();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  int get _length => _controller.text.runes.length;
  bool get _tooLong => _length > CommentComposer.maxChars;
  bool get _canSend => _controller.text.trim().isNotEmpty && !_tooLong;

  Future<void> _send() async {
    if (!_canSend) return;
    final ok = await widget.onSend(_controller.text);
    if (ok && mounted) setState(_controller.clear);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final notice = widget.notice;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SizedBox(
            height: 50,
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: c.surface,
                borderRadius: BorderRadius.circular(CoraRadius.pill),
              ),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 6, 0),
                child: Row(
                  spacing: 8,
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _controller,
                        onChanged: (_) => setState(() {}),
                        onSubmitted: (_) => _send(),
                        textInputAction: TextInputAction.send,
                        style: canvasText(
                          14,
                          FontWeight.w400,
                          c.text,
                          height: 1.2,
                        ),
                        decoration: InputDecoration(
                          isCollapsed: true,
                          border: InputBorder.none,
                          enabledBorder: InputBorder.none,
                          focusedBorder: InputBorder.none,
                          filled: false,
                          hintText: widget.hint,
                          hintStyle: canvasText(
                            14,
                            FontWeight.w400,
                            c.textSecondary,
                            height: 1.2,
                          ),
                        ),
                      ),
                    ),
                    Semantics(
                      container: true,
                      button: true,
                      enabled: _canSend,
                      label: DraftTexts.sendCommentLabel,
                      onTap: _canSend ? _send : null,
                      child: ExcludeSemantics(
                        child: GestureDetector(
                          behavior: HitTestBehavior.opaque,
                          onTap: _canSend ? _send : null,
                          child: Opacity(
                            opacity: _canSend ? 1 : 0.4,
                            child: SizedBox(
                              width: 40,
                              height: 40,
                              child: DecoratedBox(
                                decoration: BoxDecoration(
                                  color: c.accent,
                                  shape: BoxShape.circle,
                                ),
                                child: Center(
                                  child: CustomPaint(
                                    size: const Size(18, 18),
                                    painter: _ArrowPainter(c.onAccent),
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
          if (_tooLong)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 6, 16, 0),
              child: Semantics(
                liveRegion: true,
                child: Text(
                  DraftTexts.commentTooLong,
                  style: canvasText(12, FontWeight.w500, c.text),
                ),
              ),
            ),
          if (notice != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 6, 16, 0),
              child: Semantics(
                liveRegion: true,
                child: Text(
                  notice,
                  style: canvasText(13, FontWeight.w500, c.text, height: 1.45),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// 캔버스의 보내기 화살표(24 칸, `M5 12h14M13 6l6 6-6 6`, 선 2.4, 둥근 끝)를 18 크기로 그린다.
class _ArrowPainter extends CustomPainter {
  const _ArrowPainter(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 24);
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.4
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    canvas.drawPath(
      Path()
        ..moveTo(5, 12)
        ..lineTo(19, 12)
        ..moveTo(13, 6)
        ..lineTo(19, 12)
        ..lineTo(13, 18),
      paint,
    );
  }

  @override
  bool shouldRepaint(_ArrowPainter old) => old.color != color;
}
