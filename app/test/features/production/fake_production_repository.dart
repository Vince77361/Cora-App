import 'dart:async';

import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/production/domain/production_guide.dart';
import 'package:cora/features/production/domain/production_repository.dart';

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
}
