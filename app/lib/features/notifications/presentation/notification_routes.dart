import '../../../core/navigation/app_routes.dart';
import '../../onboarding/domain/user_role.dart';

/// 알림함 경로(E3)와 거기서 여는 알림 설정(E5)·정산(E7).
///
/// 설정과 정산 화면은 같은 3번 계획의 Task 13D가 만든다. 그 전에는 라우트가 없으므로 여는 쪽이
/// 라우터에 있는지 먼저 확인한다.
abstract final class NotificationRoutes {
  static const notifications = '/notifications';
  static const settings = '/settings/notifications';
  static const wallet = '/creator/wallet';
}

/// 알림이 가리키는 곳([targetKind], [targetId])을 앱 경로로 바꾼다. 서버는 앱 주소를 모르고 종류와
/// ID만 내려 준다(설계 5장). 모르는 종류, 필요한 ID가 없는 경우, 이 역할에 화면이 없는 경우는 null이고,
/// 그때 알림을 누르면 읽음으로만 바뀐다.
String? locationFor(String targetKind, String? targetId, UserRole role) {
  final id = (targetId == null || targetId.isEmpty) ? null : targetId;
  // 서버는 역할을 가리지 않고 종류만 내려 주므로, 그 화면이 있는 역할에게만 경로를 준다.
  switch (targetKind) {
    case 'STORE_APPLICANTS':
      // 새 지원. 홈에서 떼어 낸 지원자 화면이 연다.
      return role == UserRole.store ? AppRoutes.storeApplicants : null;
    case 'STORE_SENT_OFFERS':
      // 보낸 오퍼는 홈에서 빠지고 `오퍼` 탭(제안함)으로 갔다.
      return role == UserRole.store ? AppRoutes.storeProposals : null;
    case 'STORE_INTERESTS':
      // 서로 관심(사장님 쪽). 저장함의 `보낸 관심`을 연다.
      return role == UserRole.store ? AppRoutes.storeSent : null;
    case 'STORE_DETAIL':
      // 서로 관심(크리에이터 쪽). 서버는 가게 id를 준다.
      return id == null || role != UserRole.creator
          ? null
          : AppRoutes.creatorStore(id);
    case 'OFFER_INBOX':
      return role == UserRole.creator ? AppRoutes.creatorOffers : null;
    case 'PAYMENT':
      return id == null || role != UserRole.store
          ? null
          : AppRoutes.storePay(id);
    case 'COLLABORATION':
      if (id == null) return null;
      return switch (role) {
        UserRole.store => AppRoutes.storeCollaboration(id),
        UserRole.creator => AppRoutes.creatorCollaboration(id),
        // 브랜드의 협업은 진행 화면(07)이 연다. 협업 화면이 브랜드를 07로 넘기는 것과 같은 곳이다.
        UserRole.brand => AppRoutes.collaborationProgress(id),
      };
    case 'CONTRACT':
      // 크리에이터가 동의했다, 계약이 체결됐다. 서버는 협업 id를 주고, 브랜드와 크리에이터가 계약 화면(D4)을 연다.
      if (id == null) return null;
      return role == UserRole.store
          ? null
          : AppRoutes.collaborationContract(id);
    case 'GUIDE':
      // 기획 가이드(13): 검토 요청이 왔다, 방향 수정 요청이 왔다. 서버는 협업 id를 주고, 브랜드와 크리에이터가 연다.
      if (id == null) return null;
      return role == UserRole.store ? null : AppRoutes.collaborationGuide(id);
    case 'DRAFT_REVIEW':
      // 초안 검토(14): 초안이 올라왔다, 댓글이 달렸다, 승인됐다, 수정이 허용됐다. 서버는 판본 id를 준다. 브랜드와 크리에이터가
      // 판본 id만으로 열고, 화면이 판본이 알려 주는 협업 id로 협업 현황을 읽는다.
      if (id == null) return null;
      return role == UserRole.store ? null : AppRoutes.draftReview(id);
    case 'STORE_RESULT':
      // 정산이 끝난 협업의 7일 결과(G1). 서버는 협업 id를 준다.
      return id == null || role != UserRole.store
          ? null
          : AppRoutes.storeResult(id);
    case 'VIEW_REPORT':
      // 조회 자료 확인(F4). 서버는 협업 id를 준다. 집계가 끝난 알림, 캡처 요청, 이의 알림이 연다.
      if (id == null) return null;
      return switch (role) {
        UserRole.store => AppRoutes.storeViewReport(id),
        UserRole.creator => AppRoutes.creatorViewReport(id),
        // 성과 추가가 있는 브랜드 계약의 F4. 없는 계약에는 이 알림이 가지 않는다.
        UserRole.brand => AppRoutes.brandViewReport(id),
      };
    case 'PROPOSAL':
      if (id == null) return null;
      return switch (role) {
        UserRole.store => AppRoutes.storeProposal(id),
        UserRole.creator => AppRoutes.creatorProposal(id),
        UserRole.brand => null,
      };
    case 'MATCH':
      // 서로 관심이 닿았다. 서버는 협업 id를 주고, 관심 목록이 그 협업의 05를 시트로 연다.
      if (id == null) return null;
      return switch (role) {
        UserRole.brand => AppRoutes.brandMatch(id),
        UserRole.creator => AppRoutes.creatorMatch(id),
        UserRole.store => null,
      };
    case 'TERMS':
      // 협업의 조건 판본이 새로 왔거나 상대가 확인했다. 서버는 협업 id를 주고, 브랜드와 크리에이터가 06을 연다.
      if (id == null) return null;
      return role == UserRole.store ? null : AppRoutes.collaborationTerms(id);
    case 'CONVERSATION':
      // 새 메시지·메시지 요청 푸시. 서버는 방 id를 주고, 세 역할 모두 같은 대화방을 연다(요청이면 대화방이 11로 바꿔 연다).
      return id == null ? null : AppRoutes.chat(id);
    case 'WALLET':
      return role == UserRole.creator ? NotificationRoutes.wallet : null;
  }
  return null;
}
