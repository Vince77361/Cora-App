import 'package:flutter/foundation.dart';

import 'demo_paths.dart';

/// 시연 앱이 지금 어느 역할로 들어와 있는지. A1 역할 고르기에서 정하고, 로그아웃하면 비운다.
/// 실제 앱은 한 역할이 다른 역할의 화면을 볼 수 없으므로, 링크와 하단 메뉴는 이 값으로 길을 고른다.
/// 비어 있으면(경로로 바로 연 화면 확인, 테스트) 화면을 가리지 않고 캔버스 링크를 그대로 따른다.
/// 광고주 통합 1에서 브랜드 역할을 지웠다. 맡기는 쪽은 가게 사장님(광고주) 하나다.
enum DemoRole {
  store('가게 사장님'),
  creator('크리에이터');

  const DemoRole(this.label);

  /// 설정 화면 같은 곳에 쓰는 이름.
  final String label;
}

final ValueNotifier<DemoRole?> demoRole = ValueNotifier<DemoRole?>(null);

/// 화면 묶음. 기술 스택 설계 1장 표와 공통 모델 14장의 역할별 화면 구성을 따른다.
final Set<String> _account = {
  DemoPaths.login,
  DemoPaths.verify,
  DemoPaths.role,
  DemoPaths.notify,
  DemoPaths.settings,
  DemoPaths.notifySettings,
  DemoPaths.help,
};

/// 대화: 역할이 함께 쓴다. 계약(D4)은 브랜드 계약 흐름이라 광고주 통합 1에서 지웠다. 조건 합의(12)는 가게
/// 오퍼의 제안 상세 판본만 되살려 사장님 화면이다(아래 `_storeOnly`).
final Set<String> _shared = {
  DemoPaths.chat,
  DemoPaths.chatThread,
  // 2026-11-12: 검토·제안함·조회 자료·빈 상태는 맡기는 쪽과 크리에이터가 함께 쓴다.
  DemoPaths.reviewSend,
  DemoPaths.proposals,
  DemoPaths.metrics,
  DemoPaths.states,
};

final Set<String> _storeOnly = {
  // 가게 등록의 첫 단계(네이버에서 내 가게 찾기). 가게 계정만 찾을 수 있다(서버도 STORE 역할만 받는다).
  DemoPaths.naverSearch,
  DemoPaths.storeLink,
  DemoPaths.storePage,
  DemoPaths.storeAI,
  DemoPaths.storeHome,
  DemoPaths.offer,
  DemoPaths.pay,
  DemoPaths.bidding,
  DemoPaths.bidResult,
  DemoPaths.directory,
  DemoPaths.outreach,
  DemoPaths.storeManual,
  DemoPaths.result,
  DemoPaths.applicants,
  DemoPaths.switchReport,
  DemoPaths.aiOrder,
  // S19 사장님 협업 진행(11/23 회의, 시연 전용). 납품 확인은 맡긴 사장님만 한다(설계 4.2).
  DemoPaths.storeCollab,
  // 사장님이 보는 크리에이터 프로필(11/23 회의 (나) 설계 4.3, 시연 전용). 사장님은 이 화면이 B5를 대신한다.
  DemoPaths.creatorProfile,
  // B1 릴스 탐색, F1 보상·예산. 브랜드와 함께 쓰던 화면이라 브랜드를 지운 뒤 사장님 묶음으로 옮겼다.
  DemoPaths.reels,
  DemoPaths.budget,
  // 12 제안 상세(가게 오퍼 판본). 브랜드 계약 판본을 지운 뒤 소유자 결정(2026-11-29)으로 가게 판본만 되살렸다.
  // 크리에이터가 보던 것은 브랜드 계약 판본이라 크리에이터의 링크는 되돌림 표가 F2로 보낸다.
  DemoPaths.agreement,
};

/// 크리에이터의 협업은 가게 오퍼 흐름 하나다: 받은 오퍼(A6) → 에스크로·방문·게시·링크 제출(A7).
final Set<String> _creatorOnly = {
  DemoPaths.creatorDiscover,
  DemoPaths.principles,
  DemoPaths.proposal,
  DemoPaths.retro,
  DemoPaths.keepList,
  DemoPaths.storeView,
  DemoPaths.offerInbox,
  DemoPaths.escrow,
  DemoPaths.upload,
  DemoPaths.profile,
  DemoPaths.instagram,
  DemoPaths.editProfile,
  DemoPaths.wallet,
  DemoPaths.counter,
  // 대표 게시물·블로그 본인 확인·블로그에서 가져오기(11/23 회의 (나) 설계 3장·5-2.8, 시연 전용).
  DemoPaths.featuredPosts,
  DemoPaths.blogVerify,
  DemoPaths.blogPick,
};

/// [role]이 열 수 있는 화면 경로.
Set<String> demoAllowedPaths(DemoRole role) => switch (role) {
  DemoRole.store => {..._account, ..._shared, ..._storeOnly},
  DemoRole.creator => {..._account, ..._shared, ..._creatorOnly},
};

/// 지금 역할이 이 화면(경로)을 열 수 있는가. 역할이 없으면 모두 열 수 있다.
bool demoCanOpenPath(String path) {
  final role = demoRole.value;
  return role == null || demoAllowedPaths(role).contains(path);
}

/// artifact 파일 이름(`NWallet.dc.html`)으로 묻는 [demoCanOpenPath].
/// 지운 화면은 어느 역할로도 열 수 없다. 알림 목록처럼 "열 수 있는 곳만 보이기"에서 그 줄이 빠진다.
bool demoCanOpen(String canvasFile) =>
    !demoIsRetiredCanvas(canvasFile) &&
    demoCanOpenPath(DemoPaths.forCanvas(canvasFile));

/// 역할의 홈. 다른 역할의 화면으로 가던 링크의 마지막 대비책이다.
String demoHomePath(DemoRole role) => switch (role) {
  DemoRole.store => DemoPaths.storeHome,
  DemoRole.creator => DemoPaths.creatorDiscover,
};

/// 광고주 통합 1에서 지운 화면의 캔버스 이름 → 역할별 대체 화면. 캔버스(artifact)에는 아직 이 화면들이 있고
/// 남은 화면의 링크도 그 이름을 그대로 가리키므로, 링크를 고치지 않고 여기서 받는다. 역할이 없으면(경로로 바로 연
/// 화면 확인) 역할 고르기(A1)로 보낸다.
/// - 가게 사장님: 홈(A9). B5만 기존처럼 숫자 없는 크리에이터 프로필로 간다(11/23 회의 (나) Ruling 8).
/// - 크리에이터: 브랜드 발견 화면은 발견(08)·보관함(D5)·대화(11)·제안(10)으로, 브랜드 계약 흐름은 이미 있는
///   가게 오퍼 흐름의 가장 가까운 단계(D2 오퍼 상세, A7 에스크로·링크 제출)로 잇는다.
/// 12 조건 합의(`Agreement`)는 가게 판본을 되살려 이 표에 없다(크리에이터의 링크는 [_redirects]가 F2로 보낸다).
final Map<String, ({String store, String creator})> _retired = {
  // 01 발견 · 브랜드 관점
  'Main': (store: DemoPaths.storeHome, creator: DemoPaths.creatorDiscover),
  // 02 넘기기 이유: 크리에이터는 발견으로 돌아간다.
  'Pass': (store: DemoPaths.storeHome, creator: DemoPaths.creatorDiscover),
  // 03 관심·보류: 크리에이터의 보관함(D5).
  'Likes': (store: DemoPaths.storeHome, creator: DemoPaths.keepList),
  // 04 후보 비교
  'Compare': (store: DemoPaths.storeHome, creator: DemoPaths.creatorDiscover),
  // 05 서로 관심 확인: 대화로.
  'Match': (store: DemoPaths.storeHome, creator: DemoPaths.chat),
  // 06 조건 협의: 크리에이터는 제안(10)으로.
  'Terms': (store: DemoPaths.storeHome, creator: DemoPaths.proposal),
  // B5 다른 크리에이터 프로필(성과 숫자): 사장님은 숫자 없는 크리에이터 프로필.
  'NCreatorView': (
    store: DemoPaths.creatorProfile,
    creator: DemoPaths.creatorDiscover,
  ),
  // D1 캠페인 상세 → D2 가게 오퍼 상세.
  'NCampaign': (store: DemoPaths.storeHome, creator: DemoPaths.storeView),
  // 07 진행 단계 → A7: 가게 오퍼의 진행(방문 → 게시 → 링크 제출)은 에스크로 화면에서 본다.
  'Progress': (store: DemoPaths.storeHome, creator: DemoPaths.escrow),
  // 14 초안 검토 → A7: 가게 오퍼는 초안 검토 없이 A7에서 링크를 제출한다.
  'Review': (store: DemoPaths.storeHome, creator: DemoPaths.escrow),
  // 13 기획 가이드 → D2: 무엇을 만들지는 오퍼 상세에 있다.
  'Guide': (store: DemoPaths.storeHome, creator: DemoPaths.storeView),
  // D4 최종 계약 → A7: F3 "합의 완료 · 계약으로 이동"이 크리에이터에게 여는 화면과 같다.
  'NContract': (store: DemoPaths.storeHome, creator: DemoPaths.escrow),
};

String _canvasName(String canvasFile) {
  var n = canvasFile.replaceAll('.dc.html', '');
  if (n.startsWith('Dark')) n = n.substring(4);
  return n;
}

/// 광고주 통합 1에서 지운 화면의 캔버스 이름인가.
bool demoIsRetiredCanvas(String canvasFile) =>
    _retired.containsKey(_canvasName(canvasFile));

/// artifact 링크가 가리키는 시연 경로. 지운 화면이면 지금 역할의 대체 화면이다.
String demoPathForCanvas(String canvasFile) {
  final hit = _retired[_canvasName(canvasFile)];
  if (hit == null) return DemoPaths.forCanvas(canvasFile);
  return switch (demoRole.value) {
    null => DemoPaths.role,
    DemoRole.store => hit.store,
    DemoRole.creator => hit.creator,
  };
}

/// 다른 역할의 화면으로 가던 링크를 같은 역할의 가장 가까운 화면으로 바꾼다.
/// 키는 `'화면>가려던 화면'`이고 `*`는 어느 화면에서든이다. 화면에서 온 키가 먼저다.
/// 여기에 없는 링크가 걸리면 역할 홈으로 보내고 [demoRedirectFallbacks]에 남긴다(테스트가 비어 있음을 확인한다).
final Map<DemoRole, Map<String, String>> _redirects = {
  DemoRole.store: {
    // A5 오퍼 보내기: 캔버스는 크리에이터의 받은 오퍼(A6)로 간다.
    '${DemoPaths.offer}>${DemoPaths.offerInbox}': DemoPaths.storeHome,
    // 회고는 크리에이터 화면이다.
    '*>${DemoPaths.retro}': DemoPaths.storeHome,
    // 콘텐츠 제안(10)은 크리에이터 화면. 사장님은 받은 제안을 조건 합의(12)에서 본다.
    '*>${DemoPaths.proposal}': DemoPaths.agreement,
    // F8 빈 상태 화면의 예시 버튼 "콘텐츠 올리기"는 크리에이터의 B6. 사장님은 홈으로.
    '${DemoPaths.states}>${DemoPaths.upload}': DemoPaths.storeHome,
    // F4 조회 자료의 뒤로는 크리에이터의 에스크로. 사장님은 7일 결과(F5)에서 온다.
    '${DemoPaths.metrics}>${DemoPaths.escrow}': DemoPaths.result,
    // 설정의 뒤로는 크리에이터의 프로필. 사장님은 홈으로.
    '${DemoPaths.settings}>${DemoPaths.profile}': DemoPaths.storeHome,
    // A1 "등록 없이 먼저 둘러보기"는 크리에이터 발견(08)으로 간다(역할 없을 때). 사장님은 전처럼 홈.
    '${DemoPaths.role}>${DemoPaths.creatorDiscover}': DemoPaths.storeHome,
  },
  DemoRole.creator: {
    // D2의 "가게 정보"는 사장님의 가게 페이지(A3). 크리에이터는 이 화면에 머문다.
    '${DemoPaths.storeView}>${DemoPaths.storePage}': DemoPaths.storeView,
    // F1 보상·예산은 맡기는 쪽 화면. 크리에이터가 조건을 정하는 곳은 F6 역제안이다(회고 "다음 조건", 검토의 "고치기").
    '*>${DemoPaths.budget}': DemoPaths.counter,
    // 12 조건 합의는 사장님의 제안 상세(가게 판본)만 남았다. 크리에이터의 링크(기본 D3 방의 합의 띠·"조건 수정
    // 제안", F8 "판본 3 보기")는 오퍼 방의 "제안 보기"가 크리에이터에게 여는 F2로 간다(광고주 통합 1과 같은 곳).
    '*>${DemoPaths.agreement}': DemoPaths.reviewSend,
    // 제안함의 뒤로(캔버스)는 사장님 홈. 크리에이터는 발견으로.
    '${DemoPaths.proposals}>${DemoPaths.storeHome}': DemoPaths.creatorDiscover,
  },
};

/// 역할 홈으로 보낸 링크 기록(`화면>가려던 화면`). 테스트가 쓴다.
@visibleForTesting
final List<String> demoRedirectFallbacks = [];

/// [from]에서 [to]로 가는 링크가 지금 역할에서 가야 할 화면 경로.
String demoResolvePath(String from, String to) {
  final role = demoRole.value;
  if (role == null || demoAllowedPaths(role).contains(to)) return to;
  final table = _redirects[role]!;
  final hit = table['$from>$to'] ?? table['*>$to'];
  if (hit != null) return hit;
  demoRedirectFallbacks.add('$from>$to');
  return demoHomePath(role);
}
