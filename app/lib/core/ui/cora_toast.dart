import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../theme/cora_colors.dart';
import '../theme/cora_shapes.dart';
import '../theme/cora_text_styles.dart';

/// 잠깐 떴다 사라지는 안내(캔버스 밖). 동작이 실패했을 때의 문구도 화면 본문에 남기지 않고 이걸로 띄운다.
///
/// 앱 맨 위(루트 `Navigator`)의 오버레이에 직접 띄운다. `SnackBar`는 화면의 `Scaffold` 위에 그려져서 바텀시트나
/// 대화상자(모달 라우트)에 가려지지만, 루트 오버레이의 맨 위는 시트·대화상자보다도 위라 어디서 불러도 보인다.
/// 화면이 닫힌 뒤에도 남고, 연달아 불러도 앞의 것을 치우고 새로 띄워 두 번째 실패도 놓치지 않는다.
void showCoraToast(BuildContext context, String text) {
  final overlay = Overlay.maybeOf(context, rootOverlay: true);
  if (overlay == null) return;
  final c = context.colors;
  _CoraToastHandle.current?.dismiss();
  final handle = _CoraToastHandle();
  handle.entry = OverlayEntry(
    builder: (_) => _CoraToastView(
      handle: handle,
      text: text,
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
    required this.background,
    required this.foreground,
  });

  final _CoraToastHandle handle;
  final String text;
  final Color background;
  final Color foreground;

  @override
  State<_CoraToastView> createState() => _CoraToastViewState();
}

class _CoraToastViewState extends State<_CoraToastView>
    with SingleTickerProviderStateMixin {
  static const _duration = Duration(seconds: 3);

  late final AnimationController _fade = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 150),
  )..forward();

  // 이 위젯이 사라지면(시간이 다 됐거나 앱 화면 전체가 닫히면) 같이 취소된다.
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _timer = Timer(_duration, widget.handle.dismiss);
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
      bottom: 24 + lift,
      child: FadeTransition(
        opacity: _fade,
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
              padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 14),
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
    );
  }
}
