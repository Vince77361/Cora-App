import 'dart:async';

import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/theme/cora_colors.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/core/ui/cora_network_photo.dart';
import 'package:cora/core/ui/cora_primary_button.dart';
import 'package:cora/features/auth/domain/current_user_provider.dart';
import 'package:cora/features/blog_import/domain/blog_import_repository.dart';
import 'package:cora/features/blog_import/domain/blog_photo_import.dart';
import 'package:cora/features/blog_import/presentation/pages/blog_pick_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import 'fake_blog_import_repository.dart';

const _start = '/start';

/// 시험용 라우터: 빈 화면 위에 가져오기 화면을 밀어 넣고, 닫힐 때 돌려준 값을 기록한다.
class _Harness {
  final results = <Object?>[];
  late final GoRouter router;

  _Harness() {
    router = GoRouter(
      initialLocation: _start,
      routes: [
        GoRoute(path: _start, builder: (_, _) => const SizedBox.shrink()),
        GoRoute(
          path: AppRoutes.creatorBlogPick,
          builder: (_, state) => BlogPickPage(slots: state.extra! as int),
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
        currentUserIdProvider.overrideWithValue('user-1'),
        blogImportRepositoryProvider.overrideWithValue(repo),
      ],
      child: MaterialApp.router(
        theme: coraLightTheme,
        darkTheme: coraDarkTheme,
        routerConfig: h.router,
      ),
    ),
  );
  h.router.push(AppRoutes.creatorBlogPick, extra: slots).then(h.results.add);
  await tester.pumpAndSettle();
  return h;
}

FakeBlogImportRepository _repo() => FakeBlogImportRepository(verified: true);

/// 격자의 [i]번째 사진 칸(0부터, 화면 전체 순서)을 누른다.
Future<void> _tapPhoto(WidgetTester tester, int i) async {
  await tester.tap(find.byType(CoraNetworkPhoto).at(i), warnIfMissed: false);
  await tester.pump();
}

CoraPrimaryButton _addButton(WidgetTester tester) => tester.widget(
  find.ancestor(
    of: find.text('대표 게시물에 추가'),
    matching: find.byType(CoraPrimaryButton),
  ),
);

const _rights = '내가 찍었거나 써도 되는 사진이에요';
const _empty = '불러올 글이 없어요. 블로그에 전체 공개 글이 있는지 확인해 주세요.';

void main() {
  setUpAll(loadAppFonts);

  testWidgets('shows the proposal texts in order', (tester) async {
    await _open(tester, _repo(), slots: 2);

    expect(find.text('블로그에서 가져오기'), findsOneWidget);
    expect(find.text('닫기'), findsNothing); // 닫기는 아이콘 단추의 라벨이다.
    expect(find.bySemanticsLabel('닫기'), findsOneWidget);
    expect(find.text('최근 글 20개의 사진이에요. 대표 게시물로 보여줄 사진만 골라요.'), findsOneWidget);
    expect(find.text('0 / 2개 고름'), findsOneWidget);
    expect(find.text(_rights), findsOneWidget);
    expect(find.text('대표 게시물에 추가'), findsOneWidget);
    expect(_addButton(tester).onPressed, isNull);
  });

  testWidgets('groups photos under each post title and date', (tester) async {
    await _open(tester, _repo());

    expect(find.text('견본 글 하나'), findsOneWidget);
    expect(find.text('견본 글 둘'), findsOneWidget);
    expect(find.text('견본 글 셋'), findsOneWidget);
    // 발행일은 한국 날짜 yyyy.MM.dd.
    expect(find.text('2026.11.20'), findsOneWidget);
    expect(find.text('2026.11.18'), findsOneWidget);
    expect(find.text('2026.11.15'), findsOneWidget);
    expect(find.byType(CoraNetworkPhoto), findsNWidgets(6));

    final two = tester.getTopLeft(find.text('견본 글 둘')).dy;
    final three = tester.getTopLeft(find.text('견본 글 셋')).dy;
    final photos = find.byType(CoraNetworkPhoto);
    // 글 둘의 사진 2장은 글 둘 머리 아래·글 셋 머리 위, 글 셋의 4장은 글 셋 머리 아래.
    for (var i = 0; i < 2; i++) {
      final y = tester.getTopLeft(photos.at(i)).dy;
      expect(y, greaterThan(two));
      expect(y, lessThan(three));
    }
    for (var i = 2; i < 6; i++) {
      expect(tester.getTopLeft(photos.at(i)).dy, greaterThan(three));
    }
    // 3열 정사각.
    final cell = tester.getSize(photos.at(0));
    expect(cell.width, closeTo(cell.height, 0.01));
    final row = tester.getTopLeft(photos.at(2)).dy;
    expect(tester.getTopLeft(photos.at(3)).dy, row);
    expect(tester.getTopLeft(photos.at(4)).dy, row);
    expect(tester.getTopLeft(photos.at(5)).dy, greaterThan(row));
  });

  testWidgets('shows the no photo line for a post without images', (
    tester,
  ) async {
    await _open(tester, _repo());

    expect(find.text('사진이 없는 글이에요'), findsOneWidget);
    final line = tester.getTopLeft(find.text('사진이 없는 글이에요')).dy;
    expect(line, greaterThan(tester.getTopLeft(find.text('견본 글 하나')).dy));
    expect(line, lessThan(tester.getTopLeft(find.text('견본 글 둘')).dy));
  });

  testWidgets('shows a grey cell when a preview host is not allowed', (
    tester,
  ) async {
    final repo = FakeBlogImportRepository(
      verified: true,
      posts: [
        blogPost(
          '301',
          imageUrls: [
            'https://postfiles.pstatic.net.evil.example/a.jpg',
            'http://postfiles.pstatic.net/b.jpg',
            blogPhoto('301', 1),
          ],
        ),
      ],
    );
    await _open(tester, repo);

    // 허용 호스트의 https 주소만 네트워크로 연다.
    expect(find.byType(CoraNetworkPhoto), findsOneWidget);
    expect(find.text('불러오지 못했어요'), findsNWidgets(2));

    await tester.tap(find.text('불러오지 못했어요').first, warnIfMissed: false);
    await tester.pump();
    expect(find.text('0 / 2개 고름'), findsOneWidget);
  });

  testWidgets('blocks photos of a post without a title', (tester) async {
    final repo = FakeBlogImportRepository(
      verified: true,
      posts: [
        blogPost('401', title: '   ', photos: 2),
        blogPost('402'),
      ],
    );
    await _open(tester, repo);

    // 서버가 제목에서 한 줄 설명을 만들므로, 제목이 빈 글의 사진은 저장할 수 없어 고르지 못하게 한다.
    expect(find.text('가져올 수 없어요'), findsNWidgets(2));
    await _tapPhoto(tester, 0);
    expect(find.text('0 / 2개 고름'), findsOneWidget);
    await _tapPhoto(tester, 2);
    expect(find.text('1 / 2개 고름'), findsOneWidget);
  });

  testWidgets('shows the empty state when there are no posts', (tester) async {
    final repo = FakeBlogImportRepository(verified: true, posts: []);
    await _open(tester, repo);

    expect(find.text(_empty), findsOneWidget);
    expect(find.text('다시 시도'), findsOneWidget);
    expect(find.text('대표 게시물에 추가'), findsNothing);

    repo.posts = samplePosts();
    await tester.tap(find.text('다시 시도'));
    await tester.pumpAndSettle();
    expect(repo.listCalls, 2);
    expect(find.text('견본 글 둘'), findsOneWidget);
  });

  testWidgets('shows the rate limit and rss error states with retry', (
    tester,
  ) async {
    final repo = _repo()
      ..listFailure = const BlogImportFailure(
        BlogImportFailureKind.rateLimited,
        message: '잠시 뒤에 다시 불러와 주세요.',
      );
    await _open(tester, repo);

    expect(find.text('잠시 뒤에 다시 불러와 주세요.'), findsOneWidget);
    expect(find.text('다시 시도'), findsOneWidget);

    repo.listFailure = const BlogImportFailure(BlogImportFailureKind.server);
    await tester.tap(find.text('다시 시도'));
    await tester.pumpAndSettle();
    expect(find.text('네이버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.'), findsOneWidget);

    repo.listFailure = const BlogImportFailure(
      BlogImportFailureKind.blogNotFound,
      message: '블로그를 찾지 못했어요. 아이디를 확인해 주세요.',
    );
    await tester.tap(find.text('다시 시도'));
    await tester.pumpAndSettle();
    expect(find.text('블로그를 찾지 못했어요. 아이디를 확인해 주세요.'), findsOneWidget);
  });

  testWidgets('labels each photo with the post title and position', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    await _open(tester, _repo());

    expect(find.bySemanticsLabel('견본 글 둘의 1번째 사진'), findsOneWidget);
    expect(find.bySemanticsLabel('견본 글 셋의 4번째 사진'), findsOneWidget);

    await _tapPhoto(tester, 3); // 글 셋의 2번째
    await _tapPhoto(tester, 1); // 글 둘의 2번째
    expect(find.bySemanticsLabel('견본 글 셋의 2번째 사진, 선택됨, 1번째'), findsOneWidget);
    expect(find.bySemanticsLabel('견본 글 둘의 2번째 사진, 선택됨, 2번째'), findsOneWidget);
    expect(
      tester.getSemantics(find.bySemanticsLabel(RegExp('견본 글 셋의 2번째'))),
      matchesSemantics(
        label: '견본 글 셋의 2번째 사진, 선택됨, 1번째',
        isButton: true,
        isSelected: true,
        hasSelectedState: true,
        isEnabled: true,
        hasEnabledState: true,
        hasTapAction: true,
      ),
    );
    // 격자 칸은 누르기 최소 44.
    expect(
      tester.getSize(find.byType(CoraNetworkPhoto).first).width,
      greaterThanOrEqualTo(44),
    );
    semantics.dispose();
  });

  testWidgets('shows order numbers and the limit message', (tester) async {
    await _open(tester, _repo(), slots: 2);

    await _tapPhoto(tester, 2);
    await _tapPhoto(tester, 0);
    expect(find.text('2 / 2개 고름'), findsOneWidget);
    expect(find.text('1'), findsOneWidget);
    expect(find.text('2'), findsOneWidget);

    await _tapPhoto(tester, 4);
    expect(find.text('대표 게시물은 3개까지예요. 2개만 더 고를 수 있어요.'), findsOneWidget);
    expect(find.text('2 / 2개 고름'), findsOneWidget);
    await tester.pumpAndSettle(const Duration(seconds: 4));
  });

  testWidgets('imports after the rights check and closes with the result', (
    tester,
  ) async {
    final repo = _repo();
    final h = await _open(tester, repo, slots: 2);
    repo.failingImageUrls = {blogPhoto('103', 1)};

    await _tapPhoto(tester, 0); // 글 둘 1번째
    await _tapPhoto(tester, 2); // 글 셋 1번째(실패)
    expect(_addButton(tester).onPressed, isNull);

    await tester.tap(find.text(_rights));
    await tester.pump();
    expect(_addButton(tester).onPressed, isNotNull);

    await tester.tap(find.text('대표 게시물에 추가'));
    await tester.pumpAndSettle();

    expect(repo.rights.single, isTrue);
    expect(h.top, _start);
    final result = h.results.single as BlogPhotoImport;
    expect(result.drafts.single.caption, '견본 글 둘');
    expect(result.failedCount, 1);
  });

  testWidgets('toasts the import failure, every time', (tester) async {
    final repo = _repo()
      ..importFailure = const BlogImportFailure(
        BlogImportFailureKind.rateLimited,
        message: '잠시 뒤에 다시 불러와 주세요.',
      );
    await _open(tester, repo, slots: 2);

    await _tapPhoto(tester, 0);
    await tester.tap(find.text(_rights));
    await tester.pump();
    await tester.tap(find.text('대표 게시물에 추가'));
    await tester.pumpAndSettle();

    // 토스트로만 뜨고 추가 단추 위 본문에는 남지 않는다. 고른 것은 그대로라 다시 누를 수 있다.
    expect(find.text('잠시 뒤에 다시 불러와 주세요.'), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(BlogPickPage),
        matching: find.text('잠시 뒤에 다시 불러와 주세요.'),
      ),
      findsNothing,
    );
    expect(_addButton(tester).onPressed, isNotNull);

    // 토스트가 사라진 뒤 같은 실패가 또 나도 다시 뜬다.
    await tester.pump(const Duration(seconds: 4));
    expect(find.text('잠시 뒤에 다시 불러와 주세요.'), findsNothing);
    await tester.tap(find.text('대표 게시물에 추가'));
    await tester.pumpAndSettle();
    expect(find.text('잠시 뒤에 다시 불러와 주세요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets('shows the importing text while photos are copied', (
    tester,
  ) async {
    final repo = _BlockingRepo();
    await _open(tester, repo);

    await _tapPhoto(tester, 0);
    await tester.tap(find.text(_rights));
    await tester.pump();
    await tester.tap(find.text('대표 게시물에 추가'));
    await tester.pump();

    expect(find.text('사진을 가져오는 중이에요'), findsOneWidget);
    repo.release();
    await tester.pumpAndSettle();
  });

  testWidgets(
    'lays out thirty photos and long titles without overflow at text scale 1.3 in light and dark',
    (tester) async {
      final longTitle = '아주 긴 제목 ' * 12;
      for (final brightness in Brightness.values) {
        tester.platformDispatcher.platformBrightnessTestValue = brightness;
        addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
        final repo = FakeBlogImportRepository(
          verified: true,
          posts: [
            for (var n = 1; n <= 3; n++)
              blogPost('50$n', title: '$n $longTitle', photos: 10),
            blogPost('504', title: longTitle, photos: 0),
          ],
        );
        await _open(tester, repo, largeText: true);
        expect(tester.takeException(), isNull);

        // 글 제목은 두 줄에서 말줄임.
        final title = tester.widget<Text>(find.textContaining('1 아주 긴'));
        expect(title.maxLines, 2);
        expect(title.overflow, TextOverflow.ellipsis);

        await _tapPhoto(tester, 0);
        await tester.tap(find.text(_rights));
        await tester.pump();
        for (var i = 0; i < 6; i++) {
          await tester.drag(
            find.byType(CustomScrollView),
            const Offset(0, -400),
          );
          await tester.pump();
        }
        expect(find.text('사진이 없는 글이에요'), findsOneWidget);
        expect(tester.takeException(), isNull);

        final colors = brightness == Brightness.dark
            ? CoraColors.dark
            : CoraColors.light;
        expect(
          find.byWidgetPredicate(
            (w) =>
                w is DecoratedBox &&
                w.decoration is BoxDecoration &&
                (w.decoration as BoxDecoration).color == colors.background,
          ),
          findsWidgets,
        );
        await tester.pumpWidget(const SizedBox.shrink());
      }
    },
  );
}

/// 가져오기가 [release]를 부를 때까지 끝나지 않는 가짜(진행 중 문구 확인용).
class _BlockingRepo extends FakeBlogImportRepository {
  _BlockingRepo() : super(verified: true);

  final _gate = Completer<void>();

  void release() => _gate.complete();

  @override
  Future<BlogPhotoImport> importPhotos(
    List<BlogPhotoPick> picks, {
    required bool rightsConfirmed,
  }) async {
    await _gate.future;
    return super.importPhotos(picks, rightsConfirmed: rightsConfirmed);
  }
}
