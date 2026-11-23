import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/ui/cora_page_header.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../collaboration/domain/collaboration.dart';
import '../../../negotiation/presentation/widgets/canvas_text.dart';
import '../../domain/draft_comment.dart';
import '../../domain/draft_overview.dart';
import '../../domain/draft_version.dart';
import '../draft_arrival.dart';
import '../production_text.dart';
import '../viewmodels/draft_review_view_model.dart';
import '../widgets/blog_body_view.dart';
import '../widgets/comment_composer.dart';
import '../widgets/comment_list.dart';
import '../widgets/draft_video_player.dart';
import '../widgets/image_pager.dart';
import '../widgets/version_switcher.dart';

/// 14 초안 검토(Review / DarkReview): 영상(카드뉴스는 사진, 블로그는 글), 재생 막대 위 댓글 표시, 고른 댓글, 댓글 목록,
/// 댓글 입력. 양쪽이 쓴다. [collaborationId]는 07에서 올 때만 있고, 알림은 [draftId]만으로 연다.
class DraftReviewPage extends ConsumerWidget {
  const DraftReviewPage({
    super.key,
    this.collaborationId,
    this.draftId,
    this.arrival,
  }) : assert(collaborationId != null || draftId != null);

  final String? collaborationId;
  final String? draftId;

  /// 초안을 올리고 막 도착했다. `초안 v{n}을 올렸어요. 브랜드에게 알렸어요.`를 보인다.
  final DraftArrival? arrival;

  DraftReviewArgs get _args =>
      DraftReviewArgs(collaborationId: collaborationId, draftId: draftId);

  void _leave(BuildContext context) {
    if (context.canPop()) {
      context.pop();
    } else if (collaborationId != null) {
      context.go(AppRoutes.collaborationProgress(collaborationId!));
    } else {
      context.go(AppRoutes.splash);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final provider = draftReviewViewModelProvider(_args);
    final async = ref.watch(provider);
    final state = async.value;
    final piece = state?.piece;
    final version = state?.version;
    final overview = state?.overview;
    final title = piece != null && version != null
        ? reviewTitle(piece.kind, version.version, piece.fileCode)
        : null;
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            CoraPageHeader(
              title: title,
              onBack: () => _leave(context),
              trailing:
                  overview != null &&
                      overview.versions.length > 1 &&
                      version != null
                  ? VersionSwitcher(
                      versions: overview.versions,
                      currentId: version.id,
                      currentVersion: version.version,
                      onPick: (id) =>
                          ref.read(provider.notifier).selectVersion(id),
                    )
                  : null,
            ),
            Expanded(
              child: state != null
                  ? _Body(
                      args: _args,
                      collaborationId: collaborationId,
                      state: state,
                      arrival: arrival,
                    )
                  : async.hasError
                  ? _failed(ref, async.error, provider)
                  : const CoraStateView.loading(),
            ),
          ],
        ),
      ),
    );
  }

  /// 읽지 못했다. 영상은 F8 `영상을 불러오지 못했어요`, 카드뉴스·블로그는 제목만 `초안을 불러오지 못했어요`다.
  Widget _failed(
    WidgetRef ref,
    Object? error,
    AsyncNotifierProvider<DraftReviewViewModel, DraftReviewState> provider,
  ) {
    final format = error is DraftLoadError ? error.format : null;
    void retry() => ref.invalidate(provider);
    return format == null || format == DraftFormat.video
        ? CoraStateView.loadFailed(onRetry: retry)
        : CoraStateView.loadFailed(
            title: DraftTexts.draftLoadFailed,
            onRetry: retry,
          );
  }
}

class _Body extends ConsumerWidget {
  const _Body({
    required this.args,
    required this.collaborationId,
    required this.state,
    required this.arrival,
  });

  final DraftReviewArgs args;
  final String? collaborationId;
  final DraftReviewState state;
  final DraftArrival? arrival;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final version = state.version;
    if (version == null) {
      return _Empty(collaborationId: collaborationId, state: state);
    }
    final vm = ref.read(draftReviewViewModelProvider(args).notifier);
    final c = context.colors;
    final piece = state.piece;
    return GestureDetector(
      behavior: HitTestBehavior.translucent,
      onTap: () => FocusManager.instance.primaryFocus?.unfocus(),
      child: SingleChildScrollView(
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        padding: const EdgeInsets.only(bottom: 24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (arrival != null && arrival!.version == version.version)
              _Banner(text: DraftTexts.uploaded(arrival!.version)),
            if (!version.isLatest)
              const _Banner(text: DraftTexts.pastVersionBanner),
            if (version.pieces.length > 1)
              _PieceTabs(
                pieces: version.pieces,
                selected: state.pieceIndex,
                onPick: vm.selectPiece,
              ),
            if (piece != null)
              _Media(args: args, state: state, version: version, piece: piece),
            if (version.canComment)
              CommentComposer(
                hint: composerHint(state.anchor),
                notice: state.notice,
                onSend: vm.postComment,
              )
            else if (state.notice != null)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                child: Text(
                  state.notice!,
                  style: canvasText(13, FontWeight.w500, c.text, height: 1.45),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// 위 띠(캔버스 밖): `surface` 바탕, 둥근 14, 13 / 500. 지난 초안 안내와 올리기를 마친 안내에 쓴다.
class _Banner extends StatelessWidget {
  const _Banner({required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
      child: Semantics(
        container: true,
        liveRegion: true,
        child: DecoratedBox(
          decoration: BoxDecoration(
            color: c.surface,
            borderRadius: BorderRadius.circular(CoraRadius.sm),
          ),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            child: Text(
              text,
              style: canvasText(13, FontWeight.w500, c.text, height: 1.45),
            ),
          ),
        ),
      ),
    );
  }
}

/// 편이 둘 이상일 때 위에 놓는 `1편` `2편` `3편`(캔버스 밖).
class _PieceTabs extends StatelessWidget {
  const _PieceTabs({
    required this.pieces,
    required this.selected,
    required this.onPick,
  });

  final List<DraftPiece> pieces;
  final int selected;
  final ValueChanged<int> onPick;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
      child: Wrap(
        spacing: 6,
        runSpacing: 6,
        children: [
          for (final p in pieces)
            Semantics(
              container: true,
              button: true,
              selected: p.pieceIndex == selected,
              label: pieceTabLabel(p.pieceIndex),
              onTap: () => onPick(p.pieceIndex),
              child: ExcludeSemantics(
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () => onPick(p.pieceIndex),
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      color: p.pieceIndex == selected ? c.accent : c.surface,
                      borderRadius: BorderRadius.circular(CoraRadius.pill),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      child: SizedBox(
                        height: 36,
                        child: Center(
                          widthFactor: 1,
                          child: Text(
                            pieceTabLabel(p.pieceIndex),
                            style: canvasText(
                              13,
                              FontWeight.w500,
                              p.pieceIndex == selected ? c.onAccent : c.text,
                            ),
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
    );
  }
}

/// 편의 본체: 영상, 카드뉴스 사진, 블로그 글. 정리된 판본은 영상 자리에 안내가 있고 댓글은 남는다.
class _Media extends ConsumerWidget {
  const _Media({
    required this.args,
    required this.state,
    required this.version,
    required this.piece,
  });

  final DraftReviewArgs args;
  final DraftReviewState state;
  final DraftVersion version;
  final DraftPiece piece;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final vm = ref.read(draftReviewViewModelProvider(args).notifier);
    final comments = state.pieceComments;
    final selected = state.selectedComment;
    void pick(DraftComment c) => vm.selectComment(c.id);
    switch (piece.kind) {
      case DraftPieceKind.video:
        if (version.filesPurged || piece.videoUrl == null) {
          return _PurgedWithComments(
            comments: comments,
            selectedId: selected?.id,
            onTap: pick,
          );
        }
        if (state.videoFailed) {
          return CoraStateView.loadFailed(onRetry: vm.retryVideo);
        }
        return DraftVideoSection(
          key: ValueKey('video-${piece.pieceIndex}-${state.videoEpoch}'),
          url: piece.videoUrl!,
          durationSec: piece.durationSec,
          comments: [
            for (final c in comments)
              if (c.anchor.kind == AnchorKind.second) c,
          ],
          selected: selected,
          initialSecond: state.second,
          onSecond: vm.setSecond,
          onSelect: pick,
          onPlaybackError: vm.onPlaybackError,
        );
      case DraftPieceKind.images:
        if (version.filesPurged) {
          return _PurgedWithComments(
            comments: comments,
            selectedId: selected?.id,
            onTap: (c) {
              vm.selectComment(c.id);
              vm.setImage(c.anchor.position ?? 1);
            },
          );
        }
        return ImagePager(
          key: ValueKey('images-${piece.pieceIndex}'),
          images: piece.images,
          page: state.image,
          comments: comments,
          selected: selected,
          onPage: vm.setImage,
          onSelect: pick,
        );
      case DraftPieceKind.blog:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (version.filesPurged)
              const Padding(
                padding: EdgeInsets.fromLTRB(16, 0, 16, 12),
                child: _PurgedNote(),
              ),
            BlogBodyView(
              bodyText: piece.bodyText ?? '',
              images: version.filesPurged ? const [] : piece.images,
              targetBody: state.blogBody,
              targetImage: state.image,
              comments: comments,
              selectedId: selected?.id,
              onBody: () => vm.setBlogTarget(body: true),
              onImage: (n) => vm.setBlogTarget(body: false, image: n),
              onPick: (c) {
                vm.selectComment(c.id);
                if (c.anchor.kind == AnchorKind.blogBody) {
                  vm.setBlogTarget(body: true);
                } else {
                  vm.setBlogTarget(body: false, image: c.anchor.position ?? 1);
                }
              },
            ),
          ],
        );
    }
  }
}

/// 보관 기간이 지나 파일을 지운 판본: 영상 자리에 안내, 댓글은 그대로 읽는다.
class _PurgedWithComments extends StatelessWidget {
  const _PurgedWithComments({
    required this.comments,
    required this.selectedId,
    required this.onTap,
  });

  final List<DraftComment> comments;
  final String? selectedId;
  final ValueChanged<DraftComment> onTap;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Padding(
          padding: EdgeInsets.symmetric(horizontal: 16),
          child: _PurgedNote(),
        ),
        CommentList(comments: comments, selectedId: selectedId, onTap: onTap),
      ],
    );
  }
}

class _PurgedNote extends StatelessWidget {
  const _PurgedNote();

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: c.surface,
          borderRadius: BorderRadius.circular(CoraRadius.panel),
        ),
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Text(
            DraftTexts.purged,
            style: canvasText(14, FontWeight.w500, c.text, height: 1.5),
          ),
        ),
      ),
    );
  }
}

/// 초안이 아직 없다: F8 빈 목록 모양. 크리에이터에게는 `초안 올리기`가 있다.
class _Empty extends ConsumerWidget {
  const _Empty({required this.collaborationId, required this.state});

  final String? collaborationId;
  final DraftReviewState state;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final role = ref.watch(draftViewerRoleProvider);
    final brand = role == CollaborationRole.commissioner;
    final canUpload =
        !brand && state.overview?.canUpload == true && collaborationId != null;
    return brand
        ? CoraStateView.empty(title: DraftTexts.emptyForBrand)
        : CoraStateView.empty(
            title: DraftTexts.emptyForCreator,
            actionLabel: canUpload ? DraftTexts.uploadDraft : null,
            onAction: canUpload
                ? () => context.push(
                    AppRoutes.collaborationDraftUpload(collaborationId!),
                  )
                : null,
          );
  }
}
