import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../features/auth/domain/auth_session.dart';
import '../../features/auth/presentation/pages/login_page.dart';
import '../../features/auth/presentation/pages/phone_verify_page.dart';
import '../../features/auth/presentation/viewmodels/auth_view_model.dart';
import '../../features/blog_import/presentation/pages/blog_pick_page.dart';
import '../../features/blog_import/presentation/pages/blog_verify_page.dart';
import '../../features/brand_onboarding/presentation/pages/brand_profile_setup_page.dart';
import '../../features/brand_onboarding/presentation/pages/campaign_form_page.dart';
import '../../features/chat/presentation/pages/chat_thread_page.dart';
import '../../features/chat/presentation/pages/conversation_list_page.dart';
import '../../features/chat/presentation/pages/message_request_page.dart';
import '../../features/collaboration/presentation/pages/collaboration_page.dart';
import '../../features/creator_public_profile/presentation/pages/creator_public_profile_page.dart';
import '../../features/collaboration/presentation/pages/store_collaboration_page.dart';
import '../../features/collaboration/presentation/pages/submit_link_page.dart';
import '../../features/collaboration/presentation/pages/voucher_page.dart';
import '../../features/creator_profile/presentation/pages/creator_profile_setup_page.dart';
import '../../features/dev/presentation/pages/motion_gallery_page.dart';
import '../../features/discovery/domain/discovery_card.dart';
import '../../features/discovery/presentation/pages/brand_discovery_page.dart';
import '../../features/discovery/presentation/pages/campaign_detail_page.dart';
import '../../features/discovery/presentation/pages/creator_discovery_page.dart';
import '../../features/interests/presentation/pages/compare_page.dart';
import '../../features/keep/presentation/pages/keep_list_page.dart';
import '../../features/keep/presentation/pages/profile_menu_page.dart';
import '../../features/retrospective/presentation/pages/retrospective_page.dart';
import '../../features/negotiation/presentation/pages/agreement_page.dart';
import '../../features/negotiation/presentation/pages/brand_progress_page.dart';
import '../../features/negotiation/presentation/pages/contract_page.dart';
import '../../features/negotiation/presentation/pages/collaboration_hub_page.dart';
import '../../features/negotiation/presentation/pages/draft_terms_page.dart';
import '../../features/negotiation/presentation/pages/terms_proposal_page.dart';
import '../../features/production/presentation/draft_arrival.dart';
import '../../features/production/presentation/pages/draft_review_page.dart';
import '../../features/production/presentation/pages/draft_upload_page.dart';
import '../../features/production/presentation/pages/production_guide_page.dart';
import '../../features/interests/presentation/pages/interests_page.dart';
import '../../features/interests/presentation/viewmodels/interests_view_model.dart'
    show InterestTab;
import '../../features/discovery/presentation/pages/creator_card_detail_page.dart';
import '../../features/discovery/presentation/pages/preview_discovery_page.dart';
import '../../features/notification_settings/presentation/pages/notification_settings_page.dart';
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
import '../../features/received_proposals/presentation/pages/received_proposal_page.dart';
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
import '../../features/store_onboarding/presentation/pages/content_drafts_page.dart';
import '../../features/store_onboarding/presentation/pages/recruit_terms_page.dart';
import '../../features/store_onboarding/presentation/pages/store_edit_page.dart';
import '../../features/store_onboarding/presentation/pages/store_manual_page.dart';
import '../../features/store_onboarding/presentation/pages/store_links_page.dart';
import '../../features/store_onboarding/presentation/pages/store_naver_search_page.dart';
import '../../features/store_onboarding/presentation/pages/store_page_preview_page.dart';
import '../config/app_config.dart';
import '../config/app_config_provider.dart';
import '../media/photo_picker.dart';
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

  final router = GoRouter(
    initialLocation: AppRoutes.splash,
    refreshListenable: refresh,
    redirect: (context, state) => _redirect(
      ref,
      ref.read(authViewModelProvider),
      ref.read(meViewModelProvider),
      state.uri,
      devScreens: devScreens,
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
      // 브랜드 흐름. 홈은 발견(01)이고, 프로필이 없으면 프로필 만들기, 진행 중인 캠페인이 없으면
      // 캠페인 만들기가 진입 경로다(`brandEntryPath`).
      GoRoute(
        path: AppRoutes.brand,
        pageBuilder: (context, state) =>
            _entryPage(state, const BrandDiscoveryPage()),
      ),
      GoRoute(
        path: AppRoutes.brandProfileSetup,
        pageBuilder: (context, state) =>
            _entryPage(state, const BrandProfileSetupPage()),
      ),
      GoRoute(
        path: AppRoutes.brandCampaignNew,
        pageBuilder: (context, state) =>
            _entryPage(state, const CampaignFormPage()),
      ),
      GoRoute(
        path: AppRoutes.brandCampaignEdit,
        pageBuilder: (context, state) => CoraTransitions.push(
          const CampaignFormPage(editing: true),
          key: state.pageKey,
        ),
      ),
      // 크리에이터 상세(임시). 01의 카드를 누르면 사진이 이어지며 열린다. 카드는 `extra`로 받는다.
      GoRoute(
        path: AppRoutes.brandCreatorPattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          CreatorCardDetailPage(
            creatorId: state.pathParameters['id']!,
            card: state.extra is CreatorCard
                ? state.extra! as CreatorCard
                : null,
          ),
          key: state.pageKey,
        ),
      ),
      // 하단 메뉴의 `프로필`(브랜드·크리에이터)은 계정·설정 계획이 만든다. 그때까지 보관함과 역할 다시 고르기,
      // 로그아웃이 있는 메뉴다. 보관함(D5)은 사장님의 `내 가게`도 연다. 두 역할이 함께 쓰는 경로라 역할 홈 밖에 있다.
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
      // 회고(15). 가게 협업과 브랜드 협업이 함께 쓴다(협업 화면의 `회고 남기기`·`회고 고치기`가 연다).
      GoRoute(
        path: AppRoutes.collaborationRetrospectivePattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          RetrospectivePage(collaborationId: state.pathParameters['id']!),
          key: state.pageKey,
        ),
      ),
      // 관심·보류(03)와 서로 관심(05, `?match=`로 시트를 연다). 하단 메뉴의 `관심` 탭이라 제자리에서 바뀐다.
      GoRoute(
        path: AppRoutes.brandInterests,
        pageBuilder: (context, state) => _entryPage(
          state,
          InterestsPage(
            isBrand: true,
            initialTab: InterestTab.fromQuery(
              state.uri.queryParameters[AppRoutes.tabParam],
            ),
            matchId: state.uri.queryParameters[AppRoutes.matchParam],
          ),
        ),
      ),
      // 후보 비교(04). 03에서 고른 두 크리에이터 `a`·`b`를 견준다.
      GoRoute(
        path: AppRoutes.brandComparePattern,
        redirect: (context, state) {
          final q = state.uri.queryParameters;
          final a = q['a'];
          final b = q['b'];
          return a == null || a.isEmpty || b == null || b.isEmpty || a == b
              ? AppRoutes.brandInterests
              : null;
        },
        pageBuilder: (context, state) => CoraTransitions.push(
          ComparePage(
            a: state.uri.queryParameters['a']!,
            b: state.uri.queryParameters['b']!,
          ),
          key: state.pageKey,
        ),
      ),
      // 조건 협의(06). 브랜드와 크리에이터가 함께 쓴다(알림과 05, 07이 연다). 07에서 열면 `extra`로 알려 준다.
      GoRoute(
        path: AppRoutes.collaborationTermsPattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          DraftTermsPage(
            collaborationId: state.pathParameters['id']!,
            fromProgress: state.extra == AppRoutes.fromProgress,
          ),
          key: state.pageKey,
        ),
      ),
      // 진행 단계(07). 브랜드와 크리에이터가 함께 쓴다(06의 수락, 알림, 협업 목록이 연다).
      GoRoute(
        path: AppRoutes.collaborationProgressPattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          BrandProgressPage(collaborationId: state.pathParameters['id']!),
          key: state.pageKey,
        ),
      ),
      // 기획 가이드(13). 브랜드와 크리에이터가 함께 쓴다(07과 알림이 연다).
      GoRoute(
        path: AppRoutes.collaborationGuidePattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          ProductionGuidePage(collaborationId: state.pathParameters['id']!),
          key: state.pageKey,
        ),
      ),
      // 초안 검토(14): 협업의 최신 판본(초안이 없으면 빈 상태). 올리기를 마친 뒤에는 `extra`로 도착 안내가 온다.
      GoRoute(
        path: AppRoutes.collaborationDraftsPattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          DraftReviewPage(
            collaborationId: state.pathParameters['id']!,
            arrival: state.extra is DraftArrival
                ? state.extra! as DraftArrival
                : null,
          ),
          key: state.pageKey,
        ),
      ),
      // 초안 올리기. 판본 id 라우트보다 먼저 있어야 한다.
      GoRoute(
        path: AppRoutes.collaborationDraftUploadPattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          DraftUploadPage(collaborationId: state.pathParameters['id']!),
          key: state.pageKey,
        ),
      ),
      // 초안 검토(14)의 한 판본.
      GoRoute(
        path: AppRoutes.collaborationDraftPattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          DraftReviewPage(
            collaborationId: state.pathParameters['id']!,
            draftId: state.pathParameters['draftId']!,
          ),
          key: state.pageKey,
        ),
      ),
      // 알림이 여는 초안 검토(14): 판본 id만으로.
      GoRoute(
        path: AppRoutes.draftReviewPattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          DraftReviewPage(draftId: state.pathParameters['draftId']!),
          key: state.pageKey,
        ),
      ),
      // 브랜드의 협업 탭. 하단 메뉴의 탭이라 제자리에서 바뀌고, 협업이 하나면 곧바로 07이다.
      GoRoute(
        path: AppRoutes.brandCollaborations,
        pageBuilder: (context, state) =>
            _entryPage(state, const CollaborationHubPage()),
      ),
      // 브랜드 계약의 성과 확인(F4). 성과 추가가 있는 계약의 조회수 집계 알림이 연다.
      GoRoute(
        path: AppRoutes.brandViewReportPattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          ViewReportPage(
            collaborationId: state.pathParameters['id']!,
            viewer: ViewReportViewer.brand,
          ),
          key: state.pageKey,
        ),
      ),
      // 07의 `남은 캠페인 예산`이 여는 브랜드의 제안함(F3). 브랜드 계약의 줄만 있다.
      GoRoute(
        path: AppRoutes.brandProposals,
        pageBuilder: (context, state) => CoraTransitions.push(
          const ProposalsPage(party: ProposalParty.brand),
          key: state.pageKey,
        ),
      ),
      // 대화와 프로필은 뒤 계획이 만든다.
      GoRoute(
        path: '/brand/coming-soon/:title',
        pageBuilder: (context, state) => _entryPage(
          state,
          CoraComingSoonPage(title: state.pathParameters['title']!),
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
      // 메시지 요청(11). 목록의 `메시지 요청` 묶음이 연다. `대화 열기`를 누르면 대화방으로 바뀐다.
      GoRoute(
        path: AppRoutes.chatRequestPattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          MessageRequestPage(conversationId: state.pathParameters['id']!),
          key: state.pageKey,
        ),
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
      // 조건 합의(12). 대화방 머리의 조건 요약과 06의 옛 판본 화면이 연다.
      GoRoute(
        path: AppRoutes.collaborationAgreementPattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          AgreementPage(collaborationId: state.pathParameters['id']!),
          key: state.pageKey,
        ),
      ),
      // 조건 수정 제안. 12의 `수정 제안`, 06의 `조건 수정 제안`, 대화방의 더하기 메뉴가 연다. 12에서 열면 `extra`로 알려 준다.
      GoRoute(
        path: AppRoutes.collaborationTermsProposePattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          TermsProposalPage(
            collaborationId: state.pathParameters['id']!,
            fromAgreement: state.extra == AppRoutes.fromAgreement,
          ),
          key: state.pageKey,
        ),
      ),
      // 협업 계약(D4). 12의 `계약하러 가기`와 07의 `계약서 확인하고 동의하기`가 연다.
      GoRoute(
        path: AppRoutes.collaborationContractPattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          ContractPage(collaborationId: state.pathParameters['id']!),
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
        path: AppRoutes.storeOnboardingDrafts,
        pageBuilder: (context, state) =>
            _entryPage(state, const ContentDraftsPage()),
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
        path: AppRoutes.storeDrafts,
        pageBuilder: (context, state) => CoraTransitions.push(
          const ContentDraftsPage(onboarding: false),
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
      // 알림 설정(E5). 알림함의 설정 아이콘이 연다(E4 설정은 새 계획이 만든다).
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
      // 캠페인 상세(D1). 08의 카드를 누르면 사진이 이어지며 열린다. 카드는 `extra`로 받는다.
      GoRoute(
        path: AppRoutes.creatorCampaignPattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          CampaignDetailPage(
            campaignId: state.pathParameters['id']!,
            card: state.extra is CampaignCard
                ? state.extra! as CampaignCard
                : null,
          ),
          key: state.pageKey,
        ),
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
      // 협업 원칙(09). 프로필 설정이 끝나면 제자리에서 이어지고, 앱 안에서 `push`로 열면 밀려 들어온다.
      GoRoute(
        path: AppRoutes.creatorPrinciples,
        pageBuilder: (context, state) =>
            _entryPage(state, const PrinciplesPage()),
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
      // 크리에이터의 관심·보류(03)와 서로 관심(05). 하단 메뉴의 `관심` 탭이라 제자리에서 바뀐다.
      GoRoute(
        path: AppRoutes.creatorInterests,
        pageBuilder: (context, state) => _entryPage(
          state,
          InterestsPage(
            isBrand: false,
            initialTab: InterestTab.fromQuery(
              state.uri.queryParameters[AppRoutes.tabParam],
            ),
            matchId: state.uri.queryParameters[AppRoutes.matchParam],
          ),
        ),
      ),
      // 받은 제안(10). 03 맨 위 `받은 제안` 묶음이 연다. 닫을 때 03이 보일 안내 문구를 `pop`의 값으로 돌려준다.
      GoRoute(
        path: AppRoutes.creatorReceivedProposalPattern,
        pageBuilder: (context, state) => CoraTransitions.push(
          ReceivedProposalPage(campaignId: state.pathParameters['campaignId']!),
          key: state.pageKey,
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
      // 정산(E7). 알림함의 정산 줄이 연다(E4 설정의 "정산 계좌와 내역"은 새 계획이 만든다).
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
      // 사진 없이는 열 수 없다(고른 사진을 `extra`로 받는다).
      GoRoute(
        path: AppRoutes.creatorFeaturedPostsCompose,
        redirect: (context, state) =>
            state.extra is PickedPhoto ? null : AppRoutes.creatorFeaturedPosts,
        pageBuilder: (context, state) => CoraTransitions.push(
          FeaturedPostComposePage(photo: state.extra! as PickedPhoto),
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
/// - 첫 세션 값을 받기 전(앱을 켠 직후 한 프레임)에는 빈 첫 화면에 머문다. 여기서 로그인
///   화면을 먼저 띄우면 저장된 세션이 있는 사람에게 로그인 화면이 깜빡인다.
/// - 세션이 없으면 로그인(`/login`, `/login/verify`) 말고는 어디서든 `/login`.
/// - 세션이 있고 내 정보를 불러오는 중이면 빈 첫 화면에서 기다린다. 역할을 알기 전에
///   역할 선택이나 홈을 먼저 띄우면 잘못된 화면이 깜빡인다.
/// - 내 정보를 불러오지 못하면 `/role`로 보낸다. 거기서 오류와 "다시 시도"를 보여 준다.
/// - 역할이 없으면 `/role`. 다만 `/browse`(등록 없이 먼저 둘러보기)는 역할이 없는 사용자가 머문다.
///   `/role`은 역할이 있어도 열린다(홈의 "역할 다시 고르기").
/// - 역할이 있으면 진입 경로([RoleEntryResolver])로 보낸다. 로그인 화면·첫 화면·자기 역할의
///   홈·다른 역할의 화면을 열었을 때다. 이미 그 안쪽 화면에 있으면 그대로 둔다.
/// - 개발 환경의 `/dev/…`는 로그인과 상관없이 연다(E1의 로고를 길게 눌러 모션 갤러리로 들어간다).
Future<String?> _redirect(
  Ref ref,
  AsyncValue<AuthSession?> auth,
  AsyncValue<Me?> me,
  Uri uri, {
  required bool devScreens,
}) async {
  final path = uri.path;
  if (devScreens && path.startsWith(AppRoutes.devPrefix)) return null;
  if (!auth.hasValue && !auth.hasError) {
    return path == AppRoutes.splash ? null : AppRoutes.splash;
  }
  final signedIn = auth.value != null;
  final onLoginScreen =
      path == AppRoutes.login || path == AppRoutes.loginVerify;
  if (!signedIn) return onLoginScreen ? null : AppRoutes.login;

  // 불러오는 중에는 이전 값(옛 사용자나 이전 오류)이 남아 있을 수 있어서 isLoading을 먼저 본다.
  if (me.isLoading) return path == AppRoutes.splash ? null : AppRoutes.splash;
  if (me.hasError) return path == AppRoutes.role ? null : AppRoutes.role;
  final profile = me.value;
  // 로그인한 직후 내 정보가 아직 로그아웃 때의 null이면 불러오기가 시작되기 전이다.
  if (profile == null) {
    return path == AppRoutes.splash ? null : AppRoutes.splash;
  }

  final role = profile.role;
  if (role == null) {
    return path == AppRoutes.role || path == AppRoutes.browse
        ? null
        : AppRoutes.role;
  }
  final owner = roleOwningPath(path);
  // 둘러보기는 역할이 없는 사용자의 길이라서 역할이 있으면 자기 첫 화면으로 보낸다.
  final needsEntry =
      onLoginScreen ||
      path == AppRoutes.splash ||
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
  // 하단 `발견` 탭은 캠페인이 없을 때 새 캠페인을 만들려는 것이다. 진행 중인 협업이 있어도 협업 탭으로
  // 되돌리지 않는다(그러면 협업이 끝날 때까지 새 캠페인을 열 길이 없다).
  if (target == AppRoutes.brandCollaborations &&
      path == AppRoutes.brand &&
      uri.queryParameters[AppRoutes.fromParam] == AppRoutes.fromTab) {
    return AppRoutes.brandCampaignNew;
  }
  if (target == path) return null;
  // 역할을 고른 직후라는 표시는 리다이렉트 너머로 이어 준다(전환을 고르는 데 쓴다).
  return uri.queryParameters[AppRoutes.fromParam] == AppRoutes.fromRoleSelect
      ? AppRoutes.withFromRoleSelect(target)
      : target;
}
