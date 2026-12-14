import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../theme/cora_colors.dart';
import '../theme/cora_shapes.dart';
import '../theme/cora_text_styles.dart';
import '../theme/cora_toast_tokens.dart';

/// 잠깐 떴다 사라지는 안내(캔버스 밖). 동작이 실패했을 때의 문구도 화면 본문에 남기지 않고 이걸로 띄운다.
///
/// 앱 맨 위(루트 `Navigator`)의 오버레이에 직접 띄운다. `SnackBar`는 화면의 `Scaffold` 위에 그려져서 바텀시트나
/// 대화상자(모달 라우트)에 가려지지만, 루트 오버레이의 맨 위는 시트·대화상자보다도 위라 어디서 불러도 보인다.
/// 화면이 닫힌 뒤에도 남고, 연달아 불러도 앞의 것을 치우고 새로 띄워 두 번째 실패도 놓치지 않는다.
///
/// 아래 단추나 입력 줄을 가리지 않아야 하는 화면(시트의 확정 단추, 채팅 입력 줄)은 [bottomOffset]만큼 더 위로 띄운다.
/// 키보드·홈 막대 위 기본 거리(`CoraToastTokens.baseBottom`)에 더해지며, 안 주면 기본 위치 그대로다.
void showCoraToast(
  BuildContext context,
  String text, {
  double bottomOffset = 0,
}) {
  // await 뒤에 부르는 곳이 많다. 그 사이 화면이 닫혔으면 context에서 오버레이를 찾을 수 없으니 조용히 그만둔다.
  if (!context.mounted) return;
  final overlay = Overlay.maybeOf(context, rootOverlay: true);
  if (overlay == null) return;
  final c = context.colors;
  _CoraToastHandle.current?.dismiss();
  final handle = _CoraToastHandle();
  handle.entry = OverlayEntry(
    builder: (_) => _CoraToastView(
      handle: handle,
      text: text,
      bottomOffset: bottomOffset,
      background: c.text,
      foreground: c.background,
    ),
  );
  _CoraToastHandle.current = handle;
  overlay.insert(handle.entry);
}

/// 지금 떠 있는 토스트 하나. 새 토스트가 오면 앞의 것을 치운다.
class _CoraToastHandle {
  static _CoraToastHandle? current;

  late final OverlayEntry entry;

  /// 오버레이에서 이미 빠졌다(시간이 다 됐거나, 화면 전체가 사라졌다).
  bool gone = false;

  void dismiss() {
    if (current == this) current = null;
    if (gone) return;
    gone = true;
    entry
      ..remove()
      ..dispose();
  }
}

class _CoraToastView extends StatefulWidget {
  const _CoraToastView({
    required this.handle,
    required this.text,
    required this.bottomOffset,
    required this.background,
    required this.foreground,
  });

  final _CoraToastHandle handle;
  final String text;
  final double bottomOffset;
  final Color background;
  final Color foreground;

  @override
  State<_CoraToastView> createState() => _CoraToastViewState();
}

class _CoraToastViewState extends State<_CoraToastView>
    with SingleTickerProviderStateMixin {
  static const _duration = Duration(seconds: 3);
  static const _fadeDuration = Duration(milliseconds: 150);

  late final AnimationController _fade = AnimationController(
    vsync: this,
    duration: _fadeDuration,
  )..forward();

  // 이 위젯이 사라지면(시간이 다 됐거나 앱 화면 전체가 닫히면) 같이 취소된다.
  Timer? _timer;

  bool _leaving = false;

  @override
  void initState() {
    super.initState();
    _timer = Timer(_duration, _fadeOut);
  }

  // 원래 SnackBar처럼 사라질 때도 짧게 옅어지다가 빠진다. 옅어지는 시간은 프레임이 아니라 타이머로 세어서,
  // 테스트에서 한 번에 시간을 건너뛰어도 한꺼번에 끝난다. 새 토스트가 와서 치워질 때는 바로 빠진다.
  void _fadeOut() {
    setState(() => _leaving = true);
    _timer = Timer(_fadeDuration, widget.handle.dismiss);
  }

  @override
  void dispose() {
    _timer?.cancel();
    _fade.dispose();
    // 오버레이가 통째로 사라진 경우에는 remove를 다시 부르면 안 되므로 빠졌다고만 표시한다.
    widget.handle.gone = true;
    if (_CoraToastHandle.current == widget.handle) {
      _CoraToastHandle.current = null;
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final media = MediaQuery.of(context);
    // 키보드가 올라와 있으면 그 위에, 아니면 홈 표시줄 위에 24만큼 띄운다.
    final lift = math.max(media.viewInsets.bottom, media.viewPadding.bottom);
    return Positioned(
      left: 16,
      right: 16,
      bottom: CoraToastTokens.baseBottom + widget.bottomOffset + lift,
      child: FadeTransition(
        opacity: _fade,
        alwaysIncludeSemantics: true,
        child: AnimatedOpacity(
          opacity: _leaving ? 0 : 1,
          duration: _fadeDuration,
          alwaysIncludeSemantics: true,
          child: Material(
            color: widget.background,
            elevation: 6,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(CoraRadius.pill),
            ),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 48),
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 24,
                  vertical: 14,
                ),
                child: Semantics(
                  liveRegion: true,
                  child: Text(
                    widget.text,
                    textAlign: TextAlign.center,
                    style: CoraTextStyles.bodySmall.copyWith(
                      color: widget.foreground,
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
