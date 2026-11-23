import 'dart:io';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/ui/cora_page_header.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../negotiation/presentation/widgets/canvas_text.dart';
import '../../domain/draft_media_picker.dart';
import '../../domain/draft_overview.dart';
import '../draft_arrival.dart';
import '../production_text.dart';
import '../viewmodels/draft_upload_view_model.dart';
import '../widgets/draft_confirm_sheet.dart';
import '../widgets/draft_pill_button.dart';

/// 초안 올리기(캔버스 밖): 편마다 영상·사진·본문을 고르고 `초안 v{n} 올리기`를 누르면 서버가 판본을 만들고 파일을
/// 이어 올린다. 올리는 중에는 진행률과 멈춤·이어 올리기를 보이고, 떠나려 하면 확인한다.
class DraftUploadPage extends ConsumerWidget {
  const DraftUploadPage({super.key, required this.collaborationId});

  final String collaborationId;

  void _leave(BuildContext context) {
    if (context.canPop()) {
      context.pop();
    } else {
      context.go(AppRoutes.collaborationDrafts(collaborationId));
    }
  }

  Future<void> _confirmLeave(BuildContext context, WidgetRef ref) async {
    final provider = draftUploadViewModelProvider(collaborationId);
    final state = ref.read(provider).value;
    if (state == null || !state.inProgress) {
      _leave(context);
      return;
    }
    final ok = await showDraftConfirmSheet(
      context,
      message: DraftTexts.leaveConfirm,
      yes: DraftTexts.leaveYes,
      no: DraftTexts.leaveNo,
    );
    if (ok != true || !context.mounted) return;
    await ref.read(provider.notifier).abandon();
    if (context.mounted) _leave(context);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final provider = draftUploadViewModelProvider(collaborationId);
    final async = ref.watch(provider);
    final state = async.value;
    ref.listen(provider.select((a) => a.value?.completedDraftId), (_, id) {
      final version = ref.read(provider).value?.version;
      if (id == null || version == null) return;
      context.go(
        AppRoutes.collaborationDrafts(collaborationId),
        extra: DraftArrival(version),
      );
    });
    return PopScope(
      canPop: state == null || !state.inProgress,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _confirmLeave(context, ref);
      },
      child: Scaffold(
        body: SafeArea(
          bottom: false,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              CoraPageHeader(
                title: DraftTexts.uploadHeading,
                onBack: () => _confirmLeave(context, ref),
              ),
              Expanded(
                child: state != null
                    ? _Content(collaborationId: collaborationId, state: state)
                    : async.hasError
                    ? CoraStateView.loadFailed(
                        title: DraftTexts.draftLoadFailed,
                        onRetry: () => ref.invalidate(provider),
                      )
                    : const CoraStateView.loading(),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Content extends ConsumerWidget {
  const _Content({required this.collaborationId, required this.state});

  final String collaborationId;
  final DraftUploadState state;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    final vm = ref.read(draftUploadViewModelProvider(collaborationId).notifier);
    final format = state.overview.format;
    final locked = state.phase != UploadPhase.picking;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(
          child: GestureDetector(
            behavior: HitTestBehavior.translucent,
            onTap: () => FocusManager.instance.primaryFocus?.unfocus(),
            child: SingleChildScrollView(
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: 12,
                children: [
                  if (format == DraftFormat.video)
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 4),
                      child: Text(
                        DraftTexts.videoGuide,
                        style: canvasText(
                          14,
                          FontWeight.w400,
                          c.textSecondary,
                          height: 1.45,
                        ),
                      ),
                    ),
                  // 올리다 만 판본을 이어 올리는 중이면 고른 것을 다시 보이지 않는다(기기에 남은 파일로 올린다).
                  if (state.showsPicks)
                    for (final piece in state.pieces)
                      _PieceCard(
                        piece: piece,
                        format: format,
                        showTitle: state.pieces.length > 1,
                        locked: locked,
                        onPickVideo: () => vm.pickVideo(piece.pieceIndex),
                        onPickPhotos: () => vm.pickPhotos(piece.pieceIndex),
                        onBody: (t) => vm.setBody(piece.pieceIndex, t),
                      ),
                ],
              ),
            ),
          ),
        ),
        _BottomBar(state: state, onStart: vm.start, onResume: vm.resume),
      ],
    );
  }
}

class _PieceCard extends StatelessWidget {
  const _PieceCard({
    required this.piece,
    required this.format,
    required this.showTitle,
    required this.locked,
    required this.onPickVideo,
    required this.onPickPhotos,
    required this.onBody,
  });

  final PieceDraft piece;
  final DraftFormat format;
  final bool showTitle;
  final bool locked;
  final VoidCallback onPickVideo;
  final VoidCallback onPickPhotos;
  final ValueChanged<String> onBody;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final error = piece.error;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(CoraRadius.panel),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 10,
          children: [
            if (showTitle)
              Semantics(
                header: true,
                child: Text(
                  pieceTabLabel(piece.pieceIndex),
                  style: canvasText(15, FontWeight.w500, c.text),
                ),
              ),
            if (format == DraftFormat.blog) ...[
              _BodyField(
                value: piece.body,
                enabled: !locked,
                onChanged: onBody,
              ),
            ],
            if (format == DraftFormat.video) ...[
              if (piece.video != null)
                Text(
                  '${_name(piece.video!.path)} · ${timecode((piece.video!.duration?.inSeconds ?? 0))}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: canvasText(13, FontWeight.w400, c.textSecondary),
                ),
              DraftPillButton(
                label: DraftTexts.pickVideo,
                onTap: locked ? null : onPickVideo,
                background: c.subtleAction,
                foreground: c.onSubtleAction,
                height: 46,
              ),
            ] else ...[
              if (piece.photos.isNotEmpty) _Thumbs(photos: piece.photos),
              DraftPillButton(
                label: format == DraftFormat.blog
                    ? DraftTexts.pickBlogPhotos
                    : DraftTexts.pickPhotos,
                onTap: locked ? null : onPickPhotos,
                background: c.subtleAction,
                foreground: c.onSubtleAction,
                height: 46,
              ),
            ],
            if (error != null)
              Semantics(
                liveRegion: true,
                child: Text(
                  error,
                  style: canvasText(13, FontWeight.w500, c.text, height: 1.45),
                ),
              ),
          ],
        ),
      ),
    );
  }

  static String _name(String path) => path.split(Platform.pathSeparator).last;
}

class _Thumbs extends StatelessWidget {
  const _Thumbs({required this.photos});

  final List<PickedDraftPhoto> photos;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return SizedBox(
      height: 56,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        itemCount: photos.length,
        separatorBuilder: (_, _) => const SizedBox(width: 6),
        itemBuilder: (_, i) => ClipRRect(
          borderRadius: BorderRadius.circular(12),
          child: ColoredBox(
            color: c.line,
            child: SizedBox(
              width: 56,
              height: 56,
              child: Image.file(
                File(photos[i].path),
                fit: BoxFit.cover,
                errorBuilder: (_, _, _) => const SizedBox.shrink(),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// 블로그 본문 입력. 5,000자(보이는 글자)까지, 남은 글자 수를 보인다.
class _BodyField extends StatefulWidget {
  const _BodyField({
    required this.value,
    required this.enabled,
    required this.onChanged,
  });

  final String value;
  final bool enabled;
  final ValueChanged<String> onChanged;

  @override
  State<_BodyField> createState() => _BodyFieldState();
}

class _BodyFieldState extends State<_BodyField> {
  late final TextEditingController _controller = TextEditingController(
    text: widget.value,
  );

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final left = maxBlogBodyChars - widget.value.runes.length;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                DraftTexts.blogBody,
                style: canvasText(15, FontWeight.w500, c.text),
              ),
            ),
            Text(
              DraftTexts.bodyRemaining(left),
              style: canvasText(12, FontWeight.w400, c.textSecondary),
            ),
          ],
        ),
        DecoratedBox(
          decoration: BoxDecoration(
            color: c.background,
            borderRadius: BorderRadius.circular(CoraRadius.sm),
          ),
          child: TextField(
            controller: _controller,
            enabled: widget.enabled,
            minLines: 5,
            maxLines: 10,
            keyboardType: TextInputType.multiline,
            inputFormatters: [_RuneLimit(maxBlogBodyChars)],
            onChanged: widget.onChanged,
            style: canvasText(14, FontWeight.w400, c.text, height: 1.45),
            decoration: const InputDecoration(
              border: InputBorder.none,
              enabledBorder: InputBorder.none,
              focusedBorder: InputBorder.none,
              disabledBorder: InputBorder.none,
              filled: false,
              contentPadding: EdgeInsets.all(14),
            ),
          ),
        ),
      ],
    );
  }
}

/// 보이는 글자(코드 포인트)로 길이를 막는다. 서버가 같은 기준으로 센다.
class _RuneLimit extends TextInputFormatter {
  const _RuneLimit(this.max);

  final int max;

  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    if (newValue.text.runes.length <= max) return newValue;
    return oldValue;
  }
}

/// 아래 줄: 올리기 전에는 `초안 v{n} 올리기`, 올리는 중에는 진행 막대와 `올리는 중 {p}%`, 멈췄거나 실패하면 안내와
/// `이어 올리기`.
class _BottomBar extends StatelessWidget {
  const _BottomBar({
    required this.state,
    required this.onStart,
    required this.onResume,
  });

  final DraftUploadState state;
  final Future<void> Function() onStart;
  final Future<void> Function() onResume;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final bottom = math.max(24.0, MediaQuery.viewPaddingOf(context).bottom);
    final phase = state.phase;
    final Widget content;
    if (phase == UploadPhase.picking) {
      final ready = state.canStart;
      content = Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 10,
        children: [
          if (state.notice != null) _Notice(text: state.notice!),
          DraftPillButton(
            label: DraftTexts.uploadButton(state.nextVersion),
            onTap: ready ? () => onStart() : null,
            background: ready ? c.accent : c.line,
            foreground: ready ? c.onAccent : c.textSecondary,
            weight: ready ? FontWeight.w700 : FontWeight.w500,
          ),
        ],
      );
    } else {
      final stopped =
          phase == UploadPhase.paused || phase == UploadPhase.failed;
      content = Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 10,
        children: [
          _ProgressBar(percent: state.percent),
          Semantics(
            liveRegion: true,
            child: Text(
              switch (phase) {
                UploadPhase.paused => DraftTexts.pausedNotice,
                UploadPhase.failed => state.notice ?? DraftTexts.uploadFailed,
                _ => DraftTexts.uploadingLabel(state.percent),
              },
              textAlign: TextAlign.center,
              style: canvasText(13, FontWeight.w500, c.text, height: 1.45),
            ),
          ),
          if (stopped)
            DraftPillButton(
              label: DraftTexts.resume,
              onTap: () => onResume(),
              background: c.accent,
              foreground: c.onAccent,
              weight: FontWeight.w700,
            ),
        ],
      );
    }
    return ColoredBox(
      color: c.background,
      child: Padding(
        padding: EdgeInsets.fromLTRB(16, 12, 16, bottom),
        child: content,
      ),
    );
  }
}

class _Notice extends StatelessWidget {
  const _Notice({required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      liveRegion: true,
      child: Text(
        text,
        textAlign: TextAlign.center,
        style: canvasText(13, FontWeight.w500, c.text, height: 1.45),
      ),
    );
  }
}

class _ProgressBar extends StatelessWidget {
  const _ProgressBar({required this.percent});

  final int percent;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      label: DraftTexts.uploadingLabel(percent),
      value: '$percent%',
      child: ExcludeSemantics(
        child: ClipRRect(
          borderRadius: BorderRadius.circular(3),
          child: SizedBox(
            height: 6,
            child: Stack(
              children: [
                Positioned.fill(child: ColoredBox(color: c.progressTrack)),
                FractionallySizedBox(
                  widthFactor: percent / 100,
                  heightFactor: 1,
                  alignment: Alignment.centerLeft,
                  child: ColoredBox(color: c.progressFill),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
