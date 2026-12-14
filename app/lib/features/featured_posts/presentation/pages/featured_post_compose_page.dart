import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/media/media_picker.dart';
import '../../../../core/navigation/app_routes.dart';
import '../../../../core/text/utf16_length_limiting_formatter.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_toast.dart';
import '../../domain/featured_post.dart';
import '../featured_posts_text.dart';
import '../viewmodels/featured_post_compose_view_model.dart';
import '../widgets/featured_post_close_header.dart';

/// 사진첩에서 올리기(기존 캔버스 B6 `NUpload`에서 분야 꼬리표 줄과 "좋아요를 많이 받은…" 안내를 뺀 것, 캔버스 밖).
/// 고른 사진·영상 미리보기와 한 줄 설명(1~40자, 필수)을 받아 `대표 게시물에 추가`를 누르면 서버에 올리고(사진은 `featuredPost`
/// 사진, 영상은 첫 화면 그림 → 영상 순서) 저장 전 초안으로 돌려주며 닫힌다. 저장은 대표 게시물 화면의 `저장하기`다.
/// 영상은 이 화면이 열리자마자 올리기 좋게 줄이기 시작해(`영상을 준비하고 있어요`) 한 줄 설명을 쓰는 동안 끝나게 한다.
/// 올리는 중에 나가면 묻지 않고 멈춘다.
class FeaturedPostComposePage extends ConsumerStatefulWidget {
  const FeaturedPostComposePage({super.key, required this.media});

  /// 사진첩에서 고른 사진 또는 영상(사진은 올리기 전에 긴 변 2048·품질 85로 줄인 것).
  final PickedMedia media;

  @visibleForTesting
  static const captionFieldKey = ValueKey<String>('featuredPost.caption');

  @override
  ConsumerState<FeaturedPostComposePage> createState() =>
      _FeaturedPostComposePageState();
}

class _FeaturedPostComposePageState
    extends ConsumerState<FeaturedPostComposePage> {
  final _caption = TextEditingController();

  @override
  void dispose() {
    _caption.dispose();
    super.dispose();
  }

  FeaturedPostComposeViewModel get _vm =>
      ref.read(featuredPostComposeViewModelProvider(widget.media).notifier);

  bool _canSubmit(FeaturedPostComposeState? state) =>
      _caption.text.trim().isNotEmpty &&
      state != null &&
      state.ready &&
      !state.uploading;

  void _close() {
    if (context.canPop()) {
      context.pop();
    } else {
      context.go(AppRoutes.creatorFeaturedPosts);
    }
  }

  Future<void> _submit() async {
    final state = ref
        .read(featuredPostComposeViewModelProvider(widget.media))
        .value;
    if (!_canSubmit(state)) return;
    FocusManager.instance.primaryFocus?.unfocus();
    final post = await _vm.submit(_caption.text);
    if (!mounted || post == null) return;
    context.pop(post);
  }

  @override
  Widget build(BuildContext context) {
    // 올리기 실패 문구는 토스트로 띄운다. 뷰모델이 올리기를 시작할 때 error를 비우므로 같은 문구가 또 나도 매번 뜬다.
    ref.listen(featuredPostComposeViewModelProvider(widget.media), (
      prev,
      next,
    ) {
      final error = next.value?.error;
      if (error != null && error != prev?.value?.error) {
        showCoraToast(context, error);
      }
    });
    final c = context.colors;
    final async = ref.watch(featuredPostComposeViewModelProvider(widget.media));
    final state = async.value;
    final busy = state?.uploading ?? false;
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);
    // 영상 준비 실패(너무 길다·너무 크다)는 동작 결과가 아니라 이 화면이 계속 못 쓰는 이유라서 단추 위에 남긴다.
    // 올리기 실패는 상태 안의 안내로 남고 위에서 토스트로 띄운다.
    final error = async.hasError
        ? FeaturedPostComposeViewModel.prepareMessage(async.error!)
        : null;
    final status = switch (state) {
      null when async.isLoading && widget.media.kind == MediaKind.video =>
        FeaturedPostsText.preparingVideo,
      FeaturedPostComposeState(uploading: true, isVideo: true) =>
        FeaturedPostsText.uploadingProgress(state.percent),
      _ => null,
    };
    // 사진은 고른 파일, 영상은 첫 화면 그림이다. 영상을 준비하는 동안은 그림도 표지도 없다.
    final previewBytes = state?.photoBytes ?? state?.video?.posterJpeg;
    final String? badge = switch (state) {
      null => null,
      FeaturedPostComposeState(isVideo: true, :final video) =>
        video == null ? null : FeaturedPostsText.reelBadge(video.durationSec),
      _ => FeaturedPostsText.photoBadge,
    };
    final valueStyle = CoraTextStyles.listLabel.copyWith(color: c.text);
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            FeaturedPostCloseHeader(
              title: FeaturedPostsText.composeTitle,
              onClose: _close,
            ),
            Expanded(
              child: SingleChildScrollView(
                keyboardDismissBehavior:
                    ScrollViewKeyboardDismissBehavior.onDrag,
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Semantics(
                      image: true,
                      label: widget.media.kind == MediaKind.video
                          ? FeaturedPostsText.composeVideoLabel
                          : FeaturedPostsText.composePhotoLabel,
                      child: SizedBox(
                        height: 300,
                        child: ClipRRect(
                          borderRadius: BorderRadius.circular(CoraRadius.xl),
                          child: Stack(
                            fit: StackFit.expand,
                            children: [
                              ColoredBox(
                                color: c.line,
                                child: previewBytes == null
                                    ? null
                                    : Image.memory(
                                        previewBytes,
                                        fit: BoxFit.cover,
                                        gaplessPlayback: true,
                                        excludeFromSemantics: true,
                                        errorBuilder: (context, error, stack) =>
                                            const SizedBox.expand(),
                                      ),
                              ),
                              if (badge != null)
                                Positioned(
                                  left: 12,
                                  top: 12,
                                  child: DecoratedBox(
                                    decoration: BoxDecoration(
                                      color: c.photoScrim,
                                      borderRadius: BorderRadius.circular(
                                        CoraRadius.pill,
                                      ),
                                    ),
                                    child: Padding(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 10,
                                        vertical: 5,
                                      ),
                                      child: Text(
                                        badge,
                                        style: CoraTextStyles.caption.copyWith(
                                          color: c.onPhoto,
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
                    const SizedBox(height: 14),
                    if (status != null)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 14),
                        child: Semantics(
                          liveRegion: true,
                          child: Text(
                            status,
                            textAlign: TextAlign.center,
                            style: CoraTextStyles.meta.copyWith(
                              color: c.textSecondary,
                            ),
                          ),
                        ),
                      ),
                    DecoratedBox(
                      decoration: BoxDecoration(
                        color: c.surface,
                        borderRadius: BorderRadius.circular(CoraRadius.field),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 16,
                          vertical: 12,
                        ),
                        child: MergeSemantics(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                FeaturedPostsText.captionLabel,
                                style: CoraTextStyles.fieldLabel.copyWith(
                                  color: c.textSecondary,
                                ),
                              ),
                              const SizedBox(height: 4),
                              TextField(
                                key: FeaturedPostComposePage.captionFieldKey,
                                controller: _caption,
                                enabled: !busy,
                                onChanged: (_) => setState(() {}),
                                onSubmitted: (_) => _submit(),
                                textInputAction: TextInputAction.done,
                                style: valueStyle,
                                cursorColor: c.text,
                                // 서버는 한 줄을 UTF-16 단위로 센다.
                                inputFormatters: [
                                  const Utf16LengthLimitingFormatter(
                                    FeaturedPostLimits.maxCaptionLength,
                                  ),
                                  FilteringTextInputFormatter.deny(
                                    RegExp(r'[\r\n]'),
                                  ),
                                ],
                                decoration: InputDecoration(
                                  hintText:
                                      FeaturedPostsText.composeCaptionHint,
                                  hintStyle: valueStyle.copyWith(
                                    color: c.textSecondary,
                                  ),
                                  isCollapsed: true,
                                  isDense: true,
                                  contentPadding: EdgeInsets.zero,
                                  border: InputBorder.none,
                                  enabledBorder: InputBorder.none,
                                  focusedBorder: InputBorder.none,
                                  disabledBorder: InputBorder.none,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            Padding(
              padding: EdgeInsets.fromLTRB(16, 0, 16, bottom),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (error != null)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: Semantics(
                        liveRegion: true,
                        child: Text(
                          error,
                          textAlign: TextAlign.center,
                          style: CoraTextStyles.meta.copyWith(color: c.text),
                        ),
                      ),
                    ),
                  CoraPrimaryButton(
                    label: FeaturedPostsText.addComposeButton,
                    look: CoraPrimaryButtonLook.accent,
                    onPressed: _canSubmit(state) ? _submit : null,
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
