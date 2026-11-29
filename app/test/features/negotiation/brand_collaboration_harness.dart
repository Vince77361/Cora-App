import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/view_report/domain/view_report.dart';

import '../collaboration/fake_collaboration_repository.dart';

const brandCollabId = 'b0b0b0b0-aaaa-bbbb-cccc-000000000007';

/// 캔버스 07의 견본 브랜드 협업: 서윤의 작은 취향, 확보액 350,000원. 기본은 브랜드가 보고 있다. 협업의 브랜드
/// 칸(캠페인, 진행, 남은 예산)은 광고주 통합 1에서 지웠다.
Collaboration brandCollab({
  String id = brandCollabId,
  CollaborationRole role = CollaborationRole.commissioner,
  String counterpart = '서윤의 작은 취향',
  CollaborationNextAction? nextAction,
  int? securedAmount = 350000,
  String? conversationId,
  CollaborationStage stage = CollaborationStage.other,
  ViewReportStatus? viewReportStatus,
  bool canWriteRetrospective = false,
  bool hasMyRetrospective = false,
}) => collaboration(
  id: id,
  kind: CollaborationKind.brandContract,
  role: role,
  storeName: counterpart,
  nextAction: nextAction,
  securedAmount: securedAmount,
  conversationId: conversationId,
  stage: stage,
  viewReportStatus: viewReportStatus,
  canWriteRetrospective: canWriteRetrospective,
  hasMyRetrospective: hasMyRetrospective,
);
