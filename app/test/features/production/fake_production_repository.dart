import 'dart:async';

import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/production/domain/draft_comment.dart';
import 'package:cora/features/production/domain/draft_overview.dart';
import 'package:cora/features/production/domain/draft_uploader.dart';
import 'package:cora/features/production/domain/draft_version.dart';
import 'package:cora/features/production/domain/production_guide.dart';
import 'package:cora/features/production/domain/production_repository.dart';

import 'draft_fixtures.dart';

const guideCollabId = 'b0b0b0b0-aaaa-bbbb-cccc-000000000013';

const _brandDecides = [
  '제품 소재와 관리 방법',
  '제품명·브랜드명 정확히',
  '광고 관계 표시',
  '확인 안 된 효능 표현 빼기',
];
const _creatorDecides = [
  '도입부와 이야기 흐름',
  '촬영 장소·구도·음악',
  '평소 말투와 솔직한 후기',
  '얼굴 없이 손 중심 촬영',
];

/// 캔버스 13의 견본: 합의 버전 2, 장면 세 개. 기본은 크리에이터가 고칠 수 있는 상태다.
ProductionGuide creatorGuide({
  List<String> scenes = const ['세안', '옷 고르기', '주얼리 착용'],
  bool canEdit = true,
  bool revisionRequested = false,
  bool hasUnsharedChanges = true,
  DateTime? sharedAt,
}) => ProductionGuide(
  collaborationId: guideCollabId,
  role: CollaborationRole.creator,
  termsVersion: 2,
  title: '출근 전 30초, 오늘의 손목 루틴',
  brandDecides: _brandDecides,
  creatorDecides: _creatorDecides,
  scenes: scenes,
  canEdit: canEdit,
  canRequestRevision: false,
  revisionRequested: revisionRequested,
  hasUnsharedChanges: hasUnsharedChanges,
  draftSavedAt: null,
  sharedAt: sharedAt,
);

/// 브랜드가 읽기 전용으로 보는 같은 가이드. 검토 요청 전이면 장면이 비어 있다.
ProductionGuide brandGuide({
  List<String> scenes = const ['세안', '옷 고르기', '주얼리 착용'],
  bool canRequestRevision = true,
  bool revisionRequested = false,
}) => ProductionGuide(
  collaborationId: guideCollabId,
  role: CollaborationRole.commissioner,
  termsVersion: 2,
  title: '출근 전 30초, 오늘의 손목 루틴',
  brandDecides: _brandDecides,
  creatorDecides: _creatorDecides,
  scenes: scenes,
  canEdit: false,
  canRequestRevision: canRequestRevision,
  revisionRequested: revisionRequested,
  hasUnsharedChanges: false,
  draftSavedAt: null,
  sharedAt: scenes.isEmpty ? null : DateTime.utc(2026, 11, 20, 3),
);

/// 손으로 쓴 가짜 제작 저장소. 서버처럼 저장·검토 요청·방향 수정 요청에 따라 가이드가 바뀐다.
class FakeProductionRepository implements ProductionRepository {
  FakeProductionRepository({ProductionGuide? guide})
    : guide = guide ?? creatorGuide();

  ProductionGuide guide;

  /// 읽기를 실패로 만든다.
  bool failFetch = false;

  /// 있으면 이 약속이 끝날 때까지 읽기가 기다린다(불러오는 중 화면을 보려고).
  Completer<void>? fetchGate;

  /// 저장·검토 요청·방향 수정 요청을 이 오류로 실패시킨다.
  ProductionFailure? failAction;

  int fetchCount = 0;
  final savedDrafts = <List<String>>[];
  final reviewRequests = <List<String>>[];
  int revisionRequests = 0;

  @override
  Future<ProductionGuide> fetchGuide(String collaborationId) async {
    fetchCount++;
    await fetchGate?.future;
    if (failFetch) throw const ProductionFailure();
    return guide;
  }

  @override
  Future<ProductionGuide> saveGuideDraft(
    String collaborationId,
    List<String> scenes,
  ) async {
    final error = failAction;
    if (error != null) throw error;
    savedDrafts.add(scenes);
    return guide = guide.copyWith(
      scenes: scenes,
      draftSavedAt: DateTime.utc(2026, 11, 21, 3),
    );
  }

  @override
  Future<ProductionGuide> requestGuideReview(
    String collaborationId,
    List<String> scenes,
  ) async {
    final error = failAction;
    if (error != null) throw error;
    reviewRequests.add(scenes);
    return guide = guide.copyWith(
      scenes: scenes,
      canEdit: false,
      hasUnsharedChanges: false,
      sharedAt: DateTime.utc(2026, 11, 21, 3),
    );
  }

  @override
  Future<ProductionGuide> requestRevision(String collaborationId) async {
    final error = failAction;
    if (error != null) throw error;
    revisionRequests++;
    return guide = guide.copyWith(
      canRequestRevision: false,
      revisionRequested: true,
    );
  }

  // ---- 초안 ----

  DraftOverview overview = draftOverview();

  /// `fetchVersion`이 돌려주는 판본. 판본 id로 찾는다.
  final versions = <String, DraftVersion>{'draft-2': draftVersion()};

  /// 읽기(현황·판본)를 실패로 만든다.
  bool failOverview = false;
  bool failVersion = false;

  /// 있으면 이 약속이 끝날 때까지 판본 읽기가 기다린다.
  Completer<void>? versionGate;

  /// 판본 id마다 따로 기다리게 한다(다른 판본을 읽는 사이 낡은 읽기가 돌아오는 경우).
  final versionGates = <String, Completer<void>>{};

  /// 현황 읽기가 이 오류로 실패한다(예: 404).
  ProductionFailure? overviewError;

  int overviewFetchCount = 0;

  /// 있으면 이 약속이 끝날 때까지 현황 읽기가 기다린다. 읽기가 시작된 때의 현황 값을 돌려준다(늦게 온 낡은 응답을 만들려고).
  Completer<void>? overviewGate;

  /// 현황을 읽은 협업 id들(알림 진입이 판본의 협업 id로 읽는지 보려고).
  final fetchedOverviewIds = <String>[];
  final allowExtraIds = <String>[];
  int versionFetchCount = 0;
  final fetchedVersionIds = <String>[];

  /// 쓰기(판본 만들기·댓글·광고 표시·승인·허용)를 이 오류로 실패시킨다.
  Object? failDraftAction;

  /// 승인이 이 값으로 `STALE_VERSION` 실패한다.
  StaleDraftVersion? staleOnApprove;

  DraftUpload upload = sampleUpload();
  final createdManifests = <List<PieceManifest>>[];
  int reissueCount = 0;
  final completedDrafts = <String>[];
  final abandonedDrafts = <String>[];
  final comments = <({String draftId, CommentInput input})>[];
  final adCalls = <({String draftId, bool confirmed})>[];
  final approveCalls = <({String draftId, int version})>[];
  int allowExtraCalls = 0;

  /// 이 판본을 읽는 사람이 브랜드인가(광고 표시를 어느 쪽에 적을지, 댓글 작성자 표시).
  bool viewerIsBrand = false;

  @override
  Future<DraftOverview> fetchOverview(String collaborationId) async {
    overviewFetchCount++;
    fetchedOverviewIds.add(collaborationId);
    if (overviewError != null) throw overviewError!;
    if (failOverview) throw const ProductionFailure();
    final value = overview;
    await overviewGate?.future;
    return value;
  }

  @override
  Future<DraftUpload> createVersion(
    String collaborationId,
    List<PieceManifest> pieces,
  ) async {
    final error = failDraftAction;
    if (error != null) throw error;
    createdManifests.add(pieces);
    return upload;
  }

  @override
  Future<DraftUpload> reissueTokens(String draftId) async {
    reissueCount++;
    final error = failDraftAction;
    if (error != null) throw error;
    return upload;
  }

  @override
  Future<DraftVersion> complete(String draftId) async {
    final error = failDraftAction;
    if (error != null) throw error;
    completedDrafts.add(draftId);
    return draftVersion(id: draftId, version: upload.version);
  }

  @override
  Future<void> abandon(String draftId) async {
    abandonedDrafts.add(draftId);
  }

  @override
  Future<DraftVersion> fetchVersion(String draftId) async {
    versionFetchCount++;
    fetchedVersionIds.add(draftId);
    await versionGate?.future;
    await versionGates[draftId]?.future;
    if (failVersion) throw const ProductionFailure();
    final v = versions[draftId];
    if (v == null) throw const ProductionFailure(notFound: true);
    return v;
  }

  @override
  Future<DraftComment> comment(String draftId, CommentInput input) async {
    final error = failDraftAction;
    if (error != null) throw error;
    comments.add((draftId: draftId, input: input));
    final made = DraftComment(
      id: 'new-${comments.length}',
      authorName: '나',
      authorRole: viewerIsBrand
          ? CollaborationRole.commissioner
          : CollaborationRole.creator,
      createdAt: DateTime.utc(2026, 11, 23, 5),
      mine: true,
      anchor: input.anchor,
      text: input.text,
    );
    final v = versions[draftId];
    if (v != null) {
      versions[draftId] = v.copyWith(comments: [...v.comments, made]);
    }
    return made;
  }

  @override
  Future<DraftVersion> setAdDisclosure(String draftId, bool confirmed) async {
    final error = failDraftAction;
    if (error != null) throw error;
    adCalls.add((draftId: draftId, confirmed: confirmed));
    final v = versions[draftId]!;
    final creator = viewerIsBrand ? v.approval.creatorAdConfirmed : confirmed;
    final brand = viewerIsBrand ? confirmed : v.approval.brandAdConfirmed;
    return versions[draftId] = draftVersion(
      id: v.id,
      collaborationId: v.collaborationId,
      version: v.version,
      pieces: v.pieces,
      comments: v.comments,
      creatorAd: creator,
      brandAd: brand,
      canApprove: viewerIsBrand && creator && brand,
    );
  }

  @override
  Future<DraftVersion> approve(String draftId, int version) async {
    approveCalls.add((draftId: draftId, version: version));
    final stale = staleOnApprove;
    if (stale != null) throw stale;
    final error = failDraftAction;
    if (error != null) throw error;
    final v = versions[draftId]!;
    return versions[draftId] = draftVersion(
      id: v.id,
      collaborationId: v.collaborationId,
      version: v.version,
      pieces: v.pieces,
      comments: v.comments,
      creatorAd: true,
      brandAd: true,
      approvedAt: DateTime.utc(2026, 11, 23, 6),
      approvedCodes: [for (final p in v.pieces) p.fileCode],
      canComment: false,
      canConfirmAd: false,
    );
  }

  @override
  Future<DraftOverview> allowExtra(String collaborationId) async {
    final error = failDraftAction;
    if (error != null) throw error;
    allowExtraCalls++;
    allowExtraIds.add(collaborationId);
    return overview = overview.copyWith(
      exhausted: false,
      canAllowExtra: false,
      canUpload: true,
      maxVersions: overview.maxVersions + 1,
    );
  }
}
