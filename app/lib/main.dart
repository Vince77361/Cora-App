import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'app.dart';
import 'core/config/app_config.dart';
import 'core/config/app_config_provider.dart';
import 'core/network/api_client_provider.dart';
import 'core/network/photo_uploader.dart';
import 'core/network/timeout_http_client.dart';
import 'package:cora_api/api.dart' as api;
import 'features/applicant_picks/data/api_applicant_picks_repository.dart';
import 'features/applicant_picks/domain/applicant_picks_repository.dart';
import 'features/auth/data/first_run_marker.dart';
import 'features/auth/data/secure_key_value_store.dart';
import 'features/auth/data/fake_sign_in_adapter.dart';
import 'features/auth/data/secure_session_storage.dart';
import 'features/auth/data/sign_in_adapter.dart';
import 'features/auth/data/supabase_auth_repository.dart';
import 'features/auth/domain/auth_repository_provider.dart';
import 'features/chat/data/api_chat_repository.dart';
import 'features/chat/data/socket_realtime_connection.dart';
import 'features/chat/domain/chat_repository.dart';
import 'features/chat/domain/realtime_connection.dart';
import 'features/collaboration/data/api_collaboration_repository.dart';
import 'features/collaboration/domain/collaboration_repository.dart';
import 'features/view_report/data/api_view_report_repository.dart';
import 'features/view_report/domain/view_report_repository.dart';
import 'features/creator_profile/data/api_creator_profile_repository.dart';
import 'features/creator_profile/domain/creator_profile_repository.dart';
import 'features/creator_public_profile/data/api_creator_public_profile_repository.dart';
import 'features/creator_public_profile/domain/creator_public_profile_repository.dart';
import 'features/featured_posts/data/api_featured_posts_repository.dart';
import 'features/blog_import/data/api_blog_import_repository.dart';
import 'features/blog_import/domain/blog_import_repository.dart';
import 'features/featured_posts/domain/featured_posts_repository.dart';
import 'features/brand_onboarding/data/api_brand_repository.dart';
import 'features/brand_onboarding/data/api_campaign_repository.dart';
import 'features/brand_onboarding/domain/brand_repository.dart';
import 'features/brand_onboarding/domain/campaign_repository.dart';
import 'features/discovery/data/api_discovery_repository.dart';
import 'features/discovery/domain/discovery_repository.dart';
import 'features/store_discover/data/api_store_discover_repository.dart';
import 'features/store_discover/domain/store_discover_repository.dart';
import 'features/store_interests/data/api_store_interests_repository.dart';
import 'features/store_interests/domain/store_interests_repository.dart';
import 'features/interests/data/api_interests_repository.dart';
import 'features/interests/domain/interests_repository.dart';
import 'features/negotiation/data/api_negotiation_repository.dart';
import 'features/negotiation/domain/negotiation_repository.dart';
import 'features/production/data/api_production_repository.dart';
import 'features/production/data/image_picker_draft_media_picker.dart';
import 'features/production/data/supabase_resumable_draft_uploader.dart';
import 'features/production/data/upload_support.dart';
import 'features/production/domain/draft_media_picker.dart';
import 'features/production/domain/draft_upload_session.dart';
import 'features/production/domain/draft_uploader.dart';
import 'features/production/domain/production_repository.dart';
import 'features/principles/data/api_principles_repository.dart';
import 'features/principles/domain/principles_repository.dart';
import 'features/instagram_connect/data/api_instagram_repository.dart';
import 'features/instagram_connect/domain/instagram_repository.dart';
import 'features/keep/data/api_keep_repository.dart';
import 'features/keep/domain/keep_repository.dart';
import 'features/notification_settings/data/api_notification_settings_repository.dart';
import 'features/notification_settings/domain/notification_settings_repository.dart';
import 'features/notifications/data/api_notification_repository.dart';
import 'features/notifications/domain/notification_repository.dart';
import 'features/onboarding/data/api_me_repository.dart';
import 'features/payout_account/data/api_payout_account_repository.dart';
import 'features/wallet/data/api_wallet_repository.dart';
import 'features/wallet/domain/wallet_repository.dart';
import 'features/payout_account/domain/payout_account_repository.dart';
import 'features/onboarding/domain/me_repository_provider.dart';
import 'features/offers/data/api_received_offers_repository.dart';
import 'features/offers/domain/received_offers_repository.dart';
import 'features/payment/data/api_payment_repository.dart';
import 'features/payment/domain/payment_repository.dart';
import 'features/received_proposals/data/api_received_proposals_repository.dart';
import 'features/received_proposals/domain/received_proposals_repository.dart';
import 'features/server_config/data/api_server_config_repository.dart';
import 'features/trial_compare/data/api_trial_compare_repository.dart';
import 'features/trial_compare/domain/trial_compare_repository.dart';
import 'features/server_config/domain/server_config_repository.dart';
import 'features/proposals/data/api_counter_proposal_repository.dart';
import 'features/proposals/data/api_proposal_repository.dart';
import 'features/proposals/domain/counter_proposal_repository.dart';
import 'features/proposals/domain/proposal_repository.dart';
import 'features/store_browse/data/api_store_browse_repository.dart';
import 'features/retrospective/data/api_retrospective_repository.dart';
import 'features/retrospective/domain/retrospective_repository.dart';
import 'features/store_browse/domain/store_browse_repository.dart';
import 'features/store_home/data/api_store_home_repository.dart';
import 'features/store_home/domain/store_home_repository.dart';
import 'features/store_onboarding/data/api_content_draft_repository.dart';
import 'features/store_result/data/api_store_result_repository.dart';
import 'features/store_result/domain/store_result_repository.dart';
import 'features/store_onboarding/data/api_store_repository.dart';
import 'features/store_onboarding/domain/content_draft_repository_provider.dart';
import 'features/store_onboarding/domain/store_repository_provider.dart';

/// 앱 시작점이자 실제 구현을 조립하는 곳. Supabase SDK는 여기서 초기화만 하고,
/// 기능 코드는 [SupabaseAuthRepository]를 거쳐서만 쓴다.
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final config = AppConfig.fromEnvironment();
  // 운영에서 가짜 인증이 선택되면 여기서 멈춘다(서버의 assertNoFakesInProduction과 같다).
  assertAuthAdapterStartable(config);
  assertProductionConfig(config);
  const secureStore = FlutterSecureKeyValueStore();
  final sessionKey = SecureSessionStorage.sessionKeyFor(config.supabaseUrl);
  // iOS 키체인은 앱을 지워도 남는다. 지웠다 다시 깐 앱이 옛 로그인으로 열리지 않게, 설치 뒤
  // 첫 실행이면 SDK가 세션을 읽기 전에 키체인의 세션과 PKCE 값을 비운다.
  // 이 빌드를 처음 받는 기존 설치(업데이트)도 표시가 없어 한 번 정리되어 다시 로그인한다.
  // 출시 전이라 허용했다. 출시 뒤에는 표시 키 이름을 바꾸지 말 것(바꾸면 모든 사용자가 로그아웃된다).
  // Android는 이 정리가 필요 없다: 백업과 기기 간 이전을 모두 막았고, 막히지 않더라도
  // 보안 저장소 값은 백업되지 않는 Keystore 키로 암호화되어 있어 복원돼도 읽히지 않는다.
  await clearSessionOnFirstRun(
    marker: const SharedPreferencesFirstRunMarker(),
    store: secureStore,
    keys: [sessionKey, SecureGotrueAsyncStorage.codeVerifierStoreKey],
  );
  // 저장된 세션을 기기에서 읽어 올려 둔다. 그래서 첫 화면을 그리기 전에 로그인 여부를 안다.
  // SUPABASE_ANON_KEY에는 새 공개 키(sb_publishable_…)가 들어 있다. SDK의 anonKey 인자는
  // 같은 일을 하지만 사용 중단 예정이라 publishableKey로 넘긴다.
  await Supabase.initialize(
    url: config.supabaseUrl,
    publishableKey: config.supabaseAnonKey,
    // 응답이 없는 연결에서 로그인 화면의 버튼이 안내 없이 꺼진 채 남지 않게 API와 같은 제한을 건다.
    httpClient: TimeoutHttpClient(http.Client()),
    // 세션(리프레시 토큰 포함)을 일반 설정 파일이 아니라 Keychain/Keystore에 둔다.
    authOptions: FlutterAuthClientOptions(
      localStorage: SecureSessionStorage(
        store: secureStore,
        persistSessionKey: sessionKey,
      ),
      pkceAsyncStorage: SecureGotrueAsyncStorage(store: secureStore),
    ),
  );
  final auth = Supabase.instance.client.auth;
  // 가짜 로그인은 개발 빌드에서만 고른다. 운영으로 컴파일하면 상수 false라 이 분기가 통째로
  // 빠져 FakeSignInAdapter 코드가 바이너리에 남지 않는다(assertAuthAdapterStartable은 실행 중의
  // 안전망이고, 이 조건은 컴파일 시점의 보장이다). 실제 어댑터(휴대폰 OTP·카카오·네이버)는
  // 9번 계획이 else 쪽을 바꾼다.
  final SignInAdapter signInAdapter;
  if (kDevScreensCompiledIn && config.authAdapter == AuthAdapter.fake) {
    signInAdapter = FakeSignInAdapter.supabase(auth);
  } else {
    throw StateError('실제 로그인은 아직 만들지 않았습니다.');
  }
  runApp(
    ProviderScope(
      overrides: [
        authRepositoryProvider.overrideWithValue(
          SupabaseAuthRepository(auth, signInAdapter: signInAdapter),
        ),
        appConfigProvider.overrideWithValue(config),
        meRepositoryProvider.overrideWith(
          (ref) => ApiMeRepository(ref.watch(apiClientProvider)),
        ),
        serverConfigRepositoryProvider.overrideWith(
          (ref) => ApiServerConfigRepository(ref.watch(apiClientProvider)),
        ),
        storeRepositoryProvider.overrideWith(
          (ref) => ApiStoreRepository(ref.watch(apiClientProvider)),
        ),
        contentDraftRepositoryProvider.overrideWith(
          (ref) => ApiContentDraftRepository(ref.watch(apiClientProvider)),
        ),
        creatorProfileRepositoryProvider.overrideWith(
          (ref) => ApiCreatorProfileRepository(ref.watch(apiClientProvider)),
        ),
        creatorPublicProfileRepositoryProvider.overrideWith(
          (ref) =>
              ApiCreatorPublicProfileRepository(ref.watch(apiClientProvider)),
        ),
        principlesRepositoryProvider.overrideWith(
          (ref) => ApiPrinciplesRepository(ref.watch(apiClientProvider)),
        ),
        brandRepositoryProvider.overrideWith(
          (ref) => ApiBrandRepository(ref.watch(apiClientProvider)),
        ),
        campaignRepositoryProvider.overrideWith(
          (ref) => ApiCampaignRepository(ref.watch(apiClientProvider)),
        ),
        discoveryRepositoryProvider.overrideWith(
          (ref) => ApiDiscoveryRepository(ref.watch(apiClientProvider)),
        ),
        storeDiscoverRepositoryProvider.overrideWith(
          (ref) => ApiStoreDiscoverRepository(ref.watch(apiClientProvider)),
        ),
        storeInterestsRepositoryProvider.overrideWith(
          (ref) => ApiStoreInterestsRepository(ref.watch(apiClientProvider)),
        ),
        interestsRepositoryProvider.overrideWith(
          (ref) => ApiInterestsRepository(ref.watch(apiClientProvider)),
        ),
        storeBrowseRepositoryProvider.overrideWith(
          (ref) => ApiStoreBrowseRepository(ref.watch(apiClientProvider)),
        ),
        counterProposalRepositoryProvider.overrideWith(
          (ref) => ApiCounterProposalRepository(ref.watch(apiClientProvider)),
        ),
        proposalRepositoryProvider.overrideWith(
          (ref) => ApiProposalRepository(ref.watch(apiClientProvider)),
        ),
        storeHomeRepositoryProvider.overrideWith(
          (ref) => ApiStoreHomeRepository(ref.watch(apiClientProvider)),
        ),
        applicantPicksRepositoryProvider.overrideWith(
          (ref) => ApiApplicantPicksRepository(ref.watch(apiClientProvider)),
        ),
        trialCompareRepositoryProvider.overrideWith(
          (ref) => ApiTrialCompareRepository(ref.watch(apiClientProvider)),
        ),
        storeResultRepositoryProvider.overrideWith(
          (ref) => ApiStoreResultRepository(ref.watch(apiClientProvider)),
        ),
        paymentRepositoryProvider.overrideWith(
          (ref) => ApiPaymentRepository(ref.watch(apiClientProvider)),
        ),
        viewReportRepositoryProvider.overrideWith(
          (ref) => ApiViewReportRepository(ref.watch(apiClientProvider)),
        ),
        collaborationRepositoryProvider.overrideWith(
          (ref) => ApiCollaborationRepository(ref.watch(apiClientProvider)),
        ),
        negotiationRepositoryProvider.overrideWith(
          (ref) => ApiNegotiationRepository(ref.watch(apiClientProvider)),
        ),
        productionRepositoryProvider.overrideWith(
          (ref) => ApiProductionRepository(ref.watch(apiClientProvider)),
        ),
        retrospectiveRepositoryProvider.overrideWith(
          (ref) => ApiRetrospectiveRepository(ref.watch(apiClientProvider)),
        ),
        keepRepositoryProvider.overrideWith(
          (ref) => ApiKeepRepository(ref.watch(apiClientProvider)),
        ),
        draftMediaPickerProvider.overrideWith(
          (ref) => ImagePickerDraftMediaPicker(),
        ),
        draftUploadSessionStoreProvider.overrideWith(
          (ref) => const SharedPreferencesDraftUploadSessionStore(),
        ),
        draftUploaderProvider.overrideWith((ref) {
          final repo = ref.watch(productionRepositoryProvider);
          // 이어 올리기 토큰은 2시간이면 만료된다. 만료되면 서버에서 새로 받아 같은 파일의 것을 고른다.
          return SupabaseResumableDraftUploader(
            client: http.Client(),
            store: const SharedPreferencesUploadRecordStore(),
            connectivity: PlusConnectivityMonitor(),
            reissue: (expired) async {
              final upload = await repo.reissueTokens(expired.draftId);
              return upload.targets
                  .where((t) => t.fileId == expired.fileId)
                  .firstOrNull;
            },
          );
        }),
        notificationRepositoryProvider.overrideWith(
          (ref) => ApiNotificationRepository(ref.watch(apiClientProvider)),
        ),
        notificationSettingsRepositoryProvider.overrideWith(
          (ref) =>
              ApiNotificationSettingsRepository(ref.watch(apiClientProvider)),
        ),
        instagramRepositoryProvider.overrideWith(
          (ref) => ApiInstagramRepository(ref.watch(apiClientProvider)),
        ),
        featuredPostsRepositoryProvider.overrideWith(
          (ref) => ApiFeaturedPostsRepository(ref.watch(apiClientProvider)),
        ),
        blogImportRepositoryProvider.overrideWith(
          (ref) => ApiBlogImportRepository(ref.watch(apiClientProvider)),
        ),
        payoutAccountRepositoryProvider.overrideWith(
          (ref) => ApiPayoutAccountRepository(ref.watch(apiClientProvider)),
        ),
        walletRepositoryProvider.overrideWith(
          (ref) => ApiWalletRepository(ref.watch(apiClientProvider)),
        ),
        receivedOffersRepositoryProvider.overrideWith(
          (ref) => ApiReceivedOffersRepository(ref.watch(apiClientProvider)),
        ),
        chatRepositoryProvider.overrideWith(
          (ref) => ApiChatRepository(ref.watch(apiClientProvider)),
        ),
        receivedProposalsRepositoryProvider.overrideWith(
          (ref) => ApiReceivedProposalsRepository(ref.watch(apiClientProvider)),
        ),
        // 소켓은 연결할 때마다 그 순간 유효한 토큰을 받아 붙는다(만료되면 새 토큰으로 다시 붙는다).
        realtimeConnectionProvider.overrideWith((ref) {
          final connection = SocketRealtimeConnection(
            baseUrl: config.apiBaseUrl,
            tokenProvider: ref.watch(authRepositoryProvider).validAccessToken,
          );
          ref.onDispose(connection.dispose);
          return connection;
        }),
        photoUploaderProvider.overrideWith(
          (ref) => ApiPhotoUploader(
            uploads: api.UploadsApi(ref.watch(apiClientProvider)),
            httpClient: ref.watch(httpClientProvider),
          ),
        ),
      ],
      child: const CoraApp(),
    ),
  );
}
