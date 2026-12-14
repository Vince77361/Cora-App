import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../accounts/account_providers.dart';
import '../../features/auth/domain/auth_session.dart';
import '../../features/auth/domain/account_suspended_provider.dart';
import '../../features/auth/presentation/pages/account_suspended_page.dart';
import '../../features/consent/presentation/pages/consent_page.dart';
import '../../features/server_config/presentation/pages/update_required_page.dart';
import '../../features/server_config/presentation/viewmodels/server_config_recovery.dart';
import '../../features/server_config/presentation/viewmodels/startup_config_wait.dart';
import '../../features/server_config/presentation/viewmodels/update_required_view_model.dart';
import '../../features/auth/presentation/pages/login_page.dart';
import '../../features/auth/presentation/pages/phone_verify_page.dart';
import '../../features/auth/presentation/viewmodels/phone_verify_view_model.dart';
import '../../features/auth/presentation/viewmodels/auth_view_model.dart';
import '../../features/bidding/presentation/pages/bid_budget_page.dart';
import '../../features/bidding/presentation/pages/bid_deck_page.dart';
import '../../features/bidding/presentation/pages/bid_results_page.dart';
import '../../features/blog_import/presentation/pages/blog_pick_page.dart';
import '../../features/blog_import/presentation/pages/blog_verify_page.dart';
import '../../features/chat/presentation/pages/chat_thread_page.dart';
import '../../features/chat/presentation/pages/conversation_list_page.dart';
import '../../features/collaboration/presentation/pages/collaboration_page.dart';
import '../../features/creator_public_profile/presentation/pages/creator_public_profile_page.dart';
import '../../features/creator_public_profile/presentation/pages/creator_reels_page.dart';
import '../../features/collaboration/presentation/pages/store_collaboration_page.dart';
import '../../features/collaboration/presentation/pages/submit_link_page.dart';
import '../../features/collaboration/presentation/pages/voucher_page.dart';
import '../../features/creator_profile/presentation/pages/creator_profile_setup_page.dart';
import '../../features/creator_profile/presentation/pages/edit_profile_page.dart';
import '../../features/dev/presentation/pages/motion_gallery_page.dart';
import '../../features/discovery/presentation/pages/creator_discovery_page.dart';
import '../../features/keep/presentation/pages/keep_list_page.dart';
import '../../features/keep/presentation/pages/profile_menu_page.dart';
import '../../features/retrospective/presentation/pages/retrospective_page.dart';
import '../../features/account_deletion/presentation/pages/account_deletion_page.dart';
import '../../features/help/presentation/pages/help_page.dart';
import '../../features/interests/presentation/pages/interests_page.dart';
import '../../features/interests/presentation/viewmodels/interests_view_model.dart'
    show InterestTab;
import '../../features/discovery/presentation/pages/preview_discovery_page.dart';
import '../../features/notification_settings/presentation/pages/notification_settings_page.dart';
import '../../features/settings/presentation/pages/settings_page.dart';
import '../../features/notifications/presentation/notification_routes.dart';
import '../../features/notifications/presentation/pages/notifications_page.dart';
import '../../features/onboarding/domain/me.dart';
import '../../features/principles/presentation/pages/principles_page.dart';
import '../../features/payment/presentation/pages/fake_checkout_page.dart';
import '../../features/payment/presentation/pages/store_payment_page.dart';
import '../../features/onboarding/presentation/pages/role_select_page.dart';
import '../../features/onboarding/presentation/viewmodels/me_view_model.dart';
import '../../features/featured_posts/presentation/pages/featured_post_compose_page.dart';
import '../../features/featured_posts/presentation/pages/featured_posts_page.dart';
import '../../features/featured_posts/presentation/pages/instagram_pick_page.dart';
import '../../features/instagram_connect/presentation/pages/fake_instagram_connect_page.dart';
import '../../features/proposals/domain/offer_version.dart';
import '../../features/proposals/presentation/pages/counter_proposal_page.dart';
import '../../features/proposals/presentation/pages/proposal_detail_page.dart';
import '../../features/proposals/presentation/pages/proposals_page.dart';
import '../../features/instagram_connect/presentation/pages/instagram_connect_page.dart';
import '../../features/offers/presentation/pages/received_offers_page.dart';
import '../../features/payout_account/presentation/pages/payout_account_page.dart';
import '../../features/wallet/presentation/pages/wallet_page.dart';
import '../../features/offers/presentation/pages/send_offer_page.dart';
import '../../features/store_browse/presentation/pages/store_detail_page.dart';
import '../../features/store_discover/presentation/pages/store_discover_page.dart';
import '../../features/store_interests/presentation/pages/store_interests_page.dart';
import '../../features/world_cup/presentation/pages/world_cup_match_page.dart';
import '../../features/world_cup/presentation/pages/world_cup_result_page.dart';
import '../../features/world_cup/presentation/world_cup_flow.dart';
import '../../features/store_interests/presentation/viewmodels/store_interests_view_model.dart'
    show StoreInterestTab;
import '../../features/store_home/presentation/pages/store_applicants_page.dart';
import '../../features/store_home/presentation/pages/store_home_page.dart';
import '../../features/trial_compare/presentation/pages/trial_compare_page.dart';
import '../../features/view_report/presentation/pages/view_evidence_page.dart';
import '../../features/view_report/presentation/pages/view_report_page.dart';
import '../../features/trial_compare/presentation/pages/trial_info_page.dart';
import '../../features/store_result/presentation/pages/store_result_page.dart';
import '../../features/store_home/presentation/pages/store_me_page.dart';
import '../../features/store_onboarding/presentation/pages/recruit_terms_page.dart';
import '../../features/store_onboarding/presentation/pages/store_edit_page.dart';
import '../../features/store_onboarding/presentation/pages/store_manual_page.dart';
import '../../features/store_onboarding/presentation/pages/store_links_page.dart';
import '../../features/store_onboarding/presentation/pages/store_naver_search_page.dart';
import '../../features/store_onboarding/presentation/pages/store_page_preview_page.dart';
import '../config/app_config.dart';
import '../config/app_config_provider.dart';
import '../media/media_picker.dart';
import '../ui/cora_coming_soon_page.dart';
import 'app_routes.dart';
import 'cora_transitions.dart';
import 'role_entry.dart';

/// 앱의 라우터. 앱이 떠 있는 동안 하나만 만든다.
///
/// 로그인 상태나 내 정보(역할)가 바뀌면 라우터를 새로 만들지 않고 리다이렉트만 다시 돌린다.
/// 새로 만들면 쌓여 있던 화면과 이동 기록이 모두 사라진다.
final appRouterProvider = Provider<GoRouter>((ref) {
  final config = ref.watch(appConfigProvider);
  // 개발 화면(`/dev/…`)은 운영으로 컴파일하면 상수 false로 막혀 앱 바이너리에서 빠진다.
  final devScreens = kDevScreensCompiledIn && config.isDev;

  // 두 상태 중 무엇이 바뀌어도 리다이렉트를 다시 돌린다. 값은 리다이렉트가 돌 때 그 순간의
  // 것을 읽는다. 로그인 상태가 바뀐 직후에는 내 정보가 아직 옛 사용자의 것일 수 있어서,
  // 알림으로 받은 값을 들고 있으면 한 박자 어긋난다.
  final refresh = _RouterRefresh();
  ref.listen(authViewModelProvider, (_, _) => refresh.notify());
  ref.listen(meViewModelProvider, (_, _) => refresh.notify());
  // 서버가 이용 정지를 알려 오면(403 ACCOUNT_SUSPENDED) 정지 안내 화면으로 보낸다.
  ref.listen(accountSuspendedProvider, (_, _) => refresh.notify());
  // 서버가 지원하는 최소 앱 버전을 알면 알림이 온다. 이 listen이 앱을 켠 직후 서버 설정 읽기를 시작시키기도 한다.
  ref.listen(updateRequirementProvider, (_, _) => refresh.notify());
  // 시작 화면이 설정을 기다리는 동안과 그 기다림이 끝나는 순간에도 리다이렉트를 다시 돌린다.
  ref.listen(startupConfigPendingProvider, (_, _) => refresh.notify());
  // 설정 읽기가 실패해도 다시 읽게 하는 감시를 켠다(앱이 켜져 있는 동안 하나).
  ref.read(serverConfigRecoveryProvider);

  final router = GoRouter(
    initialLocation: AppRoutes.splash,
    refreshListenable: refresh,
    // 소셜 로그인을 마친 브라우저가 앱을 여는 링크(`cora://login-callback?code=…`)다. 코드 교환은
    // supabase_flutter가 링크를 직접 받아 하므로 라우터는 이 링크로 이동하지 않고 그 자리에서 끝낸다.
    // 없는 경로로 보면 `onException`이 첫 화면으로 되돌려 쌓인 화면이 사라진다.
    // 인스타그램 승인을 마친 브라우저가 앱을 여는 링크(`cora://sns-callback?…`)도 같다. 값은 딥링크 구독이 따로 받아
    // 연결 화면에 건넨다.
    onEnter: (context, current, next, router) =>
        _isLoginCallback(next.uri) || _isSnsCallback(next.uri)
        ? const Block.stop()
        : const Allow(),
    redirect: (context, state) => _redirect(
      ref,
      ref.read(authViewModelProvider),
      ref.read(meViewModelProvider),
      state.uri,
      suspended: ref.read(accountSuspendedProvider),
      // 값은 리다이렉트가 돌 때 읽는다. 켜고 끌 때 리다이렉트를 따로 돌리지 않는다: 밀어 연 로그인 화면에서 뒤로 가는
      // 도중에 돌리면 아직 갱신되지 않은 옛 위치를 다시 읽어 방금 닫은 화면을 되살린다. 화면 이동은 부르는 쪽이 한다.
      addingAccount: ref.read(addingAccountProvider),
      devScreens: devScreens,
      updateRequired: ref.read(updateRequirementProvider) != null,
      configPending: ref.read(startupConfigPendingProvider),
    ),
    // 없는 경로(예: 운영 빌드의 /dev/motion)는 오류 화면 대신 첫 화면에서 다시 고른다.
    onException: (context, state, router) => router.go(AppRoutes.splash),
    routes: [
      GoRoute(
        path: AppRoutes.splash,
        pageBuilder: (context, state) =>
            NoTransitionPage(key: state.pageKey, child: const Scaffold()),
      ),
      // 로그인 전후는 제자리에서 바뀐다(fade). E2는 E1 위로 밀려 들어오고 뒤로 가면 E1이다.
      GoRoute(
        path: AppRoutes.login,
        pageBuilder: (context, state) =>
            CoraTransitions.fade(const LoginPage(), key: state.pageKey),
        routes: [
          GoRoute(
            path: 'verify',
            pageBuilder: (context, state) => CoraTransitions.push(
              const PhoneVerifyPage(),
              key: state.pageKey,
            ),
          ),
        ],
      ),
      // 설정(E4). 역할과 상관없이 로그인한 사용자가 연다. 역할 홈 위로 밀려 들어온다.
      GoRoute(
        path: AppRoutes.settings,
        pageBuilder: (context, state) =>
            CoraTransitions.push(const SettingsPage(), key: state.pageKey),
      ),
      // 설정의 휴대폰 번호 바꾸기. 같은 E2 화면을 바꾸기 모드로 연다. 로그인한 사용자만 들어온다
      // (로그아웃 상태면 리다이렉트가 로그인으로 보낸다).
      GoRoute(
        path: AppRoutes.settingsPhone,
        pageBuilder: (context, state) => CoraTransitions.push(
          const PhoneVerifyPage(mode: PhoneVerifyMode.changePhone),
          key: state.pageKey,
        ),
      ),
      // 회원 탈퇴 확인. 설정 위에 밀려 들어온다. 탈퇴하면 세션이 끝나 리다이렉트가 로그인으로 보낸다.
      GoRoute(
        path: AppRoutes.accountDeletion,
        pageBuilder: (context, state) => CoraTransitions.push(
          const AccountDeletionPage(),
          key: state.pageKey,
        ),
      ),
      // 고객센터(E8). 역할과 상관없이 로그인한 사용자가 연다. 설정 위에 밀려 들어온다.
      GoRoute(
        path: AppRoutes.help,
        pageBuilder: (context, state) =>
            CoraTransitions.push(const HelpPage(), key: state.pageKey),
      ),
      // 약관·개인정보 동의. 리다이렉트가 동의 전 사용자를 여기로만 보낸다(역할 선택·홈보다 먼저).
      GoRoute(
        path: AppRoutes.consent,
        pageBuilder: (context, state) =>
            CoraTransitions.fade(const ConsentPage(), key: state.pageKey),
      ),
      GoRoute(
        path: AppRoutes.accountSuspended,
        pageBuilder: (context, state) => CoraTransitions.fade(
          const AccountSuspendedPage(),
          key: state.pageKey,
        ),
      ),
      GoRoute(
        path: AppRoutes.updateRequired,
        pageBuilder: (context, state) => CoraTransitions.fade(
          const UpdateRequiredPage(),
          key: state.pageKey,
        ),
      ),
      GoRoute(
        path: AppRoutes.role,
        pageBuilder: (context, state) =>
            CoraTransitions.fade(const RoleSelectPage(), key: state.pageKey),
      ),
      // 등록 없이 먼저 둘러보기. A1 위로 밀려 들어오고 돌아가면 A1이다.
      GoRoute(
        path: AppRoutes.browse,
        pageBuilder: (context, state) => CoraTransitions.push(
          const PreviewDiscoveryPage(),
          key: state.pageKey,
        ),
      ),
      // 하단 메뉴의 `프로필`(크리에이터)이 여는 메뉴. 보관함, 설정(E4), 역할 다시 고르기, 로그아웃이 있다. 보관함(D5)은 사장님의 `내 가게`도 연다. 두 역할이 함께 쓰는 경로라 역할 홈 밖에 있다.
      GoRoute(
        path: AppRoutes.profile,
        pageBuilder: (context, state) =>
            CoraTransitions.push(const ProfileMenuPage(), key: state.pageKey),
      ),
      GoRoute(
        path: AppRoutes.keep,
        pageBuilder: (context, state) =>
            CoraTransitions.push(const KeepListPage(), key: state.pageKey),
      ),
      // 회고(15). 가게 협업이 쓴다(협업 화면의 `회고 남기기`·`회고 고치기`가 연다).
      GoRoute(
        path: AppRoutes.collaborationRetrospectivePattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          RetrospectivePage(collaborationId: state.pathParameters['id']!),
          key: state.pageKey,
        ),
      ),
      // 이상형 월드컵(G3)의 대결과 결과. 저장함이 판 정보를 `extra`로 넘겨 연다. 정보 없이 열리면(앱을 다시 켠 뒤 등)
      // 첫 화면으로 보낸다.
      GoRoute(
        path: AppRoutes.worldCupMatch,
        redirect: (context, state) =>
            state.extra is WorldCupMatchArgs ? null : AppRoutes.splash,
        pageBuilder: (context, state) => CoraTransitions.push(
          WorldCupMatchPage(args: state.extra! as WorldCupMatchArgs),
          key: state.pageKey,
        ),
      ),
      GoRoute(
        path: AppRoutes.worldCupResult,
        redirect: (context, state) =>
            state.extra is WorldCupResultArgs ? null : AppRoutes.splash,
        pageBuilder: (context, state) => CoraTransitions.push(
          WorldCupResultPage(args: state.extra! as WorldCupResultArgs),
          key: state.pageKey,
        ),
      ),
      // 대화 목록. 세 역할의 하단 메뉴 `대화`가 제자리에서 연다.
      GoRoute(
        path: AppRoutes.chats,
        pageBuilder: (context, state) =>
            _entryPage(state, const ConversationListPage()),
      ),
      // 대화방(D3).
      GoRoute(
        path: AppRoutes.chatPattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          ChatThreadPage(
            conversationId: state.pathParameters['id']!,
            // 보관함의 `재협업 메시지 만들기`가 인사 글을 `extra`로 넘긴다. 입력란에 넣을 뿐 보내지 않는다.
            prefill: state.extra is String ? state.extra! as String : null,
          ),
          key: state.pageKey,
        ),
      ),
      // 가게 사장님 흐름.
      GoRoute(
        path: AppRoutes.store,
        pageBuilder: (context, state) =>
            _entryPage(state, const StoreHomePage()),
      ),
      GoRoute(
        path: AppRoutes.storeOnboardingSearch,
        pageBuilder: (context, state) =>
            _entryPage(state, const StoreNaverSearchPage()),
      ),
      GoRoute(
        path: AppRoutes.storeOnboardingLinks,
        pageBuilder: (context, state) =>
            _entryPage(state, const StoreLinksPage()),
      ),
      GoRoute(
        path: AppRoutes.storeOnboardingPage,
        pageBuilder: (context, state) =>
            _entryPage(state, const StorePagePreviewPage()),
      ),
      GoRoute(
        path: AppRoutes.storeOnboardingEdit,
        pageBuilder: (context, state) => CoraTransitions.sheet(
          StoreEditPage(
            args: state.extra is StoreEditArgs
                ? state.extra! as StoreEditArgs
                : const StoreEditArgs(),
          ),
          key: state.pageKey,
        ),
      ),
      GoRoute(
        path: AppRoutes.storeOnboardingManual,
        pageBuilder: (context, state) => CoraTransitions.push(
          StoreManualPage(
            args: state.extra is StoreManualArgs
                ? state.extra! as StoreManualArgs
                : const StoreManualArgs(),
          ),
          key: state.pageKey,
        ),
      ),
      GoRoute(
        path: AppRoutes.storeOnboardingTerms,
        pageBuilder: (context, state) =>
            _entryPage(state, const RecruitTermsPage()),
      ),
      GoRoute(
        path: AppRoutes.storePage,
        pageBuilder: (context, state) => CoraTransitions.push(
          const StorePagePreviewPage(onboarding: false),
          key: state.pageKey,
        ),
      ),
      GoRoute(
        path: AppRoutes.storeMe,
        pageBuilder: (context, state) =>
            CoraTransitions.push(const StoreMePage(), key: state.pageKey),
      ),
      // 체험단 계약 정보 입력. 내 가게와 홈의 안내 줄이 연다.
      GoRoute(
        path: AppRoutes.storeTrialInfo,
        pageBuilder: (context, state) =>
            CoraTransitions.push(const TrialInfoPage(), key: state.pageKey),
      ),
      // 지난 3개월 비교(G3). 사장님 홈 위로 밀려 들어온다.
      GoRoute(
        path: AppRoutes.storeTrialCompare,
        pageBuilder: (context, state) =>
            CoraTransitions.push(const TrialComparePage(), key: state.pageKey),
      ),
      // 사장님의 전체 둘러보기(G1). 하단 메뉴의 `찾기`가 연다.
      GoRoute(
        path: AppRoutes.storeDiscover,
        pageBuilder: (context, state) =>
            CoraTransitions.push(const StoreDiscoverPage(), key: state.pageKey),
      ),
      // 사장님의 저장함(G2). 둘러보기 머리의 북마크와 알림이 연다. `?tab=saved|sent|offers`가 처음 탭이다.
      GoRoute(
        path: AppRoutes.storeInterests,
        pageBuilder: (context, state) => CoraTransitions.push(
          StoreInterestsPage(
            initialTab: StoreInterestTab.fromQuery(
              state.uri.queryParameters[AppRoutes.tabParam],
            ),
          ),
          key: state.pageKey,
        ),
      ),
      GoRoute(
        path: AppRoutes.storeCreatorPattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          CreatorPublicProfilePage(creatorId: state.pathParameters['id']!),
          key: state.pageKey,
        ),
      ),
      // 크리에이터의 대표 게시물 크게 보기(B5). 프로필 위에 제자리에서 나타난다. `?index=`가 처음 칸이다.
      GoRoute(
        path: AppRoutes.storeCreatorReelsPattern,
        pageBuilder: (context, state) => CoraTransitions.fade(
          CreatorReelsPage(
            creatorId: state.pathParameters['id']!,
            initialIndex:
                int.tryParse(
                  state.uri.queryParameters[AppRoutes.reelIndexParam] ?? '',
                ) ??
                0,
          ),
          key: state.pageKey,
        ),
      ),
      GoRoute(
        path: '/store/offers/new/:creatorId',
        pageBuilder: (context, state) => CoraTransitions.push(
          SendOfferPage(
            creatorId: state.pathParameters['creatorId']!,
            // G1·G2가 받는 사람(지원자가 아닐 수 있다)과 지난 조건을 넘긴다.
            args: state.extra is SendOfferArgs
                ? state.extra! as SendOfferArgs
                : const SendOfferArgs(),
          ),
          key: state.pageKey,
        ),
      ),
      // 제안함(F3)과 제안 상세. 사장님 홈 위로 밀려 들어온다.
      GoRoute(
        path: AppRoutes.storeProposals,
        pageBuilder: (context, state) => CoraTransitions.push(
          const ProposalsPage(party: ProposalParty.store),
          key: state.pageKey,
        ),
      ),
      // 빠른 입찰(B4)과 주간 예산. 제안함 위로 밀려 들어온다.
      GoRoute(
        path: AppRoutes.storeBids,
        pageBuilder: (context, state) => CoraTransitions.push(
          BidDeckPage(
            first: state.uri.queryParameters[AppRoutes.bidFirstParam],
          ),
          key: state.pageKey,
        ),
      ),
      GoRoute(
        path: AppRoutes.storeBidBudget,
        pageBuilder: (context, state) =>
            CoraTransitions.push(const BidBudgetPage(), key: state.pageKey),
      ),
      // 입찰 결과(B7). 빠른 입찰 위로 밀려 들어온다.
      GoRoute(
        path: AppRoutes.storeBidResults,
        pageBuilder: (context, state) =>
            CoraTransitions.push(const BidResultsPage(), key: state.pageKey),
      ),
      GoRoute(
        path: AppRoutes.storeProposalPattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          ProposalDetailPage(
            offerId: state.pathParameters['offerId']!,
            party: ProposalParty.store,
          ),
          key: state.pageKey,
        ),
      ),
      GoRoute(
        path: AppRoutes.storePayPattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          StorePaymentPage(
            collaborationId: state.pathParameters['collaborationId']!,
          ),
          key: state.pageKey,
        ),
      ),
      // 지원자 목록. 홈의 `지원자 보기`와 지원 알림이 연다. 홈 위로 밀려 들어온다.
      GoRoute(
        path: AppRoutes.storeApplicants,
        pageBuilder: (context, state) => CoraTransitions.push(
          const StoreApplicantsPage(),
          key: state.pageKey,
        ),
      ),
      GoRoute(
        path: AppRoutes.storeResultPattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          StoreResultPage(
            collaborationId: state.pathParameters['collaborationId']!,
          ),
          key: state.pageKey,
        ),
      ),
      GoRoute(
        path: AppRoutes.storeViewReportPattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          ViewReportPage(
            collaborationId: state.pathParameters['collaborationId']!,
            viewer: ViewReportViewer.owner,
          ),
          key: state.pageKey,
        ),
      ),
      GoRoute(
        path: AppRoutes.storeCollaborationPattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          StoreCollaborationPage(
            collaborationId: state.pathParameters['collaborationId']!,
          ),
          key: state.pageKey,
        ),
      ),
      GoRoute(
        path: '/store/coming-soon/:title',
        pageBuilder: (context, state) => _entryPage(
          state,
          CoraComingSoonPage(title: state.pathParameters['title']!),
        ),
      ),
      // 알림함(E3). 역할 홈 위로 밀려 들어온다.
      GoRoute(
        path: NotificationRoutes.notifications,
        pageBuilder: (context, state) =>
            CoraTransitions.push(const NotificationsPage(), key: state.pageKey),
      ),
      // 알림 설정(E5). 알림함의 설정 아이콘과 설정(E4)의 `알림` 줄이 연다.
      GoRoute(
        path: NotificationRoutes.settings,
        pageBuilder: (context, state) => CoraTransitions.push(
          const NotificationSettingsPage(),
          key: state.pageKey,
        ),
      ),
      // 크리에이터 흐름. 홈은 발견(08)이다.
      GoRoute(
        path: AppRoutes.creator,
        pageBuilder: (context, state) =>
            _entryPage(state, const CreatorDiscoveryPage()),
      ),
      GoRoute(
        path: AppRoutes.creatorProfileSetup,
        pageBuilder: (context, state) {
          // 고치기는 앱 안에서 밀려 들어오고, 만들기는 진입 경로로도 열려 제자리에서 나타날 수 있다.
          final editing = state.uri.queryParameters[AppRoutes.editParam] == '1';
          return editing
              ? CoraTransitions.push(
                  const CreatorProfileSetupPage(editing: true),
                  key: state.pageKey,
                )
              : _entryPage(state, const CreatorProfileSetupPage());
        },
      ),
      // 프로필 수정(E6). 앱 안에서 `push`로만 열린다.
      GoRoute(
        path: AppRoutes.creatorProfileEditor,
        pageBuilder: (context, state) =>
            CoraTransitions.push(const EditProfilePage(), key: state.pageKey),
      ),
      // 협업 원칙(09). 프로필 설정이 끝나면 제자리에서 이어지고, 앱 안에서 `push`로 열면 밀려 들어온다.
      GoRoute(
        path: AppRoutes.creatorPrinciples,
        pageBuilder: (context, state) => _entryPage(
          state,
          PrinciplesPage(stacked: state.extra == AppRoutes.stacked),
        ),
      ),
      GoRoute(
        path: '/creator/stores/:id',
        pageBuilder: (context, state) => CoraTransitions.push(
          StoreDetailPage(storeId: state.pathParameters['id']!),
          key: state.pageKey,
        ),
      ),
      // F6 내 방식으로 제안. D2가 쓴 한 줄을 `extra`로 넘긴다.
      GoRoute(
        path: AppRoutes.creatorStoreProposalPattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          CounterProposalPage(
            storeId: state.pathParameters['id']!,
            pitch: state.extra is String ? state.extra! as String : '',
          ),
          key: state.pageKey,
        ),
      ),
      // 크리에이터의 저장함(03). 하단 메뉴의 `관심` 탭이라 제자리에서 바뀐다.
      GoRoute(
        path: AppRoutes.creatorInterests,
        pageBuilder: (context, state) => _entryPage(
          state,
          InterestsPage(
            initialTab: InterestTab.fromQuery(
              state.uri.queryParameters[AppRoutes.tabParam],
            ),
          ),
        ),
      ),
      // 하단 메뉴의 `협업` 탭이라 제자리에서 바뀐다. 가게 상세에서 `오퍼 보기`로 열 때만 밀려 들어온다.
      GoRoute(
        path: AppRoutes.creatorOffers,
        pageBuilder: (context, state) =>
            _entryPage(state, const ReceivedOffersPage()),
      ),
      // 크리에이터의 제안함(F3)과 제안 상세. 받은 오퍼 위로 밀려 들어온다.
      GoRoute(
        path: AppRoutes.creatorProposals,
        pageBuilder: (context, state) => CoraTransitions.push(
          const ProposalsPage(party: ProposalParty.creator),
          key: state.pageKey,
        ),
      ),
      GoRoute(
        path: AppRoutes.creatorProposalPattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          ProposalDetailPage(
            offerId: state.pathParameters['offerId']!,
            party: ProposalParty.creator,
          ),
          key: state.pageKey,
        ),
      ),
      GoRoute(
        path: AppRoutes.creatorCollaborationPattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          CollaborationPage(collaborationId: state.pathParameters['id']!),
          key: state.pageKey,
        ),
      ),
      GoRoute(
        path: '${AppRoutes.creatorCollaborationPattern}/submit',
        pageBuilder: (context, state) => CoraTransitions.push(
          SubmitLinkPage(collaborationId: state.pathParameters['id']!),
          key: state.pageKey,
        ),
      ),
      GoRoute(
        path: '${AppRoutes.creatorCollaborationPattern}/report',
        pageBuilder: (context, state) => CoraTransitions.push(
          ViewReportPage(
            collaborationId: state.pathParameters['id']!,
            viewer: ViewReportViewer.creator,
          ),
          key: state.pageKey,
        ),
      ),
      GoRoute(
        path: '${AppRoutes.creatorCollaborationPattern}/evidence',
        pageBuilder: (context, state) => CoraTransitions.push(
          ViewEvidencePage(collaborationId: state.pathParameters['id']!),
          key: state.pageKey,
        ),
      ),
      GoRoute(
        path: '${AppRoutes.creatorCollaborationPattern}/voucher',
        pageBuilder: (context, state) => CoraTransitions.push(
          VoucherPage(collaborationId: state.pathParameters['id']!),
          key: state.pageKey,
        ),
      ),
      // 정산(E7). 알림함의 정산 줄과 설정(E4)의 `정산 계좌와 내역` 줄이 연다.
      GoRoute(
        path: NotificationRoutes.wallet,
        pageBuilder: (context, state) =>
            CoraTransitions.push(const WalletPage(), key: state.pageKey),
      ),
      GoRoute(
        path: AppRoutes.creatorPayoutAccount,
        pageBuilder: (context, state) =>
            CoraTransitions.push(const PayoutAccountPage(), key: state.pageKey),
      ),
      GoRoute(
        path: AppRoutes.creatorInstagram,
        pageBuilder: (context, state) => CoraTransitions.push(
          const InstagramConnectPage(),
          key: state.pageKey,
        ),
      ),
      // 대표 게시물(G6). 바뀐 것이 있으면 화면의 PopScope(canPop: false)가 iOS 가장자리 밀기를 스스로 막고
      // (`Route.popGestureEnabled`), 바뀐 것이 없으면 밀어서 나갈 수 있다. 그래서 밀기를 따로 끄지 않는다.
      GoRoute(
        path: AppRoutes.creatorFeaturedPosts,
        pageBuilder: (context, state) =>
            CoraTransitions.push(const FeaturedPostsPage(), key: state.pageKey),
      ),
      GoRoute(
        path: AppRoutes.creatorFeaturedPostsPick,
        pageBuilder: (context, state) => CoraTransitions.push(
          InstagramPickPage(replace: state.extra == true),
          key: state.pageKey,
        ),
      ),
      // 고른 사진·영상 없이는 열 수 없다(`PickedMedia`를 `extra`로 받는다).
      GoRoute(
        path: AppRoutes.creatorFeaturedPostsCompose,
        redirect: (context, state) =>
            state.extra is PickedMedia ? null : AppRoutes.creatorFeaturedPosts,
        pageBuilder: (context, state) => CoraTransitions.push(
          FeaturedPostComposePage(media: state.extra! as PickedMedia),
          key: state.pageKey,
        ),
      ),
      // 블로그 본인 확인(설계 5-2.3). 남은 칸 수(`int`) 없이는 열 수 없다(대표 게시물 화면에서만 들어온다).
      GoRoute(
        path: AppRoutes.creatorBlogVerify,
        redirect: (context, state) =>
            state.extra is int ? null : AppRoutes.creatorFeaturedPosts,
        pageBuilder: (context, state) => CoraTransitions.push(
          BlogVerifyPage(slots: state.extra! as int),
          key: state.pageKey,
        ),
      ),
      // 블로그에서 가져오기(설계 5-2.8). 남은 칸 수(`int`) 없이는 열 수 없다(대표 게시물·본인 확인 화면에서만 들어온다).
      // 닫힐 때 가져온 결과(`BlogPhotoImport`)를 돌려준다.
      GoRoute(
        path: AppRoutes.creatorBlogPick,
        redirect: (context, state) =>
            state.extra is int ? null : AppRoutes.creatorFeaturedPosts,
        pageBuilder: (context, state) => CoraTransitions.push(
          BlogPickPage(slots: state.extra! as int),
          key: state.pageKey,
        ),
      ),
      GoRoute(
        path: '/creator/coming-soon/:title',
        pageBuilder: (context, state) => _entryPage(
          state,
          CoraComingSoonPage(title: state.pathParameters['title']!),
        ),
      ),
      if (kDevScreensCompiledIn && config.isDev)
        GoRoute(
          path: AppRoutes.devMotion,
          pageBuilder: (context, state) => CoraTransitions.push(
            const MotionGalleryPage(),
            key: state.pageKey,
          ),
        ),
      // 가짜 인스타그램 연결 화면도 개발 환경에서만 있다(서버가 가짜 어댑터일 때 아이디를 직접 입력한다).
      if (kDevScreensCompiledIn && config.isDev)
        GoRoute(
          path: AppRoutes.devFakeInstagram,
          pageBuilder: (context, state) => CoraTransitions.push(
            const FakeInstagramConnectPage(),
            key: state.pageKey,
          ),
        ),
      // 가짜 결제창은 서버가 가짜 PG일 때(개발)만 쓴다. 운영 빌드에는 라우트도 코드도 없다.
      if (kDevScreensCompiledIn && config.isDev)
        GoRoute(
          path: AppRoutes.devFakeCheckout,
          pageBuilder: (context, state) => CoraTransitions.push(
            FakeCheckoutPage(
              paymentId: state.uri.queryParameters['paymentId'] ?? '',
              amount: int.tryParse(state.uri.queryParameters['amount'] ?? ''),
            ),
            key: state.pageKey,
          ),
        ),
    ],
  );

  ref.onDispose(() {
    router.dispose();
    refresh.dispose();
  });
  return router;
});

/// 진입 경로로도 쓰이는 화면의 전환. 역할을 고른 직후(`?from=roleSelect`)이거나 앱 안에서
/// `push`로 연 경우(`stacked`)에만 밀려 들어오고, 로그인 직후나 앱을 다시 켰을 때는 제자리에서
/// 나타난다.
Page<void> _entryPage(GoRouterState state, Widget child) {
  final pushed =
      state.uri.queryParameters[AppRoutes.fromParam] ==
          AppRoutes.fromRoleSelect ||
      state.extra == AppRoutes.stacked;
  return pushed
      ? CoraTransitions.push(child, key: state.pageKey)
      : CoraTransitions.fade(child, key: state.pageKey);
}

/// 리다이렉트를 다시 돌리라고 알리기만 하는 신호.
class _RouterRefresh extends ChangeNotifier {
  void notify() => notifyListeners();
}

/// 로그인 상태와 내 정보(역할)에 따른 이동 규칙.
///
/// - 앱 버전이 서버가 지원하는 최소 버전보다 낮으면(`updateRequired`) 무엇보다 먼저 `/update-required`에만 머문다.
///   로그인·동의·탈퇴·개발 화면 규칙보다 앞이다(낡은 앱은 서버와 맞지 않아 어느 화면도 믿을 수 없다).
///   설정이 아직 오지 않았으면 시작 화면에서 최대 3초 기다린다(`startupConfigPendingProvider`). 지나면 설정 없이 지나가고,
///   설정을 못 읽어도 다시 읽는다(`serverConfigRecoveryProvider`).
///   반대로 낮지 않은데 이 경로에 있으면(설정이 바뀌었거나 읽는 중 잘못 열렸을 때) 첫 화면으로 보내 아래 규칙대로 가게 한다.
/// - 로그인했는데 서버가 이용 정지(403 `ACCOUNT_SUSPENDED`)를 알려 왔으면 `/account-suspended`에만 머문다(동의·역할·홈보다 먼저).
///   정지된 계정은 서버가 모든 요청을 막으므로 내 정보를 불러오지 못해 역할 화면의 오류로 가는 것도 이 규칙이 먼저 막는다.
///   반대로 정지가 아닌데 이 경로에 있으면(로그아웃·다른 계정) 첫 화면으로 보내 아래 규칙대로 가게 한다.
/// - 로그인한 채로 `다른 계정으로 로그인`을 연 동안(`addingAccountProvider`)은 로그인 화면(`/login`, `/login/verify`)에 머문다.
///   새 계정으로 로그인해 사용자가 바뀌면 그 표시가 꺼지고 아래 규칙이 그 계정의 첫 화면으로 보낸다.
/// - 첫 세션 값을 받기 전(앱을 켠 직후 한 프레임)에는 빈 첫 화면에 머문다. 여기서 로그인
///   화면을 먼저 띄우면 저장된 세션이 있는 사람에게 로그인 화면이 깜빡인다.
/// - 세션이 없으면 로그인(`/login`, `/login/verify`) 말고는 어디서든 `/login`.
/// - 세션이 있고 내 정보를 불러오는 중이면 빈 첫 화면에서 기다린다. 역할을 알기 전에
///   역할 선택이나 홈을 먼저 띄우면 잘못된 화면이 깜빡인다.
/// - 동의가 필요하면(`consentRequired`) 역할이 있든 없든 `/consent`에만 머문다(회원 탈퇴 확인 `/settings/withdraw`만 예외).
///   동의가 끝나면 아래 규칙대로 간다.
/// - 내 정보를 불러오지 못하면 `/role`로 보낸다. 거기서 오류와 "다시 시도"를 보여 준다.
/// - 역할이 없으면 `/role`. 다만 `/browse`(등록 없이 먼저 둘러보기)와 회원 탈퇴 확인 `/settings/withdraw`는 역할이 없는
///   사용자가 머문다.
///   `/role`은 역할이 있어도 열린다(홈의 "역할 다시 고르기").
/// - 역할이 있으면 진입 경로([RoleEntryResolver])로 보낸다. 로그인 화면·첫 화면·자기 역할의
///   홈·다른 역할의 화면을 열었을 때다. 이미 그 안쪽 화면에 있으면 그대로 둔다.
/// - 지운 브랜드 화면(`/brand/…`) 같은 없는 경로는 여기서 고르지 않는다. 맞는 라우트가 없으면 `onException`이
///   첫 화면으로 보내고, 첫 화면에서 위 규칙대로 자기 진입 경로로 간다.
/// - 개발 환경의 `/dev/…`는 로그인과 상관없이 연다(E1의 로고를 길게 눌러 모션 갤러리로 들어간다).
Future<String?> _redirect(
  Ref ref,
  AsyncValue<AuthSession?> auth,
  AsyncValue<Me?> me,
  Uri uri, {
  required bool suspended,
  required bool addingAccount,
  required bool devScreens,
  required bool updateRequired,
  required bool configPending,
}) async {
  final path = uri.path;
  if (updateRequired) {
    return path == AppRoutes.updateRequired ? null : AppRoutes.updateRequired;
  }
  if (path == AppRoutes.updateRequired) return AppRoutes.splash;
  // 앱을 켠 직후 서버 설정이 오기를 짧게 기다린다(시간이 지나면 설정 없이 지나간다). 시작 화면에서만 기다리고,
  // 이미 다른 화면에 있는 사용자를 시작 화면으로 되돌리지 않는다.
  if (configPending && path == AppRoutes.splash) return null;
  if (devScreens && path.startsWith(AppRoutes.devPrefix)) return null;
  if (!auth.hasValue && !auth.hasError) {
    return path == AppRoutes.splash ? null : AppRoutes.splash;
  }
  final signedIn = auth.value != null;
  final onLoginScreen =
      path == AppRoutes.login || path == AppRoutes.loginVerify;
  if (!signedIn) return onLoginScreen ? null : AppRoutes.login;

  if (suspended) {
    return path == AppRoutes.accountSuspended
        ? null
        : AppRoutes.accountSuspended;
  }
  if (path == AppRoutes.accountSuspended) return AppRoutes.splash;
  // 로그인한 채로 `다른 계정으로 로그인`을 여는 동안은 로그인 화면에 머문다. 새 계정으로 로그인하면 사용자가 바뀌어
  // 이 표시가 꺼지고, 아래 규칙이 그 계정의 첫 화면으로 보낸다.
  if (addingAccount && onLoginScreen) return null;

  // 불러오는 중에는 이전 값(옛 사용자나 이전 오류)이 남아 있을 수 있어서 isLoading을 먼저 본다.
  if (me.isLoading) return path == AppRoutes.splash ? null : AppRoutes.splash;
  if (me.hasError) return path == AppRoutes.role ? null : AppRoutes.role;
  final profile = me.value;
  // 로그인한 직후 내 정보가 아직 로그아웃 때의 null이면 불러오기가 시작되기 전이다.
  if (profile == null) {
    return path == AppRoutes.splash ? null : AppRoutes.splash;
  }

  // 서버는 동의 전에 기능 요청을 403으로 막는다. 화면도 동의 화면에만 머물게 해서 막힌 요청이 나가지 않게 한다.
  // 탈퇴 확인 화면(`/settings/withdraw`)만 예외다. 동의하지 않은 사용자도 탈퇴할 수 있어야 하고(공통 모델 20장), 서버의
  // `DELETE /me`도 동의 없이 열려 있다. 경로 전체가 같을 때만 열어서(`startsWith`가 아니다) `/settings` 같은 다른 길은 막힌다.
  if (profile.consentRequired) {
    return path == AppRoutes.consent || path == AppRoutes.accountDeletion
        ? null
        : AppRoutes.consent;
  }

  final role = profile.role;
  if (role == null) {
    return path == AppRoutes.role ||
            path == AppRoutes.browse ||
            path == AppRoutes.accountDeletion
        ? null
        : AppRoutes.role;
  }
  final owner = roleOwningPath(path);
  // 둘러보기는 역할이 없는 사용자의 길이라서 역할이 있으면 자기 첫 화면으로 보낸다.
  final needsEntry =
      onLoginScreen ||
      path == AppRoutes.splash ||
      path == AppRoutes.consent ||
      path == AppRoutes.browse ||
      path == roleHomePath(role) ||
      (owner != null && owner != role);
  if (!needsEntry) return null;

  final String target;
  try {
    target = await ref.read(roleEntryResolverProvider)(ref, role);
  } catch (_) {
    // 진입 경로를 알 수 없으면(조회 실패) 빈 화면에 갇히지 않게 역할 화면으로 보낸다.
    return AppRoutes.role;
  }
  if (target == path) return null;
  // 역할을 고른 직후라는 표시는 리다이렉트 너머로 이어 준다(전환을 고르는 데 쓴다).
  return uri.queryParameters[AppRoutes.fromParam] == AppRoutes.fromRoleSelect
      ? AppRoutes.withFromRoleSelect(target)
      : target;
}

/// 소셜 로그인 콜백 링크인가(`cora://login-callback`, 뒤에 경로나 쿼리가 붙어도 같다).
/// 앱이 받는 주소의 호스트가 `login-callback`이고 스킴이 `cora`다.
bool _isLoginCallback(Uri uri) =>
    uri.scheme == 'cora' && uri.host == 'login-callback';

/// 인스타그램 연결 콜백 링크인가(`cora://sns-callback`). 로그인 콜백처럼 라우터가 이동하지 않는다.
bool _isSnsCallback(Uri uri) =>
    uri.scheme == 'cora' && uri.host == 'sns-callback';
