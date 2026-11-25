import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_production_tokens.dart';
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
import '../widgets/draft_confirm_sheet.dart';
import '../widgets/draft_pill_button.dart';
import '../widgets/draft_video_player.dart';
import '../widgets/image_pager.dart';
import '../widgets/version_switcher.dart';

/// 14 초안 검토(Review / DarkReview): 영상(카드뉴스는 사진, 블로그는 글), 재생 막대 위 댓글 표시, 고른 댓글, 댓글 목록,
/// 댓글 입력. 양쪽이 쓴다. [collaborationId]는 07에서 올 때만 있고, 알림은 [draftId]만으로 연다(그 판본이 속한 협업은
/// 판본을 읽어 안다).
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

  /// 돌아갈 곳이 없으면(알림으로 바로 열었을 때) 이 초안의 협업 진행 화면으로 간다. 협업 id는 인자에 있거나, 알림
  /// 진입이면 판본이 알려 준 값([collabId])이다. 아직 모르면 시작 화면이다.
  void _leave(BuildContext context, String? collabId) {
    if (context.canPop()) {
      context.pop();
    } else if (collabId != null) {
      context.go(AppRoutes.collaborationProgress(collabId));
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
    // 검토에서 `새 버전 올리기`로 올리고 돌아오면 이 화면이 그대로 남아(go가 같은 화면을 다시 쓴다) 이전 판본을 보인다.
    // 도착한 판본이 읽어 둔 것보다 새로우면 한 번 다시 읽는다. 다시 읽으면 조건이 거짓이 되어 되풀이되지 않는다.
    final shown = version?.version;
    if (arrival != null && shown != null && shown < arrival!.version) {
      Future.microtask(() => ref.invalidate(provider));
    }
    // 알림처럼 판본 id만으로 열었으면 판본이 알려 준 협업 id를 쓴다.
    final collabId = state?.collaborationId ?? collaborationId;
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
              onBack: () => _leave(context, collabId),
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
                      collaborationId: collabId,
                      state: state,
                      arrival: arrival,
                    )
                  : async.hasError
                  ? _failed(ref, async.error, provider)
                  : const CoraStateView.loading(),
            ),
            if (state != null && state.version != null && state.stale == null)
              _BottomBar(args: _args, collaborationId: collabId, state: state),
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
            if (state.stale != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: CoraStateView(
                  kind: CoraStateKind.staleVersion,
                  title: DraftTexts.staleTitle,
                  description: DraftTexts.staleDescription(
                    state.stale!.latestVersion,
                  ),
                  actionLabel: DraftTexts.staleOpen(state.stale!.latestVersion),
                  onAction: vm.openLatest,
                ),
              ),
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
            _VersionActions(
              args: args,
              collaborationId: collaborationId,
              state: state,
              version: version,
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
          // 판본이 바뀌면 재생기·위치·재생 상태를 새로 시작한다(같은 판본의 주소 새로 받기는 그대로 이어 간다).
          key: ValueKey(
            'video-${version.id}-${piece.pieceIndex}-${state.videoEpoch}',
          ),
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
          // 판본마다 새로 만든다: 이전 판본에서 넘겨 둔 장이 상태(1장)와 어긋나 다른 장에 댓글이 달리지 않게.
          key: ValueKey('images-${version.id}-${piece.pieceIndex}'),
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

/// 크리에이터의 `새 버전 올리기`(다 썼으면 꺼지고 안내)와 브랜드의 `수정 한 번 더 허용`(캔버스 밖). 최신 판본이고 아직
/// 승인 전이며 협업 현황을 알 때만 보인다.
class _VersionActions extends ConsumerWidget {
  const _VersionActions({
    required this.args,
    required this.collaborationId,
    required this.state,
    required this.version,
  });

  final DraftReviewArgs args;
  final String? collaborationId;
  final DraftReviewState state;
  final DraftVersion version;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final overview = state.overview;
    final id = collaborationId;
    if (overview == null || id == null || !version.isLatest) {
      return const SizedBox.shrink();
    }
    if (version.approval.approved) return const SizedBox.shrink();
    final c = context.colors;
    final brand =
        ref.watch(draftViewerRoleProvider) == CollaborationRole.commissioner;
    if (brand) {
      if (!overview.canAllowExtra) return const SizedBox.shrink();
      return Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
        child: DraftPillButton(
          label: DraftTexts.allowExtra,
          background: c.subtleAction,
          foreground: c.onSubtleAction,
          onTap: state.busy
              ? null
              : () async {
                  final ok = await showDraftConfirmSheet(
                    context,
                    message: DraftTexts.allowExtraConfirm,
                    yes: DraftTexts.allowExtraYes,
                    no: DraftTexts.allowExtraNo,
                  );
                  if (ok == true) {
                    await ref
                        .read(draftReviewViewModelProvider(args).notifier)
                        .allowExtra();
                  }
                },
        ),
      );
    }
    if (!overview.exhausted && !overview.canUpload) {
      return const SizedBox.shrink();
    }
    final canUpload = overview.canUpload && !overview.exhausted;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 10,
        children: [
          if (overview.exhausted)
            Semantics(
              liveRegion: true,
              child: Text(
                DraftTexts.exhausted,
                style: canvasText(
                  13,
                  FontWeight.w500,
                  c.textSecondary,
                  height: 1.45,
                ),
              ),
            ),
          DraftPillButton(
            label: DraftTexts.newVersion,
            background: canUpload ? c.subtleAction : c.line,
            foreground: canUpload ? c.onSubtleAction : c.textSecondary,
            onTap: canUpload
                ? () => context.push(AppRoutes.collaborationDraftUpload(id))
                : null,
          ),
        ],
      ),
    );
  }
}

/// 아래 고정 줄(캔버스: `bottom: 0; padding: 4px 16px 28px`, 줄 간격 6): 스위치 `광고 표시를 확인했어요`(옆에 상대 상태)와
/// 브랜드의 `이 판본(v{n}) 게시 승인`. 크리에이터 자리에는 `브랜드의 게시 승인을 기다리고 있어요.`가 있다. 승인된 뒤에는 양쪽에
/// 승인 문구가, 크리에이터에게는 링크 제출이 있다. 지난 판본에는 없다.
class _BottomBar extends ConsumerWidget {
  const _BottomBar({
    required this.args,
    required this.collaborationId,
    required this.state,
  });

  final DraftReviewArgs args;
  final String? collaborationId;
  final DraftReviewState state;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final version = state.version!;
    final approval = version.approval;
    if (!version.isLatest && !approval.approved) return const SizedBox.shrink();
    final c = context.colors;
    final role = ref.watch(draftViewerRoleProvider);
    final brand = role == CollaborationRole.commissioner;
    final vm = ref.read(draftReviewViewModelProvider(args).notifier);
    final bottom = math.max(28.0, MediaQuery.viewPaddingOf(context).bottom);
    final children = <Widget>[];

    if (approval.approved) {
      children.add(
        Semantics(
          liveRegion: true,
          child: Text(
            DraftTexts.approved(version.version, approval.approvedFileCodes),
            textAlign: TextAlign.center,
            style: canvasText(15, FontWeight.w500, c.text, height: 1.45),
          ),
        ),
      );
      final id = collaborationId;
      if (!brand && id != null) {
        children
          ..add(
            Text(
              DraftTexts.submitLinkPrompt,
              textAlign: TextAlign.center,
              style: canvasText(13, FontWeight.w400, c.textSecondary),
            ),
          )
          ..add(
            DraftPillButton(
              label: DraftTexts.submitLink,
              background: c.accent,
              foreground: c.onAccent,
              weight: FontWeight.w700,
              height: 56,
              fontSize: 16,
              onTap: () =>
                  context.push(AppRoutes.creatorCollaborationSubmit(id)),
            ),
          );
      }
    } else {
      final mine = brand
          ? approval.brandAdConfirmed
          : approval.creatorAdConfirmed;
      final other = brand
          ? approval.creatorAdConfirmed
          : approval.brandAdConfirmed;
      if (version.canConfirmAd) {
        children.add(
          _AdSwitch(
            on: mine,
            status: DraftTexts.adStatus(
              brand
                  ? CollaborationRole.creator
                  : CollaborationRole.commissioner,
              other,
            ),
            onToggle: state.busy ? null : () => vm.setAd(!mine),
          ),
        );
      }
      if (brand) {
        final enabled = version.canApprove && !state.busy;
        if (!version.canApprove) {
          children.add(
            Text(
              DraftTexts.approveBlocked,
              textAlign: TextAlign.center,
              style: canvasText(
                12,
                FontWeight.w500,
                c.textSecondary,
                height: 1.45,
              ),
            ),
          );
        }
        children.add(
          DraftPillButton(
            label: approveLabel(version.version),
            background: enabled ? c.accent : c.surface,
            foreground: enabled ? c.onAccent : c.textSecondary,
            weight: FontWeight.w700,
            height: 56,
            fontSize: 16,
            onTap: enabled ? vm.approve : null,
          ),
        );
      } else {
        children.add(
          Semantics(
            container: true,
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: c.surface,
                borderRadius: BorderRadius.circular(CoraRadius.pill),
              ),
              child: SizedBox(
                height: 56,
                child: Center(
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Text(
                      DraftTexts.waitingApproval,
                      maxLines: 1,
                      style: canvasText(16, FontWeight.w500, c.textSecondary),
                    ),
                  ),
                ),
              ),
            ),
          ),
        );
      }
    }
    if (children.isEmpty) return const SizedBox.shrink();
    return ColoredBox(
      color: c.background,
      child: Padding(
        padding: EdgeInsets.fromLTRB(16, 4, 16, bottom),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 6,
          children: children,
        ),
      ),
    );
  }
}

/// `광고 표시를 확인했어요` 스위치 줄(캔버스: 높이 44, 안쪽 0 4, 글자 15, 스위치 48 x 28 알약에 22 손잡이). 옆(글자 아래)에
/// 상대의 확인 상태가 있다(캔버스 밖).
class _AdSwitch extends StatelessWidget {
  const _AdSwitch({
    required this.on,
    required this.status,
    required this.onToggle,
  });

  final bool on;
  final String status;
  final VoidCallback? onToggle;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      button: true,
      toggled: on,
      enabled: onToggle != null,
      label: DraftTexts.adCheck,
      value: status,
      onTap: onToggle,
      child: ExcludeSemantics(
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onToggle,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 44),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
              child: Row(
                spacing: 12,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          DraftTexts.adCheck,
                          style: canvasText(15, FontWeight.w400, c.text),
                        ),
                        Text(
                          status,
                          style: canvasText(
                            12,
                            FontWeight.w400,
                            c.textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                  SizedBox(
                    width: 48,
                    height: 28,
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: on ? c.accent : c.switchTrackOff,
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: Stack(
                        children: [
                          Positioned(
                            top: 3,
                            left: on ? 23 : 3,
                            child: DecoratedBox(
                              decoration: BoxDecoration(
                                color: c.background,
                                shape: BoxShape.circle,
                                boxShadow: const [
                                  BoxShadow(
                                    color: CoraProductionTokens.knobShadow,
                                    blurRadius: 3,
                                    offset: Offset(0, 1),
                                  ),
                                ],
                              ),
                              child: const SizedBox(width: 22, height: 22),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
