import 'dart:io';

import 'package:cora/features/demo/demo_app.dart';
import 'package:cora/features/demo/demo_paths.dart';
import 'package:cora/features/demo/demo_role.dart';
import 'package:cora/features/demo/demo_router.dart';
import 'package:cora/features/demo/shared/demo_ui.dart';
import 'package:cora/features/demo/shared/demo_collab_rules.dart';
import 'package:cora/features/demo/shared/demo_delivery.dart';
import 'package:cora/features/demo/shared/demo_discovery_profile.dart';
import 'package:cora/features/demo/shared/demo_role_nav.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

/// 역할 둘(가게 사장님, 크리에이터)을 E1부터 따라가며 어느 화면에서도 다른 역할 전용 화면이 나오지 않는지 확인한다.
Future<void> _loadFonts() async {
  final loader = FontLoader('NotoSansKR');
  for (final w in ['Regular', 'Medium', 'Bold', 'Black']) {
    loader.addFont(rootBundle.load('assets/fonts/NotoSansKR-$w.otf'));
  }
  await loader.load();
}

/// 시연 화면 소스의 캔버스 링크(`'X.dc.html'`)를 화면 경로별로 모은다. 주석 줄은 뺀다.
/// 화면 경로는 `g*_routes.dart`의 `path: DemoPaths.x … XPage(` 짝과 `class XPage`가 있는 파일로 찾는다.
/// 화면이 아닌 파일의 링크는 [_navFile](역할별 하단 메뉴) 말고는 없어야 한다.
const _demoDir = 'lib/features/demo';
const _navFile = '$_demoDir/shared/demo_role_nav.dart';

Map<String, Set<String>> _canvasLinksByScreen() {
  final pathValues = {
    for (final m in RegExp(
      r"static const (\w+) = '([^']+)';",
    ).allMatches(File('$_demoDir/demo_paths.dart').readAsStringSync()))
      m.group(1)!: m.group(2)!,
  };
  final files = Directory(_demoDir)
      .listSync(recursive: true)
      .whereType<File>()
      .where((f) => f.path.endsWith('.dart'))
      .toList();
  final pageOfClass = <String, String>{};
  for (final f in files) {
    for (final m in RegExp(
      r'^class (\w+Page) extends',
      multiLine: true,
    ).allMatches(f.readAsStringSync())) {
      pageOfClass[m.group(1)!] = f.path;
    }
  }
  final screenOfFile = <String, String>{};
  for (final f in files.where((f) => f.path.endsWith('_routes.dart'))) {
    for (final m in RegExp(
      r'path: DemoPaths\.(\w+),\s*(?://[^\n]*\s*)*builder: [^;]*?(\w+Page)\(',
    ).allMatches(f.readAsStringSync())) {
      screenOfFile[pageOfClass[m.group(2)!]!] = pathValues[m.group(1)!]!;
    }
  }
  final links = <String, Set<String>>{};
  for (final f in files) {
    final found = <String>{};
    for (final line in f.readAsLinesSync()) {
      if (line.trimLeft().startsWith('//')) continue;
      for (final m in RegExp(r"'(\w+\.dc\.html)'").allMatches(line)) {
        found.add(m.group(1)!);
      }
    }
    if (found.isEmpty) continue;
    if (f.path == _navFile) continue;
    final screen = screenOfFile[f.path];
    expect(screen, isNotNull, reason: '${f.path}는 화면이 아닌데 캔버스 링크가 있다');
    links.putIfAbsent(screen!, () => {}).addAll(found);
  }
  return links;
}

/// 역할 밖 화면을 가리키지만 그 역할에서는 화면이 감춰 눌리지 않는 링크 `(역할, 화면 경로, 캔버스 링크)`.
/// 정적 링크 시험이 이것만 건너뛴다. 새로 생긴 역할 밖 링크는 되돌림 표(`_redirects`)에 넣거나, 정말 역할로 감춘다면
/// 여기에 적는다.
const _hiddenByRole = <(DemoRole, String, String)>{
  // A1: 카드를 고른 뒤 그 카드의 역할로 바꾸고 나서 링크를 따른다.
  (DemoRole.store, DemoPaths.role, 'Principles.dc.html'),
  (DemoRole.creator, DemoPaths.role, 'NNaverSearch.dc.html'),
  // F3: 역할별 줄 묶음(`_storeData`·`_creatorData`)만 보인다. 이 링크들은 다른 역할·역할 없음의 줄이다.
  (DemoRole.store, DemoPaths.proposals, 'NEscrow.dc.html'),
  (DemoRole.store, DemoPaths.proposals, 'NKeepList.dc.html'),
  (DemoRole.creator, DemoPaths.proposals, 'NPay.dc.html'),
  // E3: 알림은 demoCanOpen으로 거른다.
  (DemoRole.store, DemoPaths.notify, 'NOfferInbox.dc.html'),
  (DemoRole.store, DemoPaths.notify, 'NWallet.dc.html'),
  // E4: 크리에이터 줄(프로필 수정·연결된 계정·정산·보관함)은 사장님에게 없고, 가게 페이지 줄은 크리에이터에게 없다.
  (DemoRole.store, DemoPaths.settings, 'NEditProfile.dc.html'),
  (DemoRole.store, DemoPaths.settings, 'NInstagram.dc.html'),
  (DemoRole.store, DemoPaths.settings, 'NKeepList.dc.html'),
  (DemoRole.store, DemoPaths.settings, 'NWallet.dc.html'),
  (DemoRole.creator, DemoPaths.settings, 'NStorePage.dc.html'),
  // D3: 첨부 메뉴의 콘텐츠 카드는 demoCanOpen('NUpload')로 감춘다.
  (DemoRole.store, DemoPaths.chatThread, 'NUpload.dc.html'),
};

void main() {
  setUpAll(_loadFonts);

  // 시연 앱의 역할은 전역 값이라 테스트마다 비운다.
  setUp(() {
    demoRole.value = null;
    // 고른 납품일도 전역 값이라 처음으로 돌린다.
    resetDemoDelivery();
    resetDemoReservation();
    resetDemoDiscoveryProfile();
    demoRedirectFallbacks.clear();
  });
  tearDown(() => demoRole.value = null);

  Future<void> settle(WidgetTester tester) async {
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 800));
  }

  Future<void> start(WidgetTester tester, [String? path]) async {
    tester.view.physicalSize = const Size(390, 844) * 3;
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(const DemoApp());
    demoRouter.go(path ?? DemoPaths.login);
    await settle(tester);
  }

  Future<void> tapText(WidgetTester tester, String text) async {
    await tester.tap(find.text(text).last);
    await settle(tester);
  }

  Future<void> tapNav(WidgetTester tester, String label) async {
    await tester.tap(
      find.descendant(
        of: find.byType(DemoBottomNav),
        matching: find.text(label),
      ),
    );
    await settle(tester);
  }

  List<String> stack() => [
    for (final m in demoRouter.routerDelegate.currentConfiguration.matches)
      m.matchedLocation,
  ];
  String path() => stack().last;

  /// 쌓인 화면이 모두 지금 역할의 화면인가.
  void expectInRole(DemoRole role) {
    final allowed = demoAllowedPaths(role);
    for (final p in stack()) {
      expect(allowed, contains(p), reason: '$role 역할에 다른 역할의 화면 $p가 나왔다');
    }
  }

  Future<void> back(WidgetTester tester) async {
    demoRouter.pop();
    await settle(tester);
  }

  /// E1 → E2 → A1에서 역할 카드를 골라 그 역할의 첫 화면까지.
  Future<void> signIn(
    WidgetTester tester,
    String card,
    String cta,
    String firstPath,
  ) async {
    await start(tester);
    expect(path(), DemoPaths.login);
    await tapText(tester, '휴대폰 번호로 시작하기');
    expect(path(), DemoPaths.verify);
    await tapText(tester, '5');
    await tapText(tester, '6');
    await tapText(tester, '확인');
    expect(path(), DemoPaths.role);
    expect(demoRole.value, isNull);
    await tapText(tester, card);
    await tapText(tester, cta);
    expect(path(), firstPath);
    expect(stack().length, 1);
  }

  testWidgets('store owner stays inside store screens from E1 to logout', (
    tester,
  ) async {
    await signIn(tester, '내 가게를 알리고 싶어요', '가게 링크로 시작하기', DemoPaths.naverSearch);
    expect(demoRole.value, DemoRole.store);
    // 네이버에서 내 가게 찾기(N1) 아래의 링크로 A2를 연다.
    await tapText(tester, '링크로 시작하기');
    expect(path(), DemoPaths.storeLink);
    await tapText(tester, '가게 페이지 만들기');
    expect(path(), DemoPaths.storePage);
    await tapText(tester, 'AI로 직접 제작');
    expect(path(), DemoPaths.storeAI);
    await tapText(tester, '오퍼 만들기');
    expect(path(), DemoPaths.offer);
    await tapText(tester, '다음');
    await tapText(tester, '다음');
    // 2026-11-12 캔버스: A5 → F2 보내기 전 검토 → F3 제안함(함께 쓰는 화면).
    await tapText(tester, '검토하고 보내기');
    expect(path(), DemoPaths.reviewSend);
    await tapText(tester, '이 조건으로 보내기');
    expect(path(), DemoPaths.proposals);
    expectInRole(DemoRole.store);
    // 제안함에는 하단 메뉴가 없어 홈에서 메뉴를 확인한다.
    demoRouter.go(DemoPaths.storeHome);
    await settle(tester);

    // 하단 메뉴: 홈, 찾기, 대화, 오퍼, AI 글.
    for (final (label, target) in [
      ('찾기', DemoPaths.reels),
      ('오퍼', DemoPaths.offer),
      ('AI 글', DemoPaths.storeAI),
      ('홈', DemoPaths.storeHome),
    ]) {
      await tapNav(tester, label);
      expect(path(), target);
      expectInRole(DemoRole.store);
      // 오퍼 화면에는 하단 메뉴가 없어, 다음 칸은 홈에서 다시 시작한다.
      demoRouter.go(DemoPaths.storeHome);
      await settle(tester);
    }
    await tapNav(tester, '대화');
    expect(path(), DemoPaths.chatThread);
    expectInRole(DemoRole.store);
    await back(tester);
    expect(path(), DemoPaths.storeHome);

    // 설정: 크리에이터 줄이 없고 로그아웃하면 E1로, 역할도 비운다.
    demoRouter.push(DemoPaths.settings);
    await settle(tester);
    expect(find.text('가게 사장님'), findsWidgets);
    expect(find.text('연결된 계정'), findsNothing);
    expect(find.text('정산 계좌와 내역'), findsNothing);
    expect(find.text('다시 만나고 싶은 브랜드'), findsNothing);
    await tester.drag(find.byType(Scrollable).first, const Offset(0, -600));
    await settle(tester);
    await tapText(tester, '로그아웃');
    expect(path(), DemoPaths.login);
    expect(demoRole.value, isNull);
    expect(demoRedirectFallbacks, isEmpty);
  });

  testWidgets('creator stays inside creator screens from E1 to logout', (
    tester,
  ) async {
    await signIn(tester, '콘텐츠를 만들고 싶어요', '내 협업 원칙 정하기', DemoPaths.principles);
    expect(demoRole.value, DemoRole.creator);
    await tapText(tester, '나중에');
    expect(path(), DemoPaths.creatorDiscover);
    expectInRole(DemoRole.creator);

    // 하단 메뉴: 발견, 관심(보관함), 대화, 협업(받은 오퍼), 프로필.
    await tapNav(tester, '관심');
    expect(path(), DemoPaths.keepList);
    expectInRole(DemoRole.creator);
    await back(tester);
    await tapNav(tester, '대화');
    expect(path(), DemoPaths.chat);
    expectInRole(DemoRole.creator);
    await back(tester);
    await tapNav(tester, '협업');
    expect(path(), DemoPaths.offerInbox);
    expectInRole(DemoRole.creator);
    // A6 수락하기는 크리에이터의 에스크로(A7)로 간다. 가게 결제(A8)가 아니다.
    await tapText(tester, '수락하기');
    expect(path(), DemoPaths.escrow);
    expectInRole(DemoRole.creator);
    // 초안 검토(14)는 브랜드 계약의 화면이라 크리에이터의 가게 오퍼에서는 A7에 머물며 제출 완료가 된다.
    await tapText(tester, '콘텐츠 링크 제출');
    expect(path(), DemoPaths.escrow);
    expect(find.text('링크를 제출했어요'), findsOneWidget);
    await back(tester);
    await tapNav(tester, '프로필');
    expect(path(), DemoPaths.profile);
    expectInRole(DemoRole.creator);

    demoRouter.push(DemoPaths.settings);
    await settle(tester);
    expect(find.text('연결된 계정'), findsOneWidget);
    expect(find.text('정산 계좌와 내역'), findsOneWidget);
    await tester.drag(find.byType(Scrollable).first, const Offset(0, -600));
    await settle(tester);
    await tapText(tester, '로그아웃');
    expect(path(), DemoPaths.login);
    expect(demoRole.value, isNull);
    expect(demoRedirectFallbacks, isEmpty);
  });

  testWidgets('switching role from settings changes the menu and the screens', (
    tester,
  ) async {
    await start(tester, DemoPaths.role);
    await tapText(tester, '콘텐츠를 만들고 싶어요');
    await tapText(tester, '내 협업 원칙 정하기');
    demoRouter.push(DemoPaths.settings);
    await settle(tester);
    await tapText(tester, '역할 전환');
    expect(path(), DemoPaths.role);
    await tapText(tester, '내 가게를 알리고 싶어요');
    await tapText(tester, '가게 링크로 시작하기');
    expect(path(), DemoPaths.naverSearch);
    expect(demoRole.value, DemoRole.store);
    expect(stack().length, 1);
  });

  testWidgets('without a role the canvas links are followed unchanged', (
    tester,
  ) async {
    // 경로로 바로 연 화면 확인이 깨지지 않게, 역할이 없으면 화면을 가리지 않는다.
    await start(tester, DemoPaths.offer);
    await tapText(tester, '다음');
    await tapText(tester, '다음');
    await tapText(tester, '검토하고 보내기');
    expect(path(), DemoPaths.reviewSend);
  });

  test('demo roles are store and creator only', () {
    expect(DemoRole.values, [DemoRole.store, DemoRole.creator]);
  });

  test('deleted brand and contract screens have no demo route', () {
    final routes = {
      for (final r in demoRouter.configuration.routes)
        if (r is GoRoute) r.path,
    };
    // 화면 전체를 도는 시험이 모든 경로를 그리도록, 라우터의 경로와 DemoPaths.all이 같다.
    expect(routes, DemoPaths.all.toSet());
    for (final gone in [
      '/brand-discover',
      '/pass',
      '/likes',
      '/compare',
      '/match',
      '/terms',
      '/creator-view',
      '/campaign',
      '/progress',
      '/review',
      '/guide',
      '/contract',
    ]) {
      expect(routes, isNot(contains(gone)));
    }
  });

  test(
    'every canvas link resolves to an existing demo route for every role and no role',
    () {
      final routes = {
        for (final r in demoRouter.configuration.routes)
          if (r is GoRoute) r.path,
      };
      final links = _canvasLinksByScreen();
      expect(links, isNotEmpty);
      final skipped = <(DemoRole, String, String)>{};
      for (final role in <DemoRole?>[null, ...DemoRole.values]) {
        demoRole.value = role;
        final reached = <String, String>{};
        void check(String from, String file) {
          // 캔버스 이름이 시연 경로에 없으면 forCanvas가 조용히 로그인으로 보내므로, 지운 이름 표에 있어야 한다.
          final name = file.replaceAll('.dc.html', '').replaceFirst('Dark', '');
          final retired = demoIsRetiredCanvas(file);
          if (!retired) {
            expect(
              DemoPaths.forCanvas(file) != DemoPaths.login || name == 'NLogin',
              isTrue,
              reason: '$file은 시연 경로가 없다',
            );
          }
          final wanted = demoPathForCanvas(file);
          // 역할 밖 화면을 가리키지만 그 역할에서는 화면이 감춰서 눌릴 일이 없는 링크만 건너뛴다(목록에 적힌 것만).
          // 그 밖의 역할 밖 링크는 모두 demoResolvePath를 거쳐야 하고, 되돌림 표에 없으면 fallback에 남아 실패한다.
          if (role != null &&
              !retired &&
              !demoAllowedPaths(role).contains(wanted) &&
              _hiddenByRole.contains((role, from, file))) {
            skipped.add((role, from, file));
            return;
          }
          final to = demoResolvePath(from, wanted);
          reached['$from>$file'] = to;
          expect(routes, contains(to), reason: '${role?.name} $from>$file');
          if (role != null) {
            expect(
              demoAllowedPaths(role),
              contains(to),
              reason: '${role.name} $from>$file',
            );
          }
        }

        for (final MapEntry(key: from, value: files) in links.entries) {
          // 역할이 열 수 없는 화면의 링크는 그 역할에서 눌릴 일이 없다.
          if (role != null && !demoAllowedPaths(role).contains(from)) continue;
          for (final file in files) {
            check(from, file);
          }
        }
        for (final r in role == null ? DemoRole.values : [role]) {
          for (final item in demoRoleNavItems(r, 0)) {
            check('', item.canvasFile);
          }
        }
        // 소스에서 모은 링크가 실제로 화면별로 잡혔는지 몇 개를 짚어 본다.
        switch (role) {
          case null:
            expect(
              reached['${DemoPaths.role}>CreatorDiscover.dc.html'],
              DemoPaths.creatorDiscover,
            );
          case DemoRole.store:
            // 12(가게 판본)로 가는 사장님 링크: F3 `응답하기`, F8 `판본 3 보기`, D3 `제안 보기`·콘텐츠 카드(10 → 12).
            for (final from in [
              '${DemoPaths.proposals}>Agreement.dc.html',
              '${DemoPaths.states}>Agreement.dc.html',
              '${DemoPaths.chatThread}>Agreement.dc.html',
              '${DemoPaths.chatThread}>Proposal.dc.html',
            ]) {
              expect(reached[from], DemoPaths.agreement, reason: from);
            }
            expect(
              reached['${DemoPaths.storeHome}>NCreatorView.dc.html'],
              DemoPaths.creatorProfile,
            );
          case DemoRole.creator:
            expect(
              reached['${DemoPaths.creatorDiscover}>NCampaign.dc.html'],
              DemoPaths.storeView,
            );
            expect(
              reached['${DemoPaths.retro}>Review.dc.html'],
              DemoPaths.escrow,
            );
            expect(
              reached['${DemoPaths.chatThread}>Agreement.dc.html'],
              DemoPaths.reviewSend,
            );
        }
      }
      demoRole.value = null;
      expect(demoRedirectFallbacks, isEmpty, reason: '표에 없는 링크가 역할 홈으로 떨어졌다');
      // 감춤 목록에 화면에서 사라진 링크가 남지 않게 한다.
      expect(skipped, _hiddenByRole);
    },
  );

  test('retired canvas links go to the replacement screen for each role', () {
    const expected = <String, (String, String)>{
      // 캔버스 이름: (가게, 크리에이터)
      'Main': (DemoPaths.storeHome, DemoPaths.creatorDiscover),
      'Pass': (DemoPaths.storeHome, DemoPaths.creatorDiscover),
      'Likes': (DemoPaths.storeHome, DemoPaths.keepList),
      'Compare': (DemoPaths.storeHome, DemoPaths.creatorDiscover),
      'Match': (DemoPaths.storeHome, DemoPaths.chat),
      'Terms': (DemoPaths.storeHome, DemoPaths.proposal),
      'NCreatorView': (DemoPaths.creatorProfile, DemoPaths.creatorDiscover),
      'NCampaign': (DemoPaths.storeHome, DemoPaths.storeView),
      'Progress': (DemoPaths.storeHome, DemoPaths.escrow),
      'Review': (DemoPaths.storeHome, DemoPaths.escrow),
      'Guide': (DemoPaths.storeHome, DemoPaths.storeView),
      'NContract': (DemoPaths.storeHome, DemoPaths.escrow),
    };
    for (final MapEntry(key: name, value: (store, creator))
        in expected.entries) {
      for (final file in ['$name.dc.html', 'Dark$name.dc.html']) {
        expect(demoIsRetiredCanvas(file), isTrue, reason: file);
        demoRole.value = null;
        expect(demoPathForCanvas(file), DemoPaths.role, reason: file);
        demoRole.value = DemoRole.store;
        expect(demoPathForCanvas(file), store, reason: file);
        demoRole.value = DemoRole.creator;
        expect(demoPathForCanvas(file), creator, reason: file);
        // 지운 화면은 알림 줄처럼 "열 수 있는가"로 고르는 곳에서 빠진다.
        expect(demoCanOpen(file), isFalse, reason: file);
      }
    }
    demoRole.value = null;
    expect(demoIsRetiredCanvas('NStoreHome.dc.html'), isFalse);
    expect(demoPathForCanvas('NStoreHome.dc.html'), DemoPaths.storeHome);
  });

  test(
    'the restored 12 is a store screen and creator links to it go to F2',
    () {
      for (final file in ['Agreement.dc.html', 'DarkAgreement.dc.html']) {
        expect(demoIsRetiredCanvas(file), isFalse, reason: file);
        expect(demoPathForCanvas(file), DemoPaths.agreement, reason: file);
        demoRole.value = DemoRole.store;
        expect(demoCanOpen(file), isTrue, reason: file);
        expect(
          demoResolvePath(DemoPaths.proposals, demoPathForCanvas(file)),
          DemoPaths.agreement,
        );
        // 크리에이터가 보던 12는 브랜드 계약 판본이었다. 가게 판본은 크리에이터가 열지 않고 F2로 간다.
        demoRole.value = DemoRole.creator;
        expect(demoCanOpen(file), isFalse, reason: file);
        expect(
          demoResolvePath(DemoPaths.chatThread, demoPathForCanvas(file)),
          DemoPaths.reviewSend,
        );
        demoRole.value = null;
      }
      expect(demoRedirectFallbacks, isEmpty);
    },
  );

  testWidgets('A1 browse without a role lands on creator discover', (
    tester,
  ) async {
    await start(tester, DemoPaths.role);
    await tapText(tester, '등록 없이 먼저 둘러보기');
    expect(path(), DemoPaths.creatorDiscover);
    expect(stack(), [DemoPaths.creatorDiscover]);
    expect(demoRole.value, isNull);
    expect(demoRedirectFallbacks, isEmpty);
  });

  testWidgets('A1 browse with a role still goes to that role home', (
    tester,
  ) async {
    for (final (role, home) in [
      (DemoRole.store, DemoPaths.storeHome),
      (DemoRole.creator, DemoPaths.creatorDiscover),
    ]) {
      demoRole.value = role;
      await start(tester, DemoPaths.role);
      await tapText(tester, '등록 없이 먼저 둘러보기');
      expect(path(), home, reason: role.name);
      expect(stack(), [home], reason: role.name);
      expect(demoRole.value, role);
    }
    expect(demoRedirectFallbacks, isEmpty);
  });

  testWidgets('demo A1 shows two cards with the advertiser copy', (
    tester,
  ) async {
    await start(tester, DemoPaths.role);
    expect(find.text('일을 맡기는 쪽'), findsOneWidget);
    expect(find.text('내 가게를 알리고 싶어요'), findsOneWidget);
    expect(find.text('식당, 카페, 미용실, 공방부터 팝업 스토어까지'), findsOneWidget);
    expect(find.text('일을 하는 쪽'), findsOneWidget);
    expect(find.text('콘텐츠를 만들고 싶어요'), findsOneWidget);
    expect(find.text('브랜드 제품을 알리고 싶어요'), findsNothing);
    expect(find.text('가게를 알리고 싶어요'), findsNothing);
  });

  testWidgets('creator discover campaign card opens the store offer detail', (
    tester,
  ) async {
    demoRole.value = DemoRole.creator;
    await start(tester, DemoPaths.creatorDiscover);
    // 첫 카드는 캔버스의 모아 스튜디오 캠페인 카드다(캔버스 링크 `NCampaign.dc.html`). 소유자 결정(2026-11-29)으로
    // 가게 '모퉁이 카페'의 예시이고, 누르면 D2가 그 가게로 열린다.
    expect(find.textContaining('라테 한 잔의 오후'), findsWidgets);
    expect(find.text('모퉁이 카페'), findsWidgets);
    expect(find.text('모아 스튜디오'), findsNothing);
    // 카드 누름은 뜬 지 0.7초(실제 시각)가 지나야 받으므로, 시험에서는 누름 처리기를 바로 부른다.
    tester
        .widget<DemoCardGestures>(find.byType(DemoCardGestures).first)
        .onTap!();
    await settle(tester);
    expect(path(), DemoPaths.storeView);
    expect(find.text('모퉁이 카페'), findsOneWidget);
    expect(find.text('카페, 성수동'), findsOneWidget);
    expectInRole(DemoRole.creator);
    expect(demoRedirectFallbacks, isEmpty);
  });

  // 화면마다 눌 수 있는 곳을 하나씩 눌러, 어디로 가든 역할 안의 화면인지 확인한다.
  // 새 링크가 역할 홈으로 떨어지는 대비책에 걸리면 [demoRedirectFallbacks]에 남으므로 그것도 실패다.
  for (final role in DemoRole.values) {
    // A1은 역할을 새로 고르는 화면이라 누르면 역할이 바뀐다. 위의 흐름 시험이 다룬다.
    for (final screen in demoAllowedPaths(role).difference({DemoPaths.role})) {
      testWidgets('every tap on $screen as ${role.name} stays in the role', (
        tester,
      ) async {
        demoRole.value = role;
        await start(tester, screen);
        // 같은 화면을 다시 열 때마다 처음 상태에서 시작한다.
        Future<void> reopen() async {
          // 로그아웃 줄을 누르면 역할이 비므로 매번 다시 정한다.
          demoRole.value = role;
          demoRouter.go(DemoPaths.help);
          await settle(tester);
          demoRouter.go(screen);
          await settle(tester);
        }

        final taps = tester
            .widgetList<GestureDetector>(find.byType(GestureDetector))
            .where((g) => g.onTap != null)
            .length;
        final cards = find.byType(DemoCardGestures).evaluate().length;
        for (var i = 0; i < taps + cards; i++) {
          await reopen();
          if (i < taps) {
            final all = tester
                .widgetList<GestureDetector>(find.byType(GestureDetector))
                .where((g) => g.onTap != null)
                .toList();
            if (i >= all.length) continue;
            all[i].onTap!();
          } else {
            await tester.pump(const Duration(milliseconds: 800));
            await tester.tap(find.byType(DemoCardGestures).at(i - taps));
          }
          await tester.pump();
          await tester.pump(const Duration(milliseconds: 1000));
          expectInRole(role);
          // 카드를 넘기면 뜨는 토스트의 링크(이유 남기기, 관심 목록, 보류 보기, 확인하기)도 눌러 본다.
          for (final link in ['이유 남기기', '관심 목록', '보류 보기', '확인하기']) {
            if (find.text(link).evaluate().isEmpty) continue;
            await tester.tap(find.text(link).last);
            await tester.pump();
            await tester.pump(const Duration(milliseconds: 1000));
            expectInRole(role);
          }
        }
        // 토스트 같은 시간 장치가 남지 않게 흘려 보낸다.
        await tester.pump(const Duration(seconds: 10));
        expect(demoRedirectFallbacks, isEmpty, reason: '표에 없는 링크가 역할 홈으로 떨어졌다');
      });
    }
  }
}
