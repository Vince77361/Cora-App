import 'package:flutter/material.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';

/// 네이버에서 가져온 칸 옆에 붙는 작은 알약(N5 `tag()`): 바탕 `pill-sel`, 모서리 알약, 안쪽 위아래 1
/// 좌우 7, 글자 10/500 보조색. 라이트·다크 모두 N5 인라인 스타일 그대로다.
///
/// 글자 뒤에 바로 붙일 때는 [span]으로 쓴다(왼쪽 6 띄우고 글자보다 1 올린다).
class NaverFilledTag extends StatelessWidget {
  const NaverFilledTag({super.key});

  static const label = '네이버';

  /// 앞 글자 바로 뒤에 붙는 모양(N5 `margin-left:6px; vertical-align:1px`).
  static InlineSpan span() => const WidgetSpan(
    alignment: PlaceholderAlignment.baseline,
    baseline: TextBaseline.alphabetic,
    child: Padding(
      padding: EdgeInsets.only(left: 6),
      child: _Raised(child: NaverFilledTag()),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return DecoratedBox(
      // 바탕은 N5의 `--pill-sel`(라이트 #E3E5E9, 다크 #33363D)이다. 알림 탭의 고른 탭 바탕과 같은 값이다.
      decoration: BoxDecoration(
        color: c.notifyTabSelected,
        borderRadius: BorderRadius.circular(CoraRadius.pill),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 1),
        child: Text(
          label,
          style: CoraTextStyles.tag.copyWith(color: c.textSecondary),
        ),
      ),
    );
  }
}

/// 글자 기준선보다 1 위로 올린다(`vertical-align:1px`). 줄 높이는 그대로다.
class _Raised extends StatelessWidget {
  const _Raised({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) =>
      Transform.translate(offset: const Offset(0, -1), child: child);
}
