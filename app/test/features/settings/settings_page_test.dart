import 'package:cora/core/browser/in_app_browser.dart';
import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/features/auth/domain/auth_repository_provider.dart';
import 'package:cora/features/auth/presentation/pages/phone_verify_page.dart';
import 'package:cora/features/creator_profile/presentation/pages/edit_profile_page.dart';
import 'package:cora/features/keep/domain/keep_repository.dart';
import 'package:cora/features/notifications/presentation/notification_routes.dart';
import 'package:cora/features/settings/domain/settings_repository.dart';
import 'package:cora/features/settings/domain/settings_summary.dart';
import 'package:cora/features/settings/presentation/pages/settings_page.dart';
import 'package:cora/features/settings/presentation/settings_text.dart';
import 'package:cora/features/store_home/presentation/pages/store_me_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_in_app_browser.dart';
import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../auth/fake_auth_repository.dart';
import '../keep/fake_keep_repository.dart';
import '../store_browse/creator_app_harness.dart' show pumpCreatorApp, topPath;
import '../store_home/store_home_harness.dart' show pumpStoreHome;
import 'fake_settings_repository.dart';

const _phone = '01000000003';

FakeAuthRepository _auth(WidgetTester tester) =>
    containerOf(tester).read(authRepositoryProvider) as FakeAuthRepository;

/// 로그인한 크리에이터 홈 위에 설정을 밀어 연다. 번호는 시험용 가짜다.
Future<FakeSettingsRepository> _openCreatorSettings(
  WidgetTester tester, {
  FakeSettingsRepository? repo,
  FakeInAppBrowser? browser,
  bool smallPhoneLargeText = false,
  bool dark = false,
}) async {
  if (dark) {
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
  }
  final fake = repo ?? FakeSettingsRepository();
  await pumpCreatorApp(
    tester,
    smallPhoneLargeText: smallPhoneLargeText,
    overrides: [
      settingsRepositoryProvider.overrideWithValue(fake),
      keepRepositoryProvider.overrideWithValue(FakeKeepRepository()),
      inAppBrowserProvider.overrideWithValue(browser ?? FakeInAppBrowser()),
    ],
  );
  _auth(tester).currentPhone = _phone;
  routerOf(tester).push(AppRoutes.settings);
  await tester.pumpAndSettle();
  return fake;
}

Finder _row(SettingsRowId id) => find.byKey(SettingsPage.rowKey(id));

Future<void> _tapRow(WidgetTester tester, SettingsRowId id) async {
  await tester.ensureVisible(_row(id));
  await tester.pumpAndSettle();
  // 줄 가운데는 글자 사이의 빈 곳일 수 있어 제목 글자를 누른다.
  await tester.tap(
    find.descendant(of: _row(id), matching: find.byType(Text)).first,
  );
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(loadAppFonts);

  testWidgets('shows the creator card and values from a fake repository', (
    tester,
  ) async {
    await _openCreatorSettings(tester);

    expect(topPath(tester), AppRoutes.settings);
    expect(find.byType(SettingsPage), findsOneWidget);
    expect(find.text('설정'), findsOneWidget);
    expect(find.text('서윤'), findsOneWidget);
    expect(find.text('크리에이터 · @seoyun'), findsOneWidget);
    expect(find.text('프로필 수정'), findsOneWidget);
    for (final header in ['계정', '협업', '도움']) {
      expect(find.text(header), findsOneWidget);
    }
    expect(find.text('4개 켜짐'), findsOneWidget);
    expect(find.text('국민 ****12'), findsOneWidget);
    expect(find.text('3'), findsOneWidget);
    expect(find.text('010-****-0003'), findsOneWidget);
    expect(find.text('다시 만나고 싶은 광고주'), findsOneWidget);
    expect(find.text('로그아웃'), findsOneWidget);
    expect(find.text('회원 탈퇴'), findsOneWidget);
    expect(find.textContaining('[제안]'), findsNothing);
  });

  testWidgets('shows a retry when the summary cannot be read', (tester) async {
    final repo = FakeSettingsRepository()..failFetch = true;
    await _openCreatorSettings(tester, repo: repo);

    expect(find.text(SettingsText.loadFailed), findsOneWidget);
    expect(find.text('다시 시도'), findsOneWidget);

    repo.failFetch = false;
    await tester.tap(find.text('다시 시도'));
    await tester.pumpAndSettle();

    expect(find.text('서윤'), findsOneWidget);
  });

  // 캔버스 줄은 content-box라 최소 48/52에 안쪽 4/6이 더해진 56/64로 그려진다.
  testWidgets('uses 56 high rows in light (48 content plus 4 padding)', (
    tester,
  ) async {
    await _openCreatorSettings(tester);

    expect(tester.getSize(_row(SettingsRowId.role)).height, 56);
    expect(tester.getSize(_row(SettingsRowId.legal)).height, 56);
  });

  testWidgets('uses 64 high rows in dark (52 content plus 6 padding)', (
    tester,
  ) async {
    await _openCreatorSettings(tester, dark: true);

    expect(tester.getSize(_row(SettingsRowId.role)).height, 64);
    expect(tester.getSize(_row(SettingsRowId.legal)).height, 64);
  });

  // 값이 있든 없든 화살표는 줄 오른쪽 끝(안쪽 16)에 붙어야 한다.
  testWidgets('pins the chevron to the right edge with or without a value', (
    tester,
  ) async {
    await _openCreatorSettings(tester);

    Finder chevronOf(SettingsRowId id) => find.descendant(
      of: _row(id),
      matching: find.byWidgetPredicate(
        (w) => w is CustomPaint && w.size == const Size.square(16),
      ),
    );
    final withValue = tester.getRect(chevronOf(SettingsRowId.phone));
    final withoutValue = tester.getRect(chevronOf(SettingsRowId.help));
    final rowRight = tester.getRect(_row(SettingsRowId.phone)).right;

    expect(withValue.right, withoutValue.right);
    expect(withValue.right, rowRight - 16);
    // 값 글자는 화살표 바로 왼쪽(간격 10)에 붙는다.
    final value = find.descendant(
      of: _row(SettingsRowId.phone),
      matching: find.text('010-****-0003'),
    );
    expect(tester.getRect(value).right, withValue.left - 10);
  });

  // 제목이 줄 폭을 다 쓰므로 긴 제목도 393 폭에서 한 줄이다.
  testWidgets('keeps the long advertiser-side title on one line at 393 wide', (
    tester,
  ) async {
    await pumpStoreHome(
      tester,
      overrides: [
        settingsRepositoryProvider.overrideWithValue(
          FakeSettingsRepository(summary: storeSummary),
        ),
      ],
    );
    _auth(tester).currentPhone = _phone;
    tester.view.physicalSize = const Size(393 * 3, 852 * 3);
    routerOf(tester).push(AppRoutes.settings);
    await tester.pumpAndSettle();

    final title = find.text('다시 만나고 싶은 크리에이터');
    expect(title, findsOneWidget);
    await tester.ensureVisible(title);
    await tester.pumpAndSettle();
    expect(tester.getSize(find.byType(SettingsPage)).width, 393);
    // 한 줄이면 글자 높이는 줄 높이 하나(15 글자 기준 한 줄)다.
    final oneLine = tester.renderObject<RenderParagraph>(title);
    expect(oneLine.size.height, lessThan(oneLine.text.style!.fontSize! * 2));
  });

  group('opens each row destination for a creator', () {
    final destinations = <SettingsRowId, String>{
      SettingsRowId.instagram: AppRoutes.creatorInstagram,
      SettingsRowId.phone: AppRoutes.settingsPhone,
      SettingsRowId.notifications: NotificationRoutes.settings,
      SettingsRowId.wallet: NotificationRoutes.wallet,
      SettingsRowId.keep: AppRoutes.keep,
      SettingsRowId.help: AppRoutes.help,
    };
    for (final entry in destinations.entries) {
      testWidgets('${entry.key.name} opens ${entry.value}', (tester) async {
        await _openCreatorSettings(tester);

        await _tapRow(tester, entry.key);

        expect(topPath(tester), entry.value);
      });
    }

    testWidgets('the phone row opens the change mode of E2 for a creator', (
      tester,
    ) async {
      await _openCreatorSettings(tester);

      await _tapRow(tester, SettingsRowId.phone);

      expect(find.byType(PhoneVerifyPage), findsOneWidget);
    });

    testWidgets('role opens the role screen', (tester) async {
      await _openCreatorSettings(tester);

      await _tapRow(tester, SettingsRowId.role);

      expect(currentPath(tester), AppRoutes.role);
    });

    testWidgets('legal opens the terms in the in-app browser', (tester) async {
      final browser = FakeInAppBrowser();
      await _openCreatorSettings(tester, browser: browser);

      await _tapRow(tester, SettingsRowId.legal);

      expect(browser.opened.single.toString(), 'https://cora.example/legal');
      expect(topPath(tester), AppRoutes.settings);
    });

    testWidgets('the card opens the profile editor', (tester) async {
      await _openCreatorSettings(tester);

      await tester.tap(find.byKey(SettingsPage.cardKey));
      await tester.pumpAndSettle();

      expect(topPath(tester), AppRoutes.creatorProfileEditor);
      expect(find.byType(EditProfilePage), findsOneWidget);
    });

    testWidgets('withdraw opens the account deletion confirmation', (
      tester,
    ) async {
      await _openCreatorSettings(tester);

      await tester.ensureVisible(find.byKey(SettingsPage.withdrawKey));
      await tester.tap(find.byKey(SettingsPage.withdrawKey));
      await tester.pumpAndSettle();

      expect(topPath(tester), AppRoutes.accountDeletion);
    });
  });

  testWidgets('reads the summary again after coming back from a screen', (
    tester,
  ) async {
    final repo = await _openCreatorSettings(tester);
    final before = repo.fetchCalls;

    await _tapRow(tester, SettingsRowId.notifications);
    repo.summary = SettingsSummary(
      role: creatorSummary.role,
      roleLabel: creatorSummary.roleLabel,
      card: creatorSummary.card,
      instagramHandle: creatorSummary.instagramHandle,
      notificationsOn: 2,
      payoutAccount: creatorSummary.payoutAccount,
      keepCount: creatorSummary.keepCount,
      keepLabel: creatorSummary.keepLabel,
    );
    routerOf(tester).pop();
    await tester.pumpAndSettle();

    expect(repo.fetchCalls, before + 1);
    expect(find.text('2개 켜짐'), findsOneWidget);
    expect(find.text('4개 켜짐'), findsNothing);
  });

  testWidgets('shows a notice after the phone was changed', (tester) async {
    final repo = await _openCreatorSettings(tester);
    final before = repo.fetchCalls;

    await _tapRow(tester, SettingsRowId.phone);
    _auth(tester).currentPhone = '01000000013';
    routerOf(tester).pop(true);
    await tester.pumpAndSettle();

    expect(find.text('휴대폰 번호를 바꿨어요.'), findsOneWidget);
    expect(find.text('010-****-0013'), findsOneWidget);
    expect(find.text('010-****-0003'), findsNothing);
    expect(repo.fetchCalls, before + 1);

    // 3초 뒤에는 사라진다.
    await tester.pump(const Duration(seconds: 4));
    await tester.pumpAndSettle();
    expect(find.text('휴대폰 번호를 바꿨어요.'), findsNothing);
  });

  testWidgets('shows no notice when the phone change was left', (tester) async {
    await _openCreatorSettings(tester);

    await _tapRow(tester, SettingsRowId.phone);
    routerOf(tester).pop();
    await tester.pumpAndSettle();

    expect(find.text('휴대폰 번호를 바꿨어요.'), findsNothing);
  });

  testWidgets('signs out from the bottom link without a confirmation', (
    tester,
  ) async {
    await _openCreatorSettings(tester);
    final auth = _auth(tester);

    await tester.tap(find.byKey(SettingsPage.signOutKey));
    await tester.pumpAndSettle();

    expect(auth.signOutCalls, 1);
    expect(currentPath(tester), AppRoutes.login);
  });

  testWidgets('goes back to where settings was opened from', (tester) async {
    await _openCreatorSettings(tester);

    await tester.tap(find.bySemanticsLabel('뒤로'));
    await tester.pumpAndSettle();

    expect(topPath(tester), AppRoutes.creator);
  });

  testWidgets('does not overflow at 1.3x text scale', (tester) async {
    await _openCreatorSettings(tester, smallPhoneLargeText: true);

    expect(tester.takeException(), isNull);
    // 길면 스크롤해서 맨 아래까지 닿는다.
    await tester.ensureVisible(find.byKey(SettingsPage.withdrawKey));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.text('회원 탈퇴'), findsOneWidget);
  });

  group('for an advertiser', () {
    testWidgets('shows only the advertiser rows and opens the store page', (
      tester,
    ) async {
      await pumpStoreHome(
        tester,
        overrides: [
          settingsRepositoryProvider.overrideWithValue(
            FakeSettingsRepository(summary: storeSummary),
          ),
        ],
      );
      _auth(tester).currentPhone = _phone;
      routerOf(tester).push(AppRoutes.settings);
      await tester.pumpAndSettle();

      expect(find.text('한그릇 라멘'), findsOneWidget);
      expect(find.text('연결된 계정'), findsNothing);
      expect(find.text('정산 계좌와 내역'), findsNothing);
      expect(find.text('다시 만나고 싶은 크리에이터'), findsOneWidget);

      await tester.tap(find.byKey(SettingsPage.cardKey));
      await tester.pumpAndSettle();

      expect(topPath(tester), AppRoutes.storePage);
    });

    testWidgets('opens settings from the store me page', (tester) async {
      await pumpStoreHome(
        tester,
        overrides: [
          settingsRepositoryProvider.overrideWithValue(
            FakeSettingsRepository(summary: storeSummary),
          ),
        ],
      );
      await tester.tap(find.bySemanticsLabel('내 가게'));
      await tester.pumpAndSettle();
      expect(find.byType(StoreMePage), findsOneWidget);

      await tester.tap(find.text('설정'));
      await tester.pumpAndSettle();

      expect(topPath(tester), AppRoutes.settings);
      expect(find.byType(SettingsPage), findsOneWidget);
    });
  });

  testWidgets('opens settings from the creator profile menu', (tester) async {
    await pumpCreatorApp(
      tester,
      overrides: [
        settingsRepositoryProvider.overrideWithValue(FakeSettingsRepository()),
      ],
    );
    await openProfileMenu(tester);
    expect(topPath(tester), AppRoutes.profile);
    // 설정 줄은 다른 줄을 밀어내지 않고 보관함 다음에 온다.
    for (final label in ['대표 게시물', '보관함', '설정', '역할 다시 고르기', '로그아웃']) {
      expect(find.text(label), findsOneWidget);
    }

    await tester.tap(find.text('설정'));
    await tester.pumpAndSettle();

    expect(topPath(tester), AppRoutes.settings);
    expect(find.byType(SettingsPage), findsOneWidget);
  });
}
