import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/time/clock.dart';
import '../../../auth/domain/current_user_provider.dart';
import '../../../collaboration/domain/collaboration.dart';
import '../../../collaboration/presentation/collaboration_text.dart'
    show actionFailedMessage;
import '../../../collaboration/presentation/viewmodels/collaboration_list_view_model.dart';
import '../../../collaboration/presentation/viewmodels/collaboration_view_model.dart';
import '../../../onboarding/domain/user_role.dart';
import '../../../onboarding/presentation/viewmodels/me_view_model.dart';
import '../../domain/draft_comment.dart';
import '../../domain/draft_overview.dart';
import '../../domain/draft_version.dart';
import '../../domain/production_repository.dart';

/// 지금 이 화면을 보는 사람이 브랜드(맡긴 쪽)인지 크리에이터인지. 내 정보의 역할에서 읽는다. 시험이 바꿔 끼운다.
final draftViewerRoleProvider = Provider<CollaborationRole?>((ref) {
  final role = ref.watch(meViewModelProvider.select((a) => a.value?.role));
  return switch (role) {
    UserRole.brand => CollaborationRole.commissioner,
    UserRole.creator => CollaborationRole.creator,
    _ => null,
  };
});

/// 14를 여는 방법. 협업 id는 07에서 올 때만 있고, 알림은 판본 id만 안다. 판본 id만으로 열면 판본이 알려 주는 협업 id로
/// 현황을 읽는다([DraftReviewState.collaborationId]). 판본 id가 없으면 그 협업의 최신 판본(없으면 빈 상태)이다.
class DraftReviewArgs {
  const DraftReviewArgs({this.collaborationId, this.draftId})
    : assert(collaborationId != null || draftId != null);

  final String? collaborationId;
  final String? draftId;

  @override
  bool operator ==(Object other) =>
      other is DraftReviewArgs &&
      other.collaborationId == collaborationId &&
      other.draftId == draftId;

  @override
  int get hashCode => Object.hash(collaborationId, draftId);
}

/// 화면을 읽지 못했다. 카드뉴스·블로그는 제목만 다르므로 형식을 안다면 담는다.
class DraftLoadError implements Exception {
  const DraftLoadError(this.format);

  final DraftFormat? format;
}

/// 승인을 누른 사이 새 판본이 올라왔다.
class StaleInfo {
  const StaleInfo({required this.latestVersion, required this.latestDraftId});

  final int latestVersion;
  final String latestDraftId;
}

class DraftReviewState {
  const DraftReviewState({
    required this.overview,
    required this.version,
    this.collaborationId,
    this.pieceIndex = 1,
    this.second = 0,
    this.image = 1,
    this.blogBody = true,
    this.selectedCommentId,
    this.busy = false,
    this.notice,
    this.stale,
    this.videoFailed = false,
    this.videoEpoch = 0,
  });

  /// 07에서 온 경우에만 있다.
  final DraftOverview? overview;

  /// 보고 있는 판본. 아직 초안이 없으면 null(빈 상태).
  final DraftVersion? version;

  /// 이 초안이 속한 협업. 07에서 왔으면 그 협업이고, 알림처럼 판본 id만으로 왔으면 판본이 알려 준 협업이다.
  final String? collaborationId;
  final int pieceIndex;

  /// 영상을 멈춘 시각(초).
  final int second;

  /// 카드뉴스는 지금 보는 장, 블로그는 고른 사진(1부터).
  final int image;

  /// 블로그 댓글이 본문(true)과 사진(false) 중 어디로 가는지.
  final bool blogBody;
  final String? selectedCommentId;
  final bool busy;
  final String? notice;
  final StaleInfo? stale;

  /// 서명 주소를 새로 받은 뒤에도 영상이 재생되지 않는다.
  final bool videoFailed;

  /// 재생 오류 뒤 주소를 새로 받을 때마다 올라간다. 같은 주소가 와도 재생기를 새로 만들게 한다.
  final int videoEpoch;

  bool get isEmpty => version == null;

  DraftPiece? get piece => version?.pieceAt(pieceIndex);

  List<DraftComment> get pieceComments => [
    for (final c in version?.comments ?? const <DraftComment>[])
      if (c.anchor.pieceIndex == pieceIndex) c,
  ];

  DraftComment? get selectedComment {
    for (final c in pieceComments) {
      if (c.id == selectedCommentId) return c;
    }
    return null;
  }

  /// 지금 댓글을 남기면 가리킬 곳.
  Anchor get anchor {
    final p = piece;
    return switch (p?.kind) {
      DraftPieceKind.images => Anchor.cardImage(pieceIndex, image),
      DraftPieceKind.blog =>
        blogBody
            ? Anchor.blogBody(pieceIndex)
            : Anchor.blogImage(pieceIndex, image),
      _ => Anchor.second(pieceIndex, second),
    };
  }

  DraftReviewState copyWith({
    DraftOverview? overview,
    DraftVersion? version,
    int? pieceIndex,
    int? second,
    int? image,
    bool? blogBody,
    String? selectedCommentId,
    bool clearSelected = false,
    bool? busy,
    String? notice,
    bool clearNotice = false,
    StaleInfo? stale,
    bool clearStale = false,
    bool? videoFailed,
    int? videoEpoch,
  }) => DraftReviewState(
    overview: overview ?? this.overview,
    version: version ?? this.version,
    collaborationId: collaborationId,
    pieceIndex: pieceIndex ?? this.pieceIndex,
    second: second ?? this.second,
    image: image ?? this.image,
    blogBody: blogBody ?? this.blogBody,
    selectedCommentId: clearSelected
        ? null
        : (selectedCommentId ?? this.selectedCommentId),
    busy: busy ?? this.busy,
    notice: clearNotice ? null : (notice ?? this.notice),
    stale: clearStale ? null : (stale ?? this.stale),
    videoFailed: videoFailed ?? this.videoFailed,
    videoEpoch: videoEpoch ?? this.videoEpoch,
  );
}

/// 14 초안 검토의 상태. 화면을 떠나면 버린다. Riverpod의 자동 재시도는 끈다(읽기 실패는 `다시 시도`가 다시 부른다).
final draftReviewViewModelProvider = AsyncNotifierProvider.autoDispose
    .family<DraftReviewViewModel, DraftReviewState, DraftReviewArgs>(
      DraftReviewViewModel.new,
      retry: (_, _) => null,
    );

class DraftReviewViewModel extends AsyncNotifier<DraftReviewState> {
  DraftReviewViewModel(this.args);

  final DraftReviewArgs args;

  ProductionRepository get _repo => ref.read(productionRepositoryProvider);

  Timer? _refreshTimer;

  /// 현황을 읽을 때마다 올라간다. 느린 읽기가 그 사이에 들어온 새 현황(다시 읽기·수정 허용)을 낡은 응답으로 덮지 않게
  /// 응답이 돌아왔을 때 내 번호가 아직 최신인 때만 쓴다.
  int _overviewSeq = 0;

  /// 재생 오류로 서명 주소를 이미 한 번 새로 받았다(다시 받아도 안 되면 오류를 보인다).
  bool _refreshedForError = false;

  /// 이 초안이 속한 협업. 판본 id만으로 열었으면 판본을 읽은 뒤에야 안다.
  String? get _collaborationId =>
      state.value?.collaborationId ?? args.collaborationId;

  @override
  Future<DraftReviewState> build() async {
    ref.watch(currentUserIdProvider);
    ref.onDispose(() => _refreshTimer?.cancel());
    DraftOverview? overview;
    var collaborationId = args.collaborationId;
    try {
      if (collaborationId != null && args.draftId == null) {
        overview = await _repo.fetchOverview(collaborationId);
      } else if (collaborationId != null) {
        // 판본을 지정해 왔어도 판본 고르기·새 버전을 위해 현황을 함께 읽는다. 못 읽어도 판본은 보인다.
        overview = await _repo
            .fetchOverview(collaborationId)
            .then<DraftOverview?>((o) => o, onError: (_) => null);
      }
      final id = args.draftId ?? overview?.latest?.id;
      if (id == null) {
        return DraftReviewState(
          overview: overview,
          version: null,
          collaborationId: collaborationId,
        );
      }
      final version = await _repo.fetchVersion(id);
      if (collaborationId == null) {
        // 알림은 판본 id만 안다. 판본이 알려 주는 협업이 곧 이 초안의 협업이다. 현황은 판본을 먼저 내보낸 뒤에 이어서
        // 읽어 채운다(현황 응답이 느리거나 실패해도 판본 화면이 늦거나 막히지 않게).
        collaborationId = version.collaborationId;
        unawaited(_loadOverviewAfterBuild());
      }
      _scheduleRefresh(version);
      return DraftReviewState(
        overview: overview,
        version: version,
        collaborationId: collaborationId,
        selectedCommentId: _firstComment(version, 1),
      );
    } catch (error) {
      if (error is ProductionFailure && error.notFound && overview == null) {
        throw const DraftLoadError(null);
      }
      throw DraftLoadError(overview?.format);
    }
  }

  /// 알림 진입에서 판본을 내보낸 뒤 협업 현황을 읽어 채운다. 못 읽어도 판본은 그대로 본다.
  Future<void> _loadOverviewAfterBuild() async {
    try {
      // 상태가 자리 잡은 뒤에야 현황을 채울 수 있다.
      await future;
    } catch (_) {
      return;
    }
    await _reloadOverview();
  }

  /// 편을 처음 열 때 고르는 댓글. 처음 보이는 곳(카드뉴스는 1장, 블로그는 본문, 영상은 0초)의 댓글만 고른다. 다른 장의
  /// 댓글이 선택색으로 보이면 입력란(`1번째 장에 댓글 남기기`)과 어긋난다. 영상은 장소가 시간 축이라 첫 댓글이다.
  static String? _firstComment(DraftVersion v, int pieceIndex) {
    final kind = v.pieceAt(pieceIndex)?.kind;
    for (final c in v.comments) {
      if (c.anchor.pieceIndex != pieceIndex) continue;
      final shownFirst = switch (kind) {
        DraftPieceKind.images =>
          c.anchor.kind == AnchorKind.cardImage && c.anchor.position == 1,
        DraftPieceKind.blog => c.anchor.kind == AnchorKind.blogBody,
        _ => true,
      };
      if (shownFirst) return c.id;
    }
    return null;
  }

  /// 서명 주소가 만료되기 5분 전에 판본을 다시 읽는다. 시계가 어긋나 곧바로 돌아도 너무 자주 부르지 않게 최소 30초를 둔다.
  void _scheduleRefresh(DraftVersion v) {
    _refreshTimer?.cancel();
    final expires = v.urlsExpireAt;
    if (expires == null) return;
    var delay =
        expires.difference(ref.read(clockProvider).now()) -
        const Duration(minutes: 5);
    if (delay < const Duration(seconds: 30)) {
      delay = const Duration(seconds: 30);
    }
    _refreshTimer = Timer(delay, () => unawaited(refreshUrls()));
  }

  void _emit(DraftReviewState Function(DraftReviewState s) change) {
    final s = state.value;
    if (s == null || !ref.mounted) return;
    state = AsyncData(change(s));
  }

  // ---- 고르기 ----

  void selectPiece(int pieceIndex) => _emit((s) {
    final v = s.version;
    if (v == null || v.pieceAt(pieceIndex) == null) return s;
    return s.copyWith(
      pieceIndex: pieceIndex,
      second: 0,
      image: 1,
      blogBody: true,
      selectedCommentId: _firstComment(v, pieceIndex),
      clearSelected: _firstComment(v, pieceIndex) == null,
      videoFailed: false,
    );
  });

  void setSecond(int second) => _emit((s) {
    if (s.second == second) return s;
    return s.copyWith(second: second);
  });

  void setImage(int image) => _emit((s) {
    if (s.image == image) return s;
    return s.copyWith(image: image);
  });

  void setBlogTarget({required bool body, int image = 1}) =>
      _emit((s) => s.copyWith(blogBody: body, image: body ? s.image : image));

  void selectComment(String id) =>
      _emit((s) => s.copyWith(selectedCommentId: id));

  /// 지난 판본이나 다른 판본을 읽는다.
  Future<void> selectVersion(String draftId) async {
    final s = state.value;
    if (s == null || s.version?.id == draftId) return;
    try {
      final v = await _repo.fetchVersion(draftId);
      if (!ref.mounted) return;
      _refreshedForError = false;
      _scheduleRefresh(v);
      _emit(
        (s) => DraftReviewState(
          overview: s.overview,
          version: v,
          collaborationId: s.collaborationId,
          selectedCommentId: _firstComment(v, 1),
        ),
      );
    } catch (error) {
      _emit((s) => s.copyWith(notice: _messageOf(error)));
    }
  }

  // ---- 서명 주소 ----

  /// 판본을 다시 읽어 서명 주소를 새로 받는다. 보던 편·위치·고른 댓글은 그대로 둔다.
  Future<void> refreshUrls() async {
    final s = state.value;
    final id = s?.version?.id;
    if (s == null || id == null) return;
    try {
      final v = await _repo.fetchVersion(id);
      if (!ref.mounted) return;
      // 받는 사이 다른 판본으로 옮겼으면 낡은 응답이 화면을 되돌리지 않게 버린다.
      if (state.value?.version?.id != id) return;
      _scheduleRefresh(v);
      _emit((s) => s.copyWith(version: v, videoFailed: false));
    } catch (_) {
      // 못 받아도 지금 주소로 계속 본다. 재생이 실패하면 그때 오류를 보인다.
      if (ref.mounted) _scheduleRefresh(s.version!);
    }
  }

  /// 재생이 실패했다(403 등). 한 번은 주소를 새로 받아 보고, 그래도 안 되면 오류를 보인다.
  Future<void> onPlaybackError() async {
    if (_refreshedForError) {
      _emit((s) => s.copyWith(videoFailed: true));
      return;
    }
    _refreshedForError = true;
    await refreshUrls();
    _emit((s) => s.copyWith(videoEpoch: s.videoEpoch + 1));
  }

  /// F8의 `다시 시도`.
  Future<void> retryVideo() async {
    _refreshedForError = false;
    await refreshUrls();
    _emit((s) => s.copyWith(videoFailed: false, videoEpoch: s.videoEpoch + 1));
  }

  // ---- 댓글 ----

  /// 지금 가리키는 곳에 댓글을 남긴다. 성공하면 true.
  Future<bool> postComment(String text) async {
    final s = state.value;
    final v = s?.version;
    if (s == null || v == null || s.busy || !v.canComment) return false;
    final trimmed = text.trim();
    if (trimmed.isEmpty || trimmed.runes.length > 300) return false;
    _emit((s) => s.copyWith(busy: true, clearNotice: true));
    try {
      final made = await _repo.comment(
        v.id,
        CommentInput(anchor: s.anchor, text: trimmed),
      );
      _emit((s) {
        final current = s.version ?? v;
        return s.copyWith(
          busy: false,
          version: current.copyWith(comments: [...current.comments, made]),
          selectedCommentId: made.id,
        );
      });
      return true;
    } catch (error) {
      _emit((s) => s.copyWith(busy: false, notice: _messageOf(error)));
      return false;
    }
  }

  // ---- 광고 표시 확인과 게시 승인 ----

  /// 내 쪽 `광고 표시를 확인했어요`를 켜거나 끈다. 서버가 돌려준 판본으로 바꾼다.
  Future<void> setAd(bool confirmed) async {
    final s = state.value;
    final v = s?.version;
    if (s == null || v == null || s.busy || !v.canConfirmAd) return;
    _emit((s) => s.copyWith(busy: true, clearNotice: true));
    try {
      final updated = await _repo.setAdDisclosure(v.id, confirmed);
      _emit((s) => s.copyWith(version: updated, busy: false));
    } catch (error) {
      _emit((s) => s.copyWith(busy: false, notice: _messageOf(error)));
    }
  }

  /// `이 판본(v{n}) 게시 승인`. 지금 보는 판본 번호를 함께 보낸다. 그사이 새 판본이 올라왔으면 옛 판본 상태가 된다.
  Future<void> approve() async {
    final s = state.value;
    final v = s?.version;
    if (s == null || v == null || s.busy || !v.canApprove) return;
    _emit((s) => s.copyWith(busy: true, clearNotice: true));
    try {
      final updated = await _repo.approve(v.id, v.version);
      _emit((s) => s.copyWith(version: updated, busy: false));
      _invalidateCollaboration();
    } on StaleDraftVersion catch (stale) {
      _emit(
        (s) => s.copyWith(
          busy: false,
          stale: StaleInfo(
            latestVersion: stale.latestVersion,
            latestDraftId: stale.latestDraftId,
          ),
        ),
      );
    } catch (error) {
      _emit((s) => s.copyWith(busy: false, notice: _messageOf(error)));
      // 그사이 상태가 바뀌었다(예: 다른 판본이 이미 승인돼 `STALE_VERSION`이 아니라 `이미 승인` 문구로 거절됨).
      // 문구는 그대로 두고 판본·현황을 새로 읽어 낡은 승인 버튼이 남지 않게 한다.
      if (error is ProductionFailure && error.conflict) {
        await refreshUrls();
        await _reloadOverview();
      }
    }
  }

  /// 옛 판본 상태의 `판본 v{n} 보기`: 최신 판본으로 간다.
  Future<void> openLatest() async {
    final stale = state.value?.stale;
    if (stale == null) return;
    await selectVersion(stale.latestDraftId);
    await _reloadOverview();
  }

  /// 브랜드의 `수정 한 번 더 허용`. 성공하면 true.
  Future<bool> allowExtra() async {
    final s = state.value;
    final collaborationId = _collaborationId;
    if (s == null || collaborationId == null || s.busy) return false;
    _emit((s) => s.copyWith(busy: true, clearNotice: true));
    try {
      final overview = await _repo.allowExtra(collaborationId);
      _overviewSeq++;
      _emit((s) => s.copyWith(overview: overview, busy: false));
      return true;
    } catch (error) {
      _emit((s) => s.copyWith(busy: false, notice: _messageOf(error)));
      return false;
    }
  }

  Future<void> _reloadOverview() async {
    final collaborationId = _collaborationId;
    if (collaborationId == null) return;
    final seq = ++_overviewSeq;
    try {
      final overview = await _repo.fetchOverview(collaborationId);
      if (seq != _overviewSeq) return;
      _emit((s) => s.copyWith(overview: overview));
    } catch (_) {
      // 현황을 못 읽어도 판본은 그대로 본다.
    }
  }

  /// 승인으로 협업이 `APPROVED`가 되므로 07과 협업 목록이 낡지 않게 한다.
  void _invalidateCollaboration() {
    final collaborationId = _collaborationId;
    if (collaborationId != null) {
      ref.invalidate(collaborationViewModelProvider(collaborationId));
    }
    ref.invalidate(collaborationListViewModelProvider);
  }

  static String _messageOf(Object error) => switch (error) {
    ProductionFailure(:final message)
        when message != null && message.trim().isNotEmpty =>
      message,
    _ => actionFailedMessage,
  };
}
