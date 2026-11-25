import 'package:cora_api/api.dart' as api;

import '../../../core/network/api_error.dart';
import '../../collaboration/domain/collaboration.dart';
import '../domain/draft_comment.dart';
import '../domain/draft_overview.dart';
import '../domain/draft_uploader.dart';
import '../domain/draft_version.dart';
import '../domain/production_guide.dart';
import '../domain/production_repository.dart';

/// 생성된 API 클라이언트(`cora_api`)로 기획 가이드와 초안을 읽고 저장·요청한다. 생성된 타입은 이 파일 밖으로
/// 내보내지 않는다.
class ApiProductionRepository implements ProductionRepository {
  ApiProductionRepository(api.ApiClient client)
    : _guides = api.GuidesApi(client),
      _collabDrafts = api.CollaborationDraftsApi(client),
      _drafts = api.DraftsApi(client);

  final api.GuidesApi _guides;
  final api.CollaborationDraftsApi _collabDrafts;
  final api.DraftsApi _drafts;

  @override
  Future<ProductionGuide> fetchGuide(String collaborationId) =>
      _guard(() => _guides.getProductionGuide(collaborationId));

  @override
  Future<ProductionGuide> saveGuideDraft(
    String collaborationId,
    List<String> scenes,
  ) => _guard(
    () => _guides.saveProductionGuideDraft(
      collaborationId,
      api.GuideScenesDto(scenes: scenes),
    ),
  );

  @override
  Future<ProductionGuide> requestGuideReview(
    String collaborationId,
    List<String> scenes,
  ) => _guard(
    () => _guides.requestGuideReview(
      collaborationId,
      api.GuideScenesDto(scenes: scenes),
    ),
  );

  @override
  Future<ProductionGuide> requestRevision(String collaborationId) =>
      _guard(() => _guides.requestGuideRevision(collaborationId));

  @override
  Future<DraftOverview> fetchOverview(String collaborationId) => _call(
    () => _collabDrafts.getDraftOverview(collaborationId),
    _overviewFromModel,
  );

  @override
  Future<DraftUpload> createVersion(
    String collaborationId,
    List<PieceManifest> pieces,
  ) => _call(
    () => _collabDrafts.createDraftVersion(
      collaborationId,
      api.CreateDraftVersionDto(
        pieces: [
          for (final p in pieces)
            api.DraftPieceManifestDto(
              pieceIndex: p.pieceIndex,
              durationSec: p.durationSec,
              bodyText: p.bodyText,
              files: [
                for (final f in p.files)
                  api.DraftFileManifestDto(
                    contentType: f.contentType,
                    sizeBytes: f.sizeBytes,
                  ),
              ],
            ),
        ],
      ),
    ),
    _uploadFromModel,
  );

  @override
  Future<DraftUpload> reissueTokens(String draftId) =>
      _call(() => _drafts.reissueDraftUploadTokens(draftId), _uploadFromModel);

  @override
  Future<DraftVersion> complete(String draftId) =>
      _call(() => _drafts.completeDraftVersion(draftId), _versionFromModel);

  @override
  Future<void> abandon(String draftId) => _call<Object, void>(() async {
    await _drafts.abandonDraftVersion(draftId);
    // 본문이 없는 204라 모델 대신 표지 값을 돌려준다.
    return Object();
  }, (_) {});

  @override
  Future<DraftVersion> fetchVersion(String draftId) =>
      _call(() => _drafts.getDraftVersion(draftId), _versionFromModel);

  @override
  Future<DraftComment> comment(String draftId, CommentInput input) => _call(
    () => _drafts.createDraftComment(
      draftId,
      api.CreateDraftCommentDto(
        pieceIndex: input.anchor.pieceIndex,
        positionKind: switch (input.anchor.kind) {
          AnchorKind.second => api.CommentPositionKind.SECOND,
          AnchorKind.cardImage ||
          AnchorKind.blogImage => api.CommentPositionKind.IMAGE,
          AnchorKind.blogBody => api.CommentPositionKind.BODY,
        },
        position: input.anchor.position,
        text: input.text,
      ),
    ),
    _commentFromModel,
  );

  @override
  Future<DraftVersion> setAdDisclosure(String draftId, bool confirmed) => _call(
    () => _drafts.setDraftAdDisclosure(
      draftId,
      api.SetAdDisclosureDto(confirmed: confirmed),
    ),
    _versionFromModel,
  );

  @override
  Future<DraftVersion> approve(String draftId, int version) => _call(
    () => _drafts.approveDraftVersion(
      draftId,
      api.ApproveDraftDto(version: version),
    ),
    _versionFromModel,
    // 승인을 누른 사이 새 판본이 올라왔다(409 STALE_VERSION): 최신 판본 번호와 id를 화면에 넘긴다.
    onStale: (e) {
      final id = e.latestDraftId;
      final v = e.latestVersion;
      if (id == null || v == null) return null;
      return StaleDraftVersion(latestVersion: v, latestDraftId: id);
    },
  );

  @override
  Future<DraftOverview> allowExtra(String collaborationId) => _call(
    () => _collabDrafts.allowExtraDraftRevision(collaborationId),
    _overviewFromModel,
  );

  /// 어떤 실패든 [ProductionFailure] 하나로 모은다. 서버 문구는 4xx일 때만 담는다: 5xx 본문에는 내부 사정이
  /// 섞일 수 있어 화면에 보이지 않는다.
  static Future<ProductionGuide> _guard(
    Future<api.ProductionGuideModel?> Function() call,
  ) => _call(call, _fromModel);

  static Future<R> _call<M, R>(
    Future<M?> Function() call,
    R Function(M model) map, {
    Exception? Function(ApiError error)? onStale,
  }) async {
    try {
      final m = await call();
      if (m == null) throw const ProductionFailure();
      return map(m);
    } on ProductionFailure {
      rethrow;
    } catch (error) {
      final e = ApiError.from(error);
      if (e.isStaleVersion && onStale != null) {
        final stale = onStale(e);
        if (stale != null) throw stale;
      }
      final status = e.status;
      throw ProductionFailure(
        notFound: e.isNotFound,
        conflict: e.isConflict || e.isStaleVersion,
        message: status != null && status >= 400 && status < 500
            ? e.message
            : null,
      );
    }
  }

  static DraftOverview _overviewFromModel(api.DraftOverviewModel m) =>
      DraftOverview(
        format: switch (m.format) {
          api.ContentFormat.CARD_NEWS => DraftFormat.cardNews,
          api.ContentFormat.BLOG => DraftFormat.blog,
          _ => DraftFormat.video,
        },
        pieces: m.pieces,
        maxVersions: m.maxVersions,
        usedVersions: m.usedVersions,
        exhausted: m.exhausted,
        canUpload: m.canUpload,
        canAllowExtra: m.canAllowExtra,
        uploading: m.uploading == null
            ? null
            : DraftUploading(
                draftId: m.uploading!.draftId,
                version: m.uploading!.version,
                createdAt: m.uploading!.createdAt,
              ),
        versions: List.unmodifiable(
          [
            for (final v in m.versions)
              DraftVersionSummary(
                id: v.id,
                version: v.version,
                submittedAt: v.submittedAt,
                approvedAt: v.approvedAt,
                fileCodes: List.unmodifiable(v.fileCodes),
              ),
          ]..sort((a, b) => a.version.compareTo(b.version)),
        ),
      );

  static DraftUpload _uploadFromModel(api.DraftUploadModel m) => DraftUpload(
    draftId: m.draftId,
    version: m.version,
    uploadedFileIds: List.unmodifiable(m.uploadedFileIds),
    targets: List.unmodifiable([
      for (final u in m.uploads)
        UploadTarget(
          draftId: m.draftId,
          fileId: u.fileId,
          path: u.path,
          endpoint: u.endpoint,
          token: u.token,
          expiresAt: u.expiresAt,
          // 서버가 경로의 확장자를 올린 형식에서 만든다(`mp4`, `mov`, `jpg`, `png`, `heic`).
          contentType: contentTypeOfPath(u.path),
        ),
    ]),
  );

  static DraftVersion _versionFromModel(api.DraftVersionModel m) {
    final kinds = {
      for (final p in m.pieces) p.pieceIndex: _pieceKindOf(p.kind),
    };
    return DraftVersion(
      id: m.id,
      collaborationId: m.collaborationId,
      version: m.version,
      submittedAt: m.submittedAt,
      isLatest: m.isLatest,
      filesPurged: m.filesPurged,
      urlsExpireAt: m.urlsExpireAt,
      pieces: List.unmodifiable([
        for (final p in m.pieces)
          DraftPiece(
            pieceIndex: p.pieceIndex,
            kind: _pieceKindOf(p.kind),
            fileCode: p.fileCode,
            videoUrl: p.video?.url,
            durationSec: p.video?.durationSec ?? 0,
            images: List.unmodifiable(p.images),
            bodyText: p.bodyText,
          ),
      ]),
      comments: List.unmodifiable([
        for (final c in m.comments) _commentOf(c, kinds[c.pieceIndex]),
      ]),
      approval: DraftApproval(
        creatorAdConfirmed: m.approval.creatorAdConfirmed,
        brandAdConfirmed: m.approval.brandAdConfirmed,
        approvedAt: m.approval.approvedAt,
        approvedFileCodes: List.unmodifiable(m.approval.approvedFileCodes),
      ),
      canComment: m.canComment,
      canConfirmAd: m.canConfirmAd,
      canApprove: m.canApprove,
    );
  }

  static DraftPieceKind _pieceKindOf(api.DraftPieceKind kind) => switch (kind) {
    api.DraftPieceKind.VIDEO => DraftPieceKind.video,
    api.DraftPieceKind.IMAGES => DraftPieceKind.images,
    api.DraftPieceKind.BLOG => DraftPieceKind.blog,
  };

  static DraftComment _commentFromModel(api.DraftCommentModel m) =>
      _commentOf(m, null);

  /// 서버는 사진 댓글을 모두 `IMAGE`로 보낸다. 그 편이 카드뉴스인지 블로그인지로 문구가 달라서 편의 종류로 가른다.
  static DraftComment _commentOf(
    api.DraftCommentModel m,
    DraftPieceKind? pieceKind,
  ) {
    final anchor = switch (m.positionKind) {
      api.CommentPositionKind.SECOND => Anchor.second(
        m.pieceIndex,
        m.position ?? 0,
      ),
      api.CommentPositionKind.BODY => Anchor.blogBody(m.pieceIndex),
      _ =>
        pieceKind == DraftPieceKind.blog
            ? Anchor.blogImage(m.pieceIndex, m.position ?? 1)
            : Anchor.cardImage(m.pieceIndex, m.position ?? 1),
    };
    return DraftComment(
      id: m.id,
      authorName: m.authorName,
      authorRole: m.authorRole == api.CollaborationRole.COMMISSIONER
          ? CollaborationRole.commissioner
          : CollaborationRole.creator,
      createdAt: m.createdAt,
      mine: m.mine,
      anchor: anchor,
      text: m.text,
    );
  }

  static ProductionGuide _fromModel(api.ProductionGuideModel m) =>
      ProductionGuide(
        collaborationId: m.collaborationId,
        role: m.myRole == api.CollaborationRole.COMMISSIONER
            ? CollaborationRole.commissioner
            : CollaborationRole.creator,
        termsVersion: m.termsVersion,
        title: m.title,
        brandDecides: List.unmodifiable(m.brandDecides),
        creatorDecides: List.unmodifiable(m.creatorDecides),
        scenes: List.unmodifiable(m.scenes),
        canEdit: m.canEdit,
        canRequestRevision: m.canRequestRevision,
        revisionRequested: m.revisionRequested,
        hasUnsharedChanges: m.hasUnsharedChanges,
        draftSavedAt: m.draftSavedAt,
        sharedAt: m.sharedAt,
      );
}

/// 서버가 만든 저장소 경로의 확장자로 올린 형식을 안다.
String contentTypeOfPath(String path) {
  final dot = path.lastIndexOf('.');
  final ext = dot < 0 ? '' : path.substring(dot + 1).toLowerCase();
  return switch (ext) {
    'mp4' => 'video/mp4',
    'mov' => 'video/quicktime',
    'png' => 'image/png',
    'heic' => 'image/heic',
    _ => 'image/jpeg',
  };
}
