// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 화면·저장소는 태그 before-advertiser-merge에 있다.

import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_production_tokens.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/ui/canvas_text.dart';
import '../production_text.dart';

/// 화면 안에서 고치는 장면 하나. [id]는 이름이나 자리가 바뀌어도 따라다녀서, 순서를 바꿔도 입력 칸이 그 장면을
/// 따라간다. (가이드 viewmodel을 지우면서 이 위젯이 쓰던 타입만 여기로 옮겼다.)
class SceneDraft {
  const SceneDraft({required this.id, required this.name});

  final int id;
  final String name;

  SceneDraft withName(String name) => SceneDraft(id: id, name: name);
}

/// 장면 이름의 최대 글자 수(서버 검증과 같다: 앞뒤 공백을 뗀 뒤 1~20자, 줄바꿈 없음).
const sceneNameMaxLength = 20;

/// 13의 `장면 흐름 제안`: 세 칸 격자(Guide `repeat(3, 1fr)`, 간격 8, 좌우 16)에 높이 150의 장면 카드가 놓인다.
/// 카드는 왼쪽 위 번호와 아래 이름이다. [editable]이면 이름이 입력 칸이고, 카드를 길게 눌러 끌어 순서를 바꾸고,
/// 오른쪽 위 `×`로 빼고(한 개 아래로는 안 간다), 아래 `장면 더하기`로 더한다(다섯 개에서 숨긴다). 더 고칠 수
/// 없으면 읽기 전용 카드만 남는다.
class SceneEditor extends StatefulWidget {
  const SceneEditor({
    super.key,
    required this.scenes,
    required this.editable,
    this.canAdd = false,
    this.canRemove = false,
    this.onRename,
    this.onMove,
    this.onRemove,
    this.onAdd,
  });

  final List<SceneDraft> scenes;
  final bool editable;
  final bool canAdd;
  final bool canRemove;
  final void Function(int index, String name)? onRename;
  final void Function(int from, int to)? onMove;
  final void Function(int index)? onRemove;
  final VoidCallback? onAdd;

  /// 시험이 `index`번째 자리를 찾는 열쇠(자리 기준이라 장면이 바뀌어도 같다).
  static Key slotKey(int index) => ValueKey('guide.sceneSlot.$index');

  /// 끌어서 옮길 때 누르는 곳(카드의 이름 입력 칸 위쪽).
  static Key dragKey(int index) => ValueKey('guide.sceneDrag.$index');

  @override
  State<SceneEditor> createState() => _SceneEditorState();
}

class _SceneEditorState extends State<SceneEditor> {
  static const double _cardHeight = 150;
  static const int _columns = 3;

  /// 장면 id별 입력 칸. 순서를 바꿔도 칸이 그 장면을 따라간다.
  final _controllers = <int, TextEditingController>{};
  int? _dragging;

  @override
  void initState() {
    super.initState();
    _syncControllers();
  }

  @override
  void didUpdateWidget(SceneEditor old) {
    super.didUpdateWidget(old);
    _syncControllers();
  }

  @override
  void dispose() {
    for (final c in _controllers.values) {
      c.dispose();
    }
    super.dispose();
  }

  /// 입력 칸을 장면과 맞춘다: 새 장면은 칸을 만들고, 없어진 장면의 칸은 버리고, 이름이 밖에서 바뀌었으면(저장 뒤
  /// 공백을 뗀 이름) 칸 글자를 맞춘다.
  void _syncControllers() {
    final live = {for (final s in widget.scenes) s.id};
    for (final id in _controllers.keys.toList()) {
      if (!live.contains(id)) _controllers.remove(id)!.dispose();
    }
    for (final s in widget.scenes) {
      final existing = _controllers[s.id];
      if (existing == null) {
        _controllers[s.id] = TextEditingController(text: s.name);
      } else if (existing.text != s.name) {
        existing.value = TextEditingValue(
          text: s.name,
          selection: TextSelection.collapsed(offset: s.name.length),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final scenes = widget.scenes;
    final rowCount = (scenes.length / _columns).ceil();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 0),
          child: Column(
            spacing: 8,
            children: [
              for (var r = 0; r < rowCount; r++)
                Row(
                  spacing: 8,
                  children: [
                    for (var col = 0; col < _columns; col++)
                      Expanded(
                        child: r * _columns + col < scenes.length
                            ? _slot(r * _columns + col)
                            : const SizedBox.shrink(),
                      ),
                  ],
                ),
            ],
          ),
        ),
        if (widget.editable && widget.canAdd)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: _AddButton(onTap: widget.onAdd),
          ),
      ],
    );
  }

  Widget _slot(int index) {
    final scene = widget.scenes[index];
    final card = _SceneCard(
      index: index,
      tone: _toneOf(scene),
      name: scene.name,
      controller: widget.editable ? _controllers[scene.id] : null,
      height: _cardHeight,
      dimmed: _dragging == index,
      onRename: (v) => widget.onRename?.call(index, v),
    );
    if (!widget.editable) {
      return KeyedSubtree(key: SceneEditor.slotKey(index), child: card);
    }
    return DragTarget<int>(
      key: SceneEditor.slotKey(index),
      onWillAcceptWithDetails: (d) => d.data != index,
      onAcceptWithDetails: (d) => widget.onMove?.call(d.data, index),
      builder: (context, candidates, _) => Semantics(
        // 끌 수 없는 보조 기술 사용자를 위한 옮기기 동작.
        customSemanticsActions: {
          if (index > 0)
            CustomSemanticsAction(label: GuideTexts.moveEarlier): () =>
                widget.onMove?.call(index, index - 1),
          if (index < widget.scenes.length - 1)
            CustomSemanticsAction(label: GuideTexts.moveLater): () =>
                widget.onMove?.call(index, index + 1),
        },
        child: DecoratedBox(
          position: DecorationPosition.foreground,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(CoraRadius.sm),
            border: candidates.isEmpty
                ? null
                : Border.all(color: context.colors.text, width: 2),
          ),
          child: Stack(
            children: [
              card,
              // 이름 입력 칸 위쪽을 길게 누르면 카드를 끌 수 있다(입력 칸의 길게 누르기와 겹치지 않게 칸은 비운다).
              Positioned(
                left: 0,
                right: 0,
                top: 0,
                bottom: 44,
                child: LongPressDraggable<int>(
                  key: SceneEditor.dragKey(index),
                  data: index,
                  maxSimultaneousDrags: 1,
                  hapticFeedbackOnStart: true,
                  onDragStarted: () => setState(() => _dragging = index),
                  onDragEnd: (_) => setState(() => _dragging = null),
                  feedback: _DragFeedback(
                    width: _feedbackWidth(context),
                    child: _SceneCard(
                      index: index,
                      tone: _toneOf(scene),
                      name: scene.name,
                      controller: null,
                      height: _cardHeight,
                    ),
                  ),
                  child: const SizedBox.expand(
                    child: ColoredBox(color: Colors.transparent),
                  ),
                ),
              ),
              // 빼기 버튼은 끌기 영역 위에 얹혀 먼저 눌린다.
              if (widget.canRemove)
                Positioned(
                  top: 0,
                  right: 0,
                  child: _RemoveButton(
                    onTap: () => widget.onRemove?.call(index),
                    // 밝은 바탕 카드는 라이트 글자색을, 나머지는 `surface` 위의 보조색을 쓴다.
                    color: _toneOf(scene) == _SceneTone.plain
                        ? context.colors.textSecondary
                        : CoraProductionTokens.onSceneNumber,
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  double _feedbackWidth(BuildContext context) {
    // 좌우 16, 칸 사이 8 둘을 뺀 한 칸 너비.
    final width = MediaQuery.sizeOf(context).width;
    return (width - 32 - 8 * (_columns - 1)) / _columns;
  }
}

/// 카드 바탕의 모양. 캔버스의 `세안`(따뜻한 바탕과 동그라미)·`옷 고르기`(차가운 바탕과 사람 모양) 카드와 같은
/// 모양이 처음 두 장면에 붙고, 나머지는 `surface` 바탕이다(캔버스의 세 번째 카드가 얹은 사진은 실제 장면에 없다).
/// 장면 번호표(`SceneDraft.id`)로 정하므로 순서를 바꿔도 모양이 장면을 따라간다.
enum _SceneTone { warm, cool, plain }

_SceneTone _toneOf(SceneDraft scene) => switch (scene.id) {
  0 => _SceneTone.warm,
  1 => _SceneTone.cool,
  _ => _SceneTone.plain,
};

class _SceneCard extends StatelessWidget {
  const _SceneCard({
    required this.index,
    required this.tone,
    required this.name,
    required this.controller,
    required this.height,
    this.dimmed = false,
    this.onRename,
  });

  final int index;
  final _SceneTone tone;
  final String name;

  /// 있으면 이름이 입력 칸이다. 없으면 읽기 전용 글자다.
  final TextEditingController? controller;
  final double height;
  final bool dimmed;
  final ValueChanged<String>? onRename;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final warm = tone == _SceneTone.warm;
    final cool = tone == _SceneTone.cool;
    final onLight = warm || cool;
    final background = warm
        ? CoraProductionTokens.sceneWarm
        : (cool ? CoraProductionTokens.sceneCool : c.surface);
    final nameColor = onLight ? CoraProductionTokens.onSceneName : c.text;
    final numberColor = onLight
        ? CoraProductionTokens.onSceneNumber
        : c.textSecondary;
    final nameStyle = canvasText(14, FontWeight.w500, nameColor);
    return Opacity(
      opacity: dimmed ? 0.4 : 1,
      child: SizedBox(
        height: height,
        child: DecoratedBox(
          decoration: BoxDecoration(
            color: background,
            borderRadius: BorderRadius.circular(CoraRadius.sm),
          ),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(CoraRadius.sm),
            child: Stack(
              children: [
                if (warm)
                  const Positioned(
                    top: 34,
                    left: 0,
                    right: 0,
                    child: Center(
                      child: SizedBox(
                        width: 44,
                        height: 44,
                        child: DecoratedBox(
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            color: CoraProductionTokens.sceneWarmShape,
                          ),
                        ),
                      ),
                    ),
                  ),
                if (cool)
                  const Positioned(
                    top: 30,
                    left: 0,
                    right: 0,
                    child: Center(
                      child: SizedBox(
                        width: 40,
                        height: 52,
                        child: DecoratedBox(
                          decoration: BoxDecoration(
                            color: CoraProductionTokens.sceneCoolShape,
                            borderRadius: BorderRadius.only(
                              topLeft: Radius.circular(16),
                              topRight: Radius.circular(16),
                              bottomLeft: Radius.circular(6),
                              bottomRight: Radius.circular(6),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                Positioned(
                  left: 10,
                  top: 10,
                  child: ExcludeSemantics(
                    child: Text(
                      '${index + 1}',
                      style: canvasText(12, FontWeight.w500, numberColor),
                    ),
                  ),
                ),
                Positioned(
                  left: 10,
                  right: 10,
                  bottom: 10,
                  child: controller == null
                      ? Text(
                          name,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: nameStyle,
                        )
                      : Semantics(
                          // 번호 글자는 의미에서 빠져 있어 입력 칸이 "장면 1 이름"으로 읽힌다.
                          label: GuideTexts.sceneNameLabel(index + 1),
                          child: TextField(
                            controller: controller,
                            onChanged: onRename,
                            maxLines: 1,
                            style: nameStyle,
                            cursorColor: nameColor,
                            textInputAction: TextInputAction.done,
                            inputFormatters: [
                              LengthLimitingTextInputFormatter(
                                sceneNameMaxLength,
                              ),
                              FilteringTextInputFormatter.deny(
                                RegExp(r'[\r\n]'),
                              ),
                            ],
                            // 앱 테마의 입력 칸 바탕·테두리가 얹히지 않게 모두 끈다(캔버스는 글자만 있다).
                            decoration: const InputDecoration(
                              isCollapsed: true,
                              filled: false,
                              contentPadding: EdgeInsets.zero,
                              border: InputBorder.none,
                              enabledBorder: InputBorder.none,
                              focusedBorder: InputBorder.none,
                              disabledBorder: InputBorder.none,
                              errorBorder: InputBorder.none,
                              focusedErrorBorder: InputBorder.none,
                            ),
                          ),
                        ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// 끌고 있는 카드. 손가락 아래에서 살짝 뜬 모양이다.
class _DragFeedback extends StatelessWidget {
  const _DragFeedback({required this.width, required this.child});

  final double width;
  final Widget child;

  @override
  Widget build(BuildContext context) => Material(
    color: Colors.transparent,
    child: Opacity(
      opacity: 0.9,
      child: SizedBox(width: width, child: child),
    ),
  );
}

/// 카드 오른쪽 위 `×`(캔버스 밖): 눌림 범위 44, 모양은 14.
class _RemoveButton extends StatelessWidget {
  const _RemoveButton({required this.onTap, required this.color});

  final VoidCallback onTap;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      button: true,
      label: GuideTexts.removeScene,
      onTap: onTap,
      child: ExcludeSemantics(
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          // 보이는 `×`는 10이지만 눌림 범위는 44다(카드 모서리 안쪽으로 겹쳐도 됨).
          child: SizedBox(
            width: 44,
            height: 44,
            // 눌림 범위만 키웠으므로 `×`는 예전 36 칸의 가운데(모서리에서 18) 그대로 둔다.
            child: Padding(
              padding: const EdgeInsets.only(left: 8, bottom: 8),
              child: Center(
                child: CustomPaint(
                  size: const Size.square(10),
                  painter: _CrossPainter(color),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _CrossPainter extends CustomPainter {
  const _CrossPainter(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.8
      ..strokeCap = StrokeCap.round;
    canvas.drawLine(Offset.zero, Offset(size.width, size.height), paint);
    canvas.drawLine(Offset(size.width, 0), Offset(0, size.height), paint);
  }

  @override
  bool shouldRepaint(_CrossPainter old) => old.color != color;
}

/// `장면 더하기`(캔버스 밖): `surface` 알약, 글자 14 / 500.
class _AddButton extends StatelessWidget {
  const _AddButton({required this.onTap});

  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Align(
      alignment: Alignment.centerLeft,
      child: Semantics(
        container: true,
        button: true,
        label: GuideTexts.addScene,
        onTap: onTap,
        child: ExcludeSemantics(
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: onTap,
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 44),
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: c.surface,
                  borderRadius: BorderRadius.circular(CoraRadius.pill),
                ),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 16,
                    vertical: 10,
                  ),
                  child: Text(
                    GuideTexts.addScene,
                    style: canvasText(14, FontWeight.w500, c.text),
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
