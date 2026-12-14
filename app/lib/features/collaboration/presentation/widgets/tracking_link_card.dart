import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_pill_button.dart';

/// 추적 링크 카드(블로그 클릭 수당이 있는 협업의 크리에이터 화면, 설계 2026-12-14 6장). 시안이 없어 보관 상자와
/// 같은 `surface` 카드에 기존 토큰만 쓴다. 크리에이터가 이 링크를 블로그 글 본문에 넣으면 독자가 누른 횟수만큼
/// 수당이 쌓인다. 복사는 블로그 본인 확인의 코드 복사와 같은 방식이다: 누르면 `복사했어요`가 잠깐 보인다.
class TrackingLinkCard extends StatefulWidget {
  const TrackingLinkCard({super.key, required this.url});

  /// 서버가 만든 추적 링크 주소.
  final String url;

  static const title = '추적 링크';
  static const copy = '복사';
  static const copied = '복사했어요';
  static const note =
      '블로그 글 본문에 이 링크를 넣어 주세요. 독자가 누르면 가게 지도로 가고, 누른 횟수만큼 수당이 쌓여요.';

  /// `복사했어요`가 보이는 시간.
  static const copiedFor = Duration(seconds: 2);

  @override
  State<TrackingLinkCard> createState() => _TrackingLinkCardState();
}

class _TrackingLinkCardState extends State<TrackingLinkCard> {
  bool _copied = false;
  Timer? _timer;

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _copy() async {
    await Clipboard.setData(ClipboardData(text: widget.url));
    if (!mounted) return;
    setState(() => _copied = true);
    _timer?.cancel();
    _timer = Timer(TrackingLinkCard.copiedFor, () {
      if (mounted) setState(() => _copied = false);
    });
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(CoraRadius.xl),
      ),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(18, 16, 14, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 10,
          children: [
            Semantics(
              header: true,
              child: Text(
                TrackingLinkCard.title,
                style: CoraTextStyles.label.copyWith(
                  fontWeight: FontWeight.w400,
                  color: c.textSecondary,
                ),
              ),
            ),
            Row(
              spacing: 12,
              children: [
                Expanded(
                  child: Text(
                    widget.url,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: CoraTextStyles.fieldValue.copyWith(color: c.text),
                  ),
                ),
                // 카드(surface) 안의 작은 알약은 카드와 갈리는 `line` 바탕이다(블로그 본인 확인과 같다).
                Semantics(
                  liveRegion: _copied,
                  child: CoraPillButton(
                    label: _copied
                        ? TrackingLinkCard.copied
                        : TrackingLinkCard.copy,
                    onPressed: _copy,
                    background: c.line,
                    foreground: c.text,
                    textStyle: CoraTextStyles.buttonMedium,
                    height: 44,
                    horizontalPadding: 16,
                  ),
                ),
              ],
            ),
            Text(
              TrackingLinkCard.note,
              style: CoraTextStyles.bodySmall.copyWith(color: c.textSecondary),
            ),
          ],
        ),
      ),
    );
  }
}
