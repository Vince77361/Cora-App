import 'package:cora/core/browser/in_app_browser.dart';
import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/theme/cora_colors.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/features/blog_import/domain/blog_import_repository.dart';
import 'package:cora/features/blog_import/domain/blog_photo_import.dart';
import 'package:cora/features/blog_import/presentation/pages/blog_verify_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import '../../support/fake_in_app_browser.dart';
import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import 'fake_blog_import_repository.dart';

const _start = '/start';

/// 가져오기 화면이 돌려주는 결과(실제 화면과 같은 꼴).
const _pickResult = BlogPhotoImport(drafts: [], failedCount: 1);
const _pickScreen = '가져오기 화면(시험용)';

/// 시험용 라우터: 맨 아래 빈 화면 위에 본인 확인을 밀어 넣고, 가져오기 경로는 글자 한 줄 화면으로 둔다
/// (가져오기 화면은 다음 작업이 만든다). 본인 확인을 연 쪽이 받은 결과와 가져오기 화면이 받은 extra를 기록한다.
class _Harness {
  final pickExtras = <Object?>[];
  final verifyResults = <Object?>[];
  late final GoRouter router;

  _Harness() {
    router = GoRouter(
      initialLocation: _start,
      routes: [
        GoRoute(path: _start, builder: (_, _) => const SizedBox.shrink()),
        GoRoute(
          path: AppRoutes.creatorBlogVerify,
          builder: (_, state) => BlogVerifyPage(slots: state.extra! as int),
        ),
        GoRoute(
          path: AppRoutes.creatorBlogPick,
          builder: (context, state) {
            pickExtras.add(state.extra);
            return Scaffold(
              body: Center(
                child: TextButton(
                  onPressed: () => context.pop(_pickResult),
                  child: const Text(_pickScreen),
                ),
              ),
            );
          },
        ),
      ],
    );
  }

  String get top =>
      router.routerDelegate.currentConfiguration.last.matchedLocation;
}

Future<_Harness> _open(
  WidgetTester tester,
  FakeBlogImportRepository repo, {
  InAppBrowser? browser,
  bool largeText = false,
  int slots = 2,
}) async {
  if (largeText) {
    useSmallPhoneWithLargeText(tester);
  } else {
    usePhone(tester);
  }
  final h = _Harness();
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        blogImportRepositoryProvider.overrideWithValue(repo),
        inAppBrowserProvider.overrideWithValue(browser ?? FakeInAppBrowser()),
      ],
      child: MaterialApp.router(
        theme: coraLightTheme,
        darkTheme: coraDarkTheme,
        routerConfig: h.router,
      ),
    ),
  );
  h.router
      .push(AppRoutes.creatorBlogVerify, extra: slots)
      .then(h.verifyResults.add);
  await tester.pumpAndSettle();
  return h;
}

const _code = 'CORA-AB12CD';
const _notFound = '소개글에서 코드를 찾지 못했어요. 저장했는지 확인하고 1~2분 뒤 다시 눌러 주세요.';
const _verified = '확인됐어요. 이제 소개글에서 코드를 지워도 돼요.';

void main() {
  setUpAll(loadAppFonts);

  testWidgets('shows the code and copies it', (tester) async {
    String? copied;
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
      SystemChannels.platform,
      (call) async {
        if (call.method == 'Clipboard.setData') {
          copied = (call.arguments as Map)['text'] as String?;
        }
        return null;
      },
    );
    addTearDown(
      () => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        SystemChannels.platform,
        null,
      ),
    );
    final repo = FakeBlogImportRepository();
    await _open(tester, repo);

    expect(repo.startCalls, 1);
    expect(find.text('블로그 본인 확인'), findsOneWidget);
    expect(
      find.text('내 블로그인지 확인할게요. 아래 코드를 블로그 소개글에 붙여 넣고 확인하기를 눌러 주세요.'),
      findsOneWidget,
    );
    expect(find.text('blog.naver.com/min_daily'), findsOneWidget);
    expect(find.text(_code), findsOneWidget);
    expect(find.text('1. 네이버 블로그 앱 → 내 블로그 → 프로필 편집'), findsOneWidget);
    expect(find.text('2. 소개글 끝에 코드를 붙여 넣고 저장'), findsOneWidget);
    expect(find.text('3. 여기로 돌아와 확인하기'), findsOneWidget);
    expect(find.text('확인하기'), findsOneWidget);

    await tester.tap(find.text('복사'));
    await tester.pump();

    expect(copied, _code);
    expect(find.text('복사했어요'), findsOneWidget);
    await tester.pump(BlogVerifyPage.copiedFor);
    expect(find.text('복사했어요'), findsNothing);
    expect(find.text('복사'), findsOneWidget);
  });

  testWidgets('opens my blog in the in-app browser', (tester) async {
    final browser = FakeInAppBrowser();
    await _open(tester, FakeBlogImportRepository(), browser: browser);

    await tester.tap(find.text('블로그 열기'));
    await tester.pump();

    expect(browser.opened, [Uri.parse('https://m.blog.naver.com/min_daily')]);
  });

  testWidgets('moves to the pick screen once verified', (tester) async {
    final repo = FakeBlogImportRepository()..foundOnCheck = true;
    final h = await _open(tester, repo, slots: 2);

    await tester.tap(find.text('확인하기'));
    await tester.pump();

    expect(repo.checkCalls, 1);
    expect(find.text(_verified), findsOneWidget);
    expect(h.top, AppRoutes.creatorBlogVerify);

    await tester.pump(BlogVerifyPage.verifiedPause);
    await tester.pumpAndSettle();

    expect(h.top, AppRoutes.creatorBlogPick);
    // 대표 게시물 화면이 넘긴 남은 칸을 가져오기 화면에 그대로 넘긴다.
    expect(h.pickExtras, [2]);

    // 가져오기 화면이 돌려준 초안은 본인 확인 화면을 거쳐 대표 게시물 화면에 그대로 간다.
    await tester.tap(find.text(_pickScreen));
    await tester.pumpAndSettle();
    expect(h.top, _start);
    expect(h.verifyResults, hasLength(1));
    expect(h.verifyResults.single, same(_pickResult));
  });

  testWidgets('shows the not found hint when the code is missing', (
    tester,
  ) async {
    final repo = FakeBlogImportRepository();
    final h = await _open(tester, repo);

    await tester.tap(find.text('확인하기'));
    await tester.pumpAndSettle();

    expect(repo.checkCalls, 1);
    expect(find.text(_notFound), findsOneWidget);
    expect(find.text(_verified), findsNothing);
    expect(h.top, AppRoutes.creatorBlogVerify);
    expect(h.pickExtras, isEmpty);
  });

  testWidgets('toasts the rss error text when naver fails, every time', (
    tester,
  ) async {
    final repo = FakeBlogImportRepository()
      ..checkFailure = const BlogImportFailure(BlogImportFailureKind.server);
    await _open(tester, repo);

    await tester.tap(find.text('확인하기'));
    await tester.pumpAndSettle();

    const naver = '네이버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
    expect(find.text(naver), findsOneWidget);
    // 토스트로만 뜨고 확인하기 단추 위 본문에는 남지 않는다.
    expect(
      find.descendant(
        of: find.byType(BlogVerifyPage),
        matching: find.text(naver),
      ),
      findsNothing,
    );

    // 토스트가 사라진 뒤 같은 실패가 또 나도 다시 뜬다.
    await tester.pump(const Duration(seconds: 4));
    expect(find.text(naver), findsNothing);
    await tester.tap(find.text('확인하기'));
    await tester.pumpAndSettle();
    expect(find.text(naver), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));

    // 블로그가 없을 때(409)와 너무 자주 눌렀을 때(429)는 서버 문구를 그대로 보인다.
    repo.checkFailure = const BlogImportFailure(
      BlogImportFailureKind.blogNotFound,
      message: '블로그를 찾지 못했어요. 아이디를 확인해 주세요.',
    );
    await tester.tap(find.text('확인하기'));
    await tester.pumpAndSettle();
    expect(find.text('블로그를 찾지 못했어요. 아이디를 확인해 주세요.'), findsOneWidget);
    expect(find.text(naver), findsNothing);
    await tester.pump(const Duration(seconds: 4));

    repo.checkFailure = const BlogImportFailure(
      BlogImportFailureKind.rateLimited,
      message: '잠시 뒤에 다시 불러와 주세요.',
    );
    await tester.tap(find.text('확인하기'));
    await tester.pumpAndSettle();
    expect(find.text('잠시 뒤에 다시 불러와 주세요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets('reads the code as one label for screen readers', (tester) async {
    final semantics = tester.ensureSemantics();
    await _open(tester, FakeBlogImportRepository());

    // 스크린 리더가 `CORA`를 한 낱말로 읽거나 글자를 하나씩 따로 멈추지 않도록, 띄어 쓴 한 라벨로 읽힌다.
    expect(
      find.bySemanticsLabel('확인 코드 C O R A - A B 1 2 C D'),
      findsOneWidget,
    );
    expect(find.bySemanticsLabel(_code), findsNothing);
    expect(find.bySemanticsLabel('복사'), findsOneWidget);
    semantics.dispose();
  });

  testWidgets('lays out without overflow at text scale 1.3 in light and dark', (
    tester,
  ) async {
    for (final brightness in Brightness.values) {
      tester.platformDispatcher.platformBrightnessTestValue = brightness;
      addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
      final repo = FakeBlogImportRepository(blogId: 'a_very_long_blog_id1');
      await _open(tester, repo, largeText: true);

      await tester.tap(find.text('확인하기'));
      await tester.pumpAndSettle();
      expect(find.text(_notFound), findsOneWidget);
      expect(tester.takeException(), isNull);

      // 코드 상자는 토큰의 surface 색이다.
      final colors = brightness == Brightness.dark
          ? CoraColors.dark
          : CoraColors.light;
      expect(
        find.byWidgetPredicate(
          (w) =>
              w is DecoratedBox &&
              w.decoration is BoxDecoration &&
              (w.decoration as BoxDecoration).color == colors.surface,
        ),
        findsWidgets,
      );
      await tester.pumpWidget(const SizedBox.shrink());
    }
  });

  testWidgets('shows the server message when the code cannot be loaded', (
    tester,
  ) async {
    final repo = FakeBlogImportRepository()
      ..startFailure = const BlogImportFailure(
        BlogImportFailureKind.other,
        message: '블로그 아이디가 바뀌었어요. 다시 시도해 주세요.',
      );
    await _open(tester, repo);

    expect(find.text('확인 코드를 불러오지 못했어요.'), findsOneWidget);
    expect(find.text('블로그 아이디가 바뀌었어요. 다시 시도해 주세요.'), findsOneWidget);
    expect(find.text('다시 시도'), findsOneWidget);

    // 서버 문구가 없으면(5xx·끊김) 기존 F8 설명이다.
    repo.startFailure = const BlogImportFailure(BlogImportFailureKind.network);
    await tester.tap(find.text('다시 시도'));
    await tester.pumpAndSettle();
    expect(find.text('연결이 불안정해요. 잠시 뒤 다시 시도해 주세요.'), findsOneWidget);
  });
}
