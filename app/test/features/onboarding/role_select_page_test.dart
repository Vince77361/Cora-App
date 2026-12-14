import 'dart:async';

import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/network/api_client_provider.dart';
import 'package:cora/core/network/timeout_http_client.dart';
import 'package:cora/core/theme/cora_colors.dart';
import 'package:cora/core/ui/cora_logo.dart';
import 'package:cora/core/ui/cora_primary_button.dart';
import 'package:cora/core/ui/cora_select_card.dart';
import 'package:cora/features/account_deletion/domain/account_deletion_repository.dart';
import 'package:cora/features/account_deletion/presentation/pages/account_deletion_page.dart';
import 'package:cora/features/account_deletion/presentation/widgets/withdraw_link.dart';
import 'package:cora/features/auth/presentation/pages/login_page.dart';
import 'package:cora/features/creator_profile/domain/creator_profile_repository.dart';
import 'package:cora/features/creator_profile/presentation/pages/creator_profile_setup_page.dart';
import 'package:cora/features/onboarding/data/api_me_repository.dart';
import 'package:cora/features/onboarding/domain/me_repository_provider.dart';
import 'package:cora/features/onboarding/domain/user_role.dart';
import 'package:cora/features/onboarding/presentation/pages/role_select_page.dart';
import 'package:cora/features/store_onboarding/presentation/pages/store_naver_search_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_http_client.dart';
import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../account_deletion/fake_account_deletion_repository.dart';
import '../store_browse/creator_app_harness.dart' show topPath;
import '../auth/fake_auth_repository.dart';
import '../creator_profile/fake_creator_profile_repository.dart';
import 'fake_me_repository.dart';

const _advertiserTitle = '내 가게를 알리고 싶어요';
const _creatorTitle = '콘텐츠를 만들고 싶어요';
const _serverDown = '서버에 연결하지 못했어요.';

FakeAuthRepository _signedIn() =>
    FakeAuthRepository(session: FakeAuthRepository.signedInSession);

Future<void> _pumpA1(
  WidgetTester tester, {
  FakeMeRepository? me,
  FakeAuthRepository? auth,
}) async {
  usePhone(tester);
  await pumpCoraApp(
    tester,
    auth: auth ?? _signedIn(),
    me: me,
    // 크리에이터를 고르면 프로필 유무를 조회한다.
    overrides: [
      creatorProfileRepositoryProvider.overrideWithValue(
        FakeCreatorProfileRepository(),
      ),
    ],
  );
}

Finder _card(String title) =>
    find.ancestor(of: find.text(title), matching: find.byType(CoraSelectCard));

Color? _cardColor(WidgetTester tester, String title) {
  final box = tester.widget<DecoratedBox>(
    find
        .descendant(of: _card(title), matching: find.byType(DecoratedBox))
        .first,
  );
  return (box.decoration as BoxDecoration).color;
}

Color? _dotColor(WidgetTester tester, String title) {
  final box = tester.widget<DecoratedBox>(
    find.descendant(
      of: _card(title),
      matching: find.byKey(CoraSelectCard.dotKey),
    ),
  );
  return (box.decoration as BoxDecoration).color;
}

TextStyle _styleOf(WidgetTester tester, Finder text) =>
    tester.renderObject<RenderParagraph>(text).text.style!;

/// 역할 고르기 맨 아래 `회원 탈퇴` 줄의 높이: 글자 13의 줄 19 + 안쪽 위아래 10씩. 둘러보기 줄 아래에 붙는다.
const _withdrawRow = 39.0;

Color? _buttonColor(WidgetTester tester) {
  final box = tester.widget<DecoratedBox>(
    find.descendant(
      of: find.byType(CoraPrimaryButton),
      matching: find.byType(DecoratedBox),
    ),
  );
  return (box.decoration as BoxDecoration).color;
}

void main() {
  testWidgets('shows two cards: advertiser and creator', (tester) async {
    await _pumpA1(tester);

    expect(find.byType(RoleSelectPage), findsOneWidget);
    expect(currentPath(tester), AppRoutes.role);
    expect(find.text('cora'), findsOneWidget);
    expect(find.text('어떤 일로\n오셨나요?'), findsOneWidget);
    expect(find.text('고른 역할에 맞는 첫 화면을 보여드려요. 나중에 바꿀 수 있어요.'), findsOneWidget);
    // 일을 맡기는 쪽은 광고주 카드 한 장이다(2026-11-26 회의). 카드는 둘뿐이다.
    expect(find.byType(CoraSelectCard), findsNWidgets(2));
    expect(find.text('일을 맡기는 쪽'), findsOneWidget);
    expect(find.text('일을 하는 쪽'), findsOneWidget);
    expect(find.text(_advertiserTitle), findsOneWidget);
    expect(find.text('식당, 카페, 미용실, 공방부터 팝업 스토어까지'), findsOneWidget);
    expect(find.text('가게를 알리고 싶어요'), findsNothing);
    expect(find.text('브랜드 제품을 알리고 싶어요'), findsNothing);
    expect(find.text(_creatorTitle), findsOneWidget);
    expect(find.text('팔로워가 적어도 누구나 시작할 수 있어요'), findsOneWidget);
  });

  // 광고주 카드는 장소가 있는 광고주(가게·팝업)에 맞춘 문구다(설계 6.3.3, M3). 브랜드·쇼핑몰은
  // 이제 받지 않으므로 화면 어디에도 그 낱말이 없어야 한다.
  for (final dark in [false, true]) {
    testWidgets('shows the advertiser card copy for physical places in '
        '${dark ? 'dark' : 'light'}', (tester) async {
      if (dark) {
        tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
        addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
      }
      await _pumpA1(tester);

      expect(tester.takeException(), isNull);
      expect(find.text('일을 맡기는 쪽'), findsOneWidget);
      expect(find.text('내 가게를 알리고 싶어요'), findsOneWidget);
      expect(find.text('식당, 카페, 미용실, 공방부터 팝업 스토어까지'), findsOneWidget);
      expect(find.text('가게 링크로 시작하기'), findsOneWidget);
      expect(find.textContaining('브랜드'), findsNothing);
      expect(find.textContaining('쇼핑몰'), findsNothing);
    });
  }

  testWidgets('shows the browse-first link under the role button like the '
      'canvas', (tester) async {
    await _pumpA1(tester);

    final link = find.text('등록 없이 먼저 둘러보기');
    expect(link, findsOneWidget);
    // 캔버스: 글자 14 / 500, 라이트 #5C6068, 버튼 아래 6, 높이 44.
    final style = _styleOf(tester, link);
    expect(style.fontSize, 14);
    expect(style.fontWeight, FontWeight.w500);
    expect(style.color, CoraColors.light.textSecondary);
    final button = tester.getRect(find.byType(CoraPrimaryButton));
    final row = tester.getRect(
      find.ancestor(of: link, matching: find.byType(SizedBox)).first,
    );
    expect(row.height, 44);
    expect(row.top - button.bottom, 6);
    // 역할 선택은 그대로다(둘러보기가 역할을 바꾸지 않는다).
    expect(find.text('가게 링크로 시작하기'), findsOneWidget);
  });

  testWidgets('shows a withdraw line under the browse-first link and opens the '
      'withdrawal screen', (tester) async {
    await _pumpA1(tester);

    final link = find.byKey(WithdrawLink.linkKey);
    expect(link, findsOneWidget);
    expect(find.text('회원 탈퇴'), findsOneWidget);
    // 설정의 `회원 탈퇴`와 같은 모양: 13, 라이트 보조 글자색. 둘러보기 줄 아래에 온다.
    final style = _styleOf(tester, find.text('회원 탈퇴'));
    expect(style.fontSize, 13);
    expect(style.color, CoraColors.light.textSecondary);
    expect(
      tester.getTopLeft(link).dy,
      greaterThanOrEqualTo(tester.getBottomLeft(find.text('등록 없이 먼저 둘러보기')).dy),
    );

    await tester.tap(link);
    await tester.pumpAndSettle();
    expect(topPath(tester), AppRoutes.accountDeletion);
    expect(find.byType(AccountDeletionPage), findsOneWidget);

    final repo =
        containerOf(tester).read(accountDeletionRepositoryProvider)
            as FakeAccountDeletionRepository;
    await tester.tap(find.byKey(AccountDeletionPage.confirmKey));
    await tester.pumpAndSettle();
    expect(repo.requests, 1);
    expect(currentPath(tester), AppRoutes.login);
  });

  testWidgets('starts with the advertiser card selected and its button', (
    tester,
  ) async {
    await _pumpA1(tester);
    final c = CoraColors.light;

    expect(_cardColor(tester, _advertiserTitle), c.notifyTabSelected);
    expect(_cardColor(tester, _creatorTitle), c.roleCardIdle);
    expect(_dotColor(tester, _advertiserTitle), c.accent);
    expect(_dotColor(tester, _creatorTitle), c.line);
    expect(find.text('가게 링크로 시작하기'), findsOneWidget);
  });

  testWidgets('preselects the advertiser card for a store account', (
    tester,
  ) async {
    await _pumpA1(tester, me: FakeMeRepository(role: UserRole.store));
    routerOf(tester).go(AppRoutes.role);
    await tester.pumpAndSettle();

    expect(find.byType(RoleSelectPage), findsOneWidget);
    expect(
      _cardColor(tester, _advertiserTitle),
      CoraColors.light.notifyTabSelected,
    );
    expect(_cardColor(tester, _creatorTitle), CoraColors.light.roleCardIdle);
  });

  testWidgets('button label follows the selected role', (tester) async {
    await _pumpA1(tester);
    expect(find.text('가게 링크로 시작하기'), findsOneWidget);

    await tester.tap(find.text(_creatorTitle));
    await tester.pumpAndSettle();
    expect(find.text('내 협업 원칙 정하기'), findsOneWidget);
    expect(find.text('가게 링크로 시작하기'), findsNothing);
    expect(
      _cardColor(tester, _creatorTitle),
      CoraColors.light.notifyTabSelected,
    );
    expect(_cardColor(tester, _advertiserTitle), CoraColors.light.background);

    await tester.tap(find.text(_advertiserTitle));
    await tester.pumpAndSettle();
    expect(find.text('가게 링크로 시작하기'), findsOneWidget);
    expect(find.text('내 협업 원칙 정하기'), findsNothing);
  });

  testWidgets('saves STORE when the advertiser card is confirmed', (
    tester,
  ) async {
    final me = FakeMeRepository();
    await _pumpA1(tester, me: me);

    await tester.tap(find.text('가게 링크로 시작하기'));
    await tester.pumpAndSettle();

    expect(me.savedRole, UserRole.store);
    expect(me.updateCalls, 1);
  });

  testWidgets('goes to the store entry after confirming the advertiser card', (
    tester,
  ) async {
    await _pumpA1(tester, me: FakeMeRepository());

    await tester.tap(find.text('가게 링크로 시작하기'));
    await tester.pumpAndSettle();

    expect(find.byType(StoreNaverSearchPage), findsOneWidget);
    expect(currentPath(tester), AppRoutes.storeOnboardingSearch);
  });

  testWidgets('confirming saves the role and opens the home for that role', (
    tester,
  ) async {
    final me = FakeMeRepository();
    await _pumpA1(tester, me: me);

    await tester.tap(find.text(_creatorTitle));
    await tester.pumpAndSettle();
    await tester.tap(find.text('내 협업 원칙 정하기'));
    await tester.pumpAndSettle();

    expect(me.savedRole, UserRole.creator);
    // 프로필이 아직 없는 크리에이터는 프로필 만들기 화면으로 간다.
    expect(find.byType(CreatorProfileSetupPage), findsOneWidget);
    expect(find.byType(RoleSelectPage), findsNothing);
    expect(currentPath(tester), AppRoutes.creatorProfileSetup);
  });

  testWidgets('the button is off while saving and a second tap saves once', (
    tester,
  ) async {
    final me = FakeMeRepository()..holdSave = Completer<void>();
    await _pumpA1(tester, me: me);

    await tester.tap(find.text('가게 링크로 시작하기'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    await tester.tap(find.byType(CoraPrimaryButton), warnIfMissed: false);
    await tester.pump();

    expect(me.updateCalls, 1);
    expect(find.byType(RoleSelectPage), findsOneWidget);

    me.holdSave!.complete();
    await tester.pumpAndSettle();
    expect(find.byType(StoreNaverSearchPage), findsOneWidget);
  });

  testWidgets('shows an error with retry when the server is unreachable', (
    tester,
  ) async {
    final me = FakeMeRepository()..failFetch = true;
    await _pumpA1(tester, me: me);

    expect(find.text(_serverDown), findsOneWidget);
    expect(find.text('다시 시도'), findsOneWidget);
    expect(find.text(_advertiserTitle), findsNothing);
    expect(find.byType(LoginPage), findsNothing);

    me.failFetch = false;
    await tester.tap(find.text('다시 시도'));
    await tester.pumpAndSettle();

    expect(find.text(_advertiserTitle), findsOneWidget);
    expect(find.text('다시 시도'), findsNothing);
    expect(me.fetchCalls, 2);
  });

  testWidgets('signs out from the error screen when me keeps failing', (
    tester,
  ) async {
    final auth = _signedIn();
    final me = FakeMeRepository()..failFetch = true;
    await _pumpA1(tester, me: me, auth: auth);

    expect(find.text(_serverDown), findsOneWidget);
    expect(find.text('로그아웃'), findsOneWidget);

    await tester.tap(find.text('로그아웃'));
    await tester.pumpAndSettle();

    expect(auth.signOutCalls, 1);
    expect(find.byType(LoginPage), findsOneWidget);
    expect(find.text(_serverDown), findsNothing);
  });

  testWidgets('shows an error with retry when the server never answers', (
    tester,
  ) async {
    usePhone(tester);
    // 서버가 연결은 받았지만 응답을 주지 않는다.
    final http = FakeHttpClient()..gate = Completer<void>();
    await tester.pumpWidget(
      coraAppWith(
        _signedIn(),
        overrides: [httpClientProvider.overrideWithValue(http)],
        meRepositoryOverride: meRepositoryProvider.overrideWith(
          (ref) => ApiMeRepository(ref.watch(apiClientProvider)),
        ),
      ),
    );
    await tester.pumpAndSettle();

    // 기다리는 동안은 빈 첫 화면이다.
    expect(find.text('다시 시도'), findsNothing);

    await tester.pump(apiRequestTimeout);
    await tester.pumpAndSettle();

    expect(find.text(_serverDown), findsOneWidget);
    expect(find.text('다시 시도'), findsOneWidget);
    expect(find.byType(LoginPage), findsNothing);
  });

  testWidgets('a user with a saved role goes home after a successful retry', (
    tester,
  ) async {
    final me = FakeMeRepository(role: UserRole.store)..failFetch = true;
    await _pumpA1(tester, me: me);
    expect(find.text('다시 시도'), findsOneWidget);

    me.failFetch = false;
    await tester.tap(find.text('다시 시도'));
    await tester.pumpAndSettle();

    // 가게가 없는 사장님의 진입은 네이버에서 내 가게 찾기(N1)다.
    expect(find.byType(StoreNaverSearchPage), findsOneWidget);
  });

  testWidgets('keeps the selection and shows a message when saving fails', (
    tester,
  ) async {
    final me = FakeMeRepository()..failSave = true;
    await _pumpA1(tester, me: me);

    await tester.tap(find.text(_creatorTitle));
    await tester.pumpAndSettle();
    await tester.tap(find.text('내 협업 원칙 정하기'));
    await tester.pumpAndSettle();

    expect(find.byType(RoleSelectPage), findsOneWidget);
    expect(find.text(_serverDown), findsOneWidget);
    expect(find.text('내 협업 원칙 정하기'), findsOneWidget);
    expect(
      _cardColor(tester, _creatorTitle),
      CoraColors.light.notifyTabSelected,
    );

    // 다시 누르면 저장된다. 고르기만 해도 안내는 사라진다.
    me.failSave = false;
    await tester.tap(find.text('내 협업 원칙 정하기'));
    await tester.pumpAndSettle();
    expect(find.byType(CreatorProfileSetupPage), findsOneWidget);
  });

  testWidgets('the failure is a toast that goes away by itself', (
    tester,
  ) async {
    final me = FakeMeRepository()..failSave = true;
    await _pumpA1(tester, me: me);

    await tester.tap(find.text('가게 링크로 시작하기'));
    await tester.pumpAndSettle();
    expect(find.text(_serverDown), findsOneWidget);
    // 문구는 토스트로만 뜬다. 시작 단추 위 본문에는 남지 않는다.
    expect(
      find.descendant(
        of: find.byType(RoleSelectPage),
        matching: find.text(_serverDown),
      ),
      findsNothing,
    );

    await tester.pump(const Duration(seconds: 4));
    expect(find.text(_serverDown), findsNothing);
  });

  testWidgets(
    'the failure toast shows again when saving fails twice in a row',
    (tester) async {
      final me = FakeMeRepository()..failSave = true;
      await _pumpA1(tester, me: me);

      await tester.tap(find.text('가게 링크로 시작하기'));
      await tester.pumpAndSettle();
      expect(find.text(_serverDown), findsOneWidget);

      await tester.pump(const Duration(seconds: 4));
      expect(find.text(_serverDown), findsNothing);
      await tester.tap(find.text('가게 링크로 시작하기'));
      await tester.pumpAndSettle();
      expect(find.text(_serverDown), findsOneWidget);
      await tester.pump(const Duration(seconds: 4));
    },
  );

  testWidgets('shows neither A1 nor the login page while /me is loading', (
    tester,
  ) async {
    usePhone(tester);
    final me = FakeMeRepository()..holdFetch = Completer<void>();
    await tester.pumpWidget(coraAppWith(_signedIn(), me: me));
    for (var frame = 0; frame < 10; frame++) {
      await tester.pump(const Duration(milliseconds: 16));
      expect(find.byType(RoleSelectPage), findsNothing, reason: 'frame $frame');
      expect(find.byType(LoginPage), findsNothing);
    }
    expect(currentPath(tester), AppRoutes.splash);

    me.holdFetch!.complete();
    await tester.pumpAndSettle();
    expect(find.byType(RoleSelectPage), findsOneWidget);
    // 라우터와 화면이 요청을 따로 보내지 않는다.
    expect(me.fetchCalls, 1);
  });

  testWidgets('skips role selection when a role is already saved', (
    tester,
  ) async {
    usePhone(tester);
    final me = FakeMeRepository(role: UserRole.store);
    await tester.pumpWidget(coraAppWith(_signedIn(), me: me));
    for (var frame = 0; frame < 30; frame++) {
      expect(find.byType(RoleSelectPage), findsNothing, reason: 'frame $frame');
      await tester.pump(const Duration(milliseconds: 16));
    }
    await tester.pumpAndSettle();

    expect(find.byType(StoreNaverSearchPage), findsOneWidget);
    expect(currentPath(tester), AppRoutes.storeOnboardingSearch);
    expect(me.fetchCalls, 1);
  });

  testWidgets('does not overflow at 1.3x text scale on a small phone', (
    tester,
  ) async {
    useSmallPhoneWithLargeText(tester);
    await pumpCoraApp(tester, auth: _signedIn());

    expect(tester.takeException(), isNull);
    // 카드 목록은 스크롤되고, 맨 아래로 내리면 마지막 카드가 고정 버튼 위에 온다.
    final scroll = find.byType(SingleChildScrollView);
    await tester.drag(scroll, const Offset(0, -2000));
    await tester.pumpAndSettle();

    final lastCard = tester.getRect(_card(_creatorTitle));
    final button = tester.getRect(find.byType(CoraPrimaryButton));
    expect(lastCard.bottom, lessThanOrEqualTo(button.top));
    // 버튼 아래에 `등록 없이 먼저 둘러보기` 줄(6 + 44)과 `회원 탈퇴` 줄이 있다.
    // 글자가 1.3배라 `회원 탈퇴` 줄도 그만큼 커서, 그려진 높이로 잰다.
    final withdraw = tester.getRect(find.byKey(WithdrawLink.linkKey));
    expect(withdraw.bottom, 640 - 32);
    expect(button.bottom, 640 - 32 - 50 - withdraw.height);
    expect(button.left, 16);
    expect(tester.takeException(), isNull);

    // 목록의 맨 위에는 로고가 다시 보인다.
    await tester.drag(scroll, const Offset(0, 2000));
    await tester.pumpAndSettle();
    expect(tester.getRect(find.byType(CoraLogo)).top, greaterThanOrEqualTo(0));
  });

  for (final dark in [false, true]) {
    testWidgets('lays out two cards without overflow at text scale 1.3 in '
        '${dark ? 'dark' : 'light'}', (tester) async {
      if (dark) {
        tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
        addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
      }
      useSmallPhoneWithLargeText(tester);
      await pumpCoraApp(tester, auth: _signedIn());

      expect(tester.takeException(), isNull);
      expect(find.byType(CoraSelectCard), findsNWidgets(2));
      // 스크롤을 끝까지 내리면 둘째 카드는 고정 버튼 위, 화면 안에 온다.
      await tester.drag(
        find.byType(SingleChildScrollView),
        const Offset(0, -2000),
      );
      await tester.pumpAndSettle();
      final advertiser = tester.getRect(_card(_advertiserTitle));
      final creator = tester.getRect(_card(_creatorTitle));
      final button = tester.getRect(find.byType(CoraPrimaryButton));
      expect(advertiser.bottom, lessThan(creator.top));
      expect(creator.bottom, lessThanOrEqualTo(button.top));
      expect(advertiser.left, greaterThanOrEqualTo(0));
      expect(advertiser.right, lessThanOrEqualTo(360));
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('the bottom button clears the home indicator', (tester) async {
    tester.view.physicalSize = const Size(1179, 2556);
    tester.view.devicePixelRatio = 3;
    tester.view.viewPadding = const FakeViewPadding(top: 177, bottom: 102);
    tester.view.padding = const FakeViewPadding(top: 177, bottom: 102);
    addTearDown(tester.view.reset);
    await pumpCoraApp(tester, auth: _signedIn());

    final button = tester.getRect(find.byType(CoraPrimaryButton));
    // 화면은 393 x 852다. 홈 표시줄 34가 32보다 크므로 34를 비운다(E1과 같은 규칙). 버튼 아래에
    // 둘러보기 줄(6 + 44)과 `회원 탈퇴` 줄이 있다.
    expect(button.bottom, closeTo(852 - 34 - 50 - _withdrawRow, 0.5));
    final link = tester.getRect(find.text('등록 없이 먼저 둘러보기'));
    expect(link.bottom, lessThanOrEqualTo(852 - 34));
    expect(tester.takeException(), isNull);
  });

  testWidgets('A1 lays out like the canvas at 390 x 844', (tester) async {
    await loadAppFonts();
    useCanvasPhone(tester);
    await pumpCoraApp(tester, auth: _signedIn());

    // 위 여백 72, 좌우 24. 로고 → 36 → 제목 → 12 → 설명 → 32 → 카드.
    final logo = tester.getRect(find.byType(CoraLogo));
    expect(logo.left, 24);
    expect(logo.top, 72);
    final title = tester.getRect(find.text('어떤 일로\n오셨나요?'));
    expect(title.left, 24);
    expect(title.top, closeTo(logo.bottom + 36, 0.5));
    // 제목 32px, 줄 높이 1.25, 두 줄.
    expect(title.height, closeTo(80, 0.5));
    final description = tester.getRect(
      find.text('고른 역할에 맞는 첫 화면을 보여드려요. 나중에 바꿀 수 있어요.'),
    );
    expect(description.left, 24);
    expect(description.top, closeTo(title.bottom + 12, 0.5));

    final store = tester.getRect(_card(_advertiserTitle));
    final creator = tester.getRect(_card(_creatorTitle));
    expect(store.top, closeTo(description.bottom + 32, 0.5));
    for (final card in [store, creator]) {
      expect([card.left, card.right], [16, 374]);
      expect(card.height, greaterThanOrEqualTo(92));
    }
    expect(creator.top - store.bottom, closeTo(10, 0.01));

    // 캔버스 NRole을 같은 글꼴로 브라우저에 그려 잰 값(390 x 844): 제목 145.5, 설명 237.5,
    // 첫 카드 317.5(높이 107.5), 아래 버튼 754. 카드가 셋이던 시안에서 둘로 줄어(2026-11-26
    // 회의) 둘째 카드는 첫 카드 아래 10에 온다. Flutter는 글자 줄 높이를 정수 픽셀로 맞춰서
    // (로고 38, 카드 108) 줄이 쌓일수록 최대 1.5까지 어긋난다. 엔진의 글자 배치 차이라 허용치를
    // 둔다.
    expect(title.top, closeTo(145.5, 1));
    expect(description.top, closeTo(237.5, 1));
    expect(store.top, closeTo(317.5, 1));
    expect(creator.top, closeTo(435, 1.5));
    for (final card in [store, creator]) {
      expect(card.height, closeTo(107.5, 1));
    }
    // 아래 버튼: 좌우 16, 높이 58. 그 아래에 둘러보기 줄(6 + 높이 44)이 있다(2026-11-12 캔버스. 줄이 생기기 전에는
    // 버튼이 754였다). 캔버스에는 없는 `회원 탈퇴` 줄(2026-12-11 G17, 소유자 확인 전)이 그 아래에 붙어 맨 아래가
    // 화면 아래에서 32다. 버튼과 둘러보기 줄은 그만큼 위로 올라간다.
    final button = tester.getRect(find.byType(CoraPrimaryButton));
    expect([button.left, button.right], [16, 374]);
    expect(button.height, 58);
    expect(button.bottom, 844 - 32 - 50 - _withdrawRow);
    expect(button.top, 704 - _withdrawRow);
    final browseRow = tester.getRect(
      find
          .ancestor(
            of: find.text('등록 없이 먼저 둘러보기'),
            matching: find.byType(SizedBox),
          )
          .first,
    );
    expect([browseRow.left, browseRow.right], [16, 374]);
    expect(browseRow.bottom, 844 - 32 - _withdrawRow);
    expect(creator.bottom, lessThan(button.top));

    // 카드 안: 안쪽 여백 18·20, 원 24가 오른쪽 끝에서 20.
    final dot = tester.getRect(
      find.descendant(
        of: _card(_advertiserTitle),
        matching: find.byKey(CoraSelectCard.dotKey),
      ),
    );
    expect(dot.size, const Size(24, 24));
    expect(dot.right, closeTo(store.right - 20, 0.01));
    expect(dot.center.dy, closeTo(store.center.dy, 0.01));
    final overline = tester.getRect(find.text('일을 맡기는 쪽').first);
    expect(overline.left, closeTo(store.left + 20, 0.01));
    expect(overline.top, closeTo(store.top + 18, 0.01));
  });

  testWidgets('A1 uses the canvas light values', (tester) async {
    await _pumpA1(tester);
    final c = CoraColors.light;

    expect(
      tester.widget<Scaffold>(find.byType(Scaffold).last).backgroundColor,
      anyOf(isNull, c.background),
    );
    expect(_buttonColor(tester), c.accent);
    final label = _styleOf(tester, find.text('가게 링크로 시작하기'));
    expect(label.color, const Color(0xFF1F2A00));
    expect(label.fontSize, 16);
    expect(label.fontWeight, FontWeight.w700);
    final title = _styleOf(tester, find.text('어떤 일로\n오셨나요?'));
    expect(title.color, c.text);
    expect(title.fontSize, 32);
    expect(title.fontWeight, FontWeight.w900);
    expect(
      _styleOf(tester, find.text('고른 역할에 맞는 첫 화면을 보여드려요. 나중에 바꿀 수 있어요.')).color,
      c.textSecondary,
    );
  });

  testWidgets('renders in dark theme with the canvas dark values', (
    tester,
  ) async {
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
    await _pumpA1(tester);
    final c = CoraColors.dark;

    expect(tester.takeException(), isNull);
    // 선택한 카드(DarkNRole 2026-11-12): #33363D 바탕에 밝은 글자(#F2F3F5), 원은 라임(#C6FF3D).
    expect(_cardColor(tester, _advertiserTitle), const Color(0xFF33363D));
    expect(
      _styleOf(tester, find.text(_advertiserTitle)).color,
      const Color(0xFFF2F3F5),
    );
    expect(_dotColor(tester, _advertiserTitle), const Color(0xFFC6FF3D));
    // 고르지 않은 카드: #2A2D33 바탕에 밝은 글자, 원도 #2A2D33.
    expect(_cardColor(tester, _creatorTitle), const Color(0xFF2A2D33));
    expect(
      _styleOf(tester, find.text(_creatorTitle)).color,
      const Color(0xFFF2F3F5),
    );
    expect(_dotColor(tester, _creatorTitle), const Color(0xFF2A2D33));
    // 아래 버튼: 다크에서도 라임(#C6FF3D)에 #1F2A00 글자, 굵기 700(DarkNRole).
    expect(_buttonColor(tester), const Color(0xFFC6FF3D));
    final label = _styleOf(tester, find.text('가게 링크로 시작하기'));
    expect(label.color, const Color(0xFF1F2A00));
    expect(label.fontWeight, FontWeight.w700);
    // 설명 #A0A4AD, 로고 글자 #F2F3F5.
    expect(
      _styleOf(tester, find.text('고른 역할에 맞는 첫 화면을 보여드려요. 나중에 바꿀 수 있어요.')).color,
      const Color(0xFFA0A4AD),
    );
    expect(_styleOf(tester, find.text('cora')).color, c.text);
    expect(_styleOf(tester, find.text('cora')).color, const Color(0xFFF2F3F5));
  });
}
