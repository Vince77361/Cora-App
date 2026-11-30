import 'package:flutter/material.dart';

import '../theme/cora_colors.dart';

/// 주소로 불러오는 사진. 부모가 정한 크기를 채운다. 불러오는 동안, 주소가 없을 때, 불러오기에
/// 실패했을 때는 `surface` 바탕만 보인다(깨진 그림 표시를 띄우지 않는다).
///
/// 모양(원, 둥근 모서리)은 부모가 자른다.
class CoraNetworkPhoto extends StatelessWidget {
  const CoraNetworkPhoto({
    super.key,
    required this.url,
    this.fit = BoxFit.cover,
    this.alignment = Alignment.center,
    this.background,
  });

  final String? url;
  final BoxFit fit;

  /// 캔버스 `object-position`(예: 50% 25%는 `Alignment(0, -0.5)`).
  final Alignment alignment;

  /// 불러오기 전·실패했을 때의 바탕. 기본은 `surface`(NStorePage 대표 사진은 따뜻한 베이지).
  final Color? background;

  /// [url]의 사진을 이미지 캐시에 미리 받아 둔다(덱의 다음 카드). [build]의 `Image.network`와 같은
  /// 제공자(`NetworkImage(url)`)를 써야 같은 캐시 항목을 찾는다. 주소가 없으면 건너뛰고, 실패는 조용히
  /// 넘긴다(사진이 늦게 뜰 뿐이고, 실제로 그릴 때 다시 받는다).
  static void precache(BuildContext context, String? url) {
    if (url == null || url.isEmpty) return;
    precacheImage(NetworkImage(url), context, onError: (_, _) {});
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final address = url;
    return ColoredBox(
      color: background ?? c.surface,
      child: address == null || address.isEmpty
          ? const SizedBox.expand()
          : SizedBox.expand(
              child: Image.network(
                address,
                fit: fit,
                alignment: alignment,
                gaplessPlayback: true,
                excludeFromSemantics: true,
                errorBuilder: (context, error, stack) =>
                    const SizedBox.expand(),
              ),
            ),
    );
  }
}
