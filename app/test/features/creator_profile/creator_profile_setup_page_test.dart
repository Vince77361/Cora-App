import 'dart:convert';

import 'package:cora/core/media/photo_picker.dart';
import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/network/photo_uploader.dart';
import 'package:cora/core/ui/cora_primary_button.dart';
import 'package:cora/features/creator_profile/domain/creator_profile.dart';
import 'package:cora/features/creator_profile/domain/creator_profile_repository.dart';
import 'package:cora/features/creator_profile/presentation/creator_profile_text.dart';
import 'package:cora/features/creator_profile/presentation/pages/creator_profile_setup_page.dart';
import 'package:cora/features/featured_posts/domain/featured_post.dart';
import 'package:cora/features/featured_posts/domain/featured_posts_repository.dart';
import 'package:cora/features/onboarding/domain/user_role.dart';
import 'package:cora/features/principles/domain/principles_repository.dart';
import 'package:cora/features/principles/presentation/pages/principles_page.dart';
import 'package:cora/features/store_browse/domain/store_browse_repository.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_photos.dart';
import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../auth/fake_auth_repository.dart';
import '../featured_posts/fake_featured_posts_repository.dart';
import '../store_browse/creator_app_harness.dart' show topPath;
import '../onboarding/fake_me_repository.dart';
import '../principles/fake_principles_repository.dart';
import '../store_browse/fake_store_browse_repository.dart';
import 'fake_creator_profile_repository.dart';

/// 1 x 1 PNG. 사진 미리보기가 실제로 그려 볼 수 있는 가장 작은 그림.
final _png = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
);

Future<void> _pump(
  WidgetTester tester, {
  FakeCreatorProfileRepository? repo,
  FakePhotoPicker? picker,
  FakePhotoUploader? uploader,
  FakeFeaturedPostsRepository? featured,
}) async {
  usePhone(tester);
  await pumpCoraApp(
    tester,
    auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
    me: FakeMeRepository(role: UserRole.creator),
    overrides: [
      creatorProfileRepositoryProvider.overrideWithValue(
        repo ?? FakeCreatorProfileRepository(),
      ),
      storeBrowseRepositoryProvider.overrideWithValue(
        FakeStoreBrowseRepository(),
      ),
      principlesRepositoryProvider.overrideWithValue(
        FakePrinciplesRepository(),
      ),
      photoPickerProvider.overrideWithValue(picker ?? FakePhotoPicker()),
      photoUploaderProvider.overrideWithValue(uploader ?? FakePhotoUploader()),
      featuredPostsRepositoryProvider.overrideWithValue(
        featured ?? FakeFeaturedPostsRepository(),
      ),
    ],
  );
}

CoraPrimaryButton _start(WidgetTester tester) =>
    tester.widget<CoraPrimaryButton>(find.byType(CoraPrimaryButton));

Future<void> _typeName(WidgetTester tester, String name) async {
  await tester.enterText(
    find.byKey(CreatorProfileSetupPage.nameFieldKey),
    name,
  );
  await tester.pump();
}

Future<void> _chooseProvince(WidgetTester tester, String sido) async {
  await tester.tap(find.byKey(CreatorProfileSetupPage.regionTileKey));
  await tester.pumpAndSettle();
  await tester.tap(find.text(sido));
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(loadAppFonts);

  testWidgets('shows the canvas copy', (tester) async {
    await _pump(tester);

    expect(currentPath(tester), AppRoutes.creatorProfileSetup);
    expect(find.text('어떤 이름으로\n활동하나요?'), findsOneWidget);
    expect(find.text('광고주에게 이 이름으로 보여요.'), findsOneWidget);
    expect(find.text('활동 이름'), findsOneWidget);
    expect(find.text('활동 지역'), findsOneWidget);
    expect(find.text('구·군 (선택)'), findsOneWidget);
    expect(find.text('주로 만드는 콘텐츠 (선택)'), findsOneWidget);
    expect(find.text('예: 맛집 릴스'), findsOneWidget);
    expect(find.text('인스타그램 아이디 (선택)'), findsOneWidget);
    expect(find.text('사진 고르기 (선택)'), findsOneWidget);
    expect(find.text('시작하기'), findsOneWidget);
  });

  testWidgets(
    'shows the featured posts row with the count and opens the screen',
    (tester) async {
      await _pump(tester);

      expect(find.text('대표 게시물 (선택)'), findsOneWidget);
      expect(find.text('0 / ${FeaturedPostLimits.maxPosts}'), findsOneWidget);
      // 예전의 카드 한 줄·사진 입력은 대표 게시물로 대체됐다.
      expect(find.text('대표 콘텐츠 한 줄 (선택)'), findsNothing);
      expect(find.text('대표 사진 (선택)'), findsNothing);

      await tester.ensureVisible(
        find.byKey(CreatorProfileSetupPage.featuredPostsTileKey),
      );
      await tester.tap(
        find.byKey(CreatorProfileSetupPage.featuredPostsTileKey),
      );
      await tester.pumpAndSettle();

      expect(topPath(tester), AppRoutes.creatorFeaturedPosts);
      expect(find.text('대표 게시물'), findsOneWidget);
    },
  );

  testWidgets('counts the saved featured posts in the row', (tester) async {
    await _pump(
      tester,
      featured: FakeFeaturedPostsRepository(
        posts: [savedPost(1), savedPost(2)],
      ),
    );

    expect(find.text('2 / ${FeaturedPostLimits.maxPosts}'), findsOneWidget);
  });

  testWidgets(
    'discards the edits of the featured posts opened from the setup row when leaving without saving',
    (tester) async {
      await _pump(
        tester,
        featured: FakeFeaturedPostsRepository(
          posts: [
            for (var n = 1; n <= FeaturedPostLimits.maxPosts; n++) savedPost(n),
          ],
        ),
      );
      expect(find.text('3 / 3'), findsOneWidget);

      await tester.ensureVisible(
        find.byKey(CreatorProfileSetupPage.featuredPostsTileKey),
      );
      await tester.tap(
        find.byKey(CreatorProfileSetupPage.featuredPostsTileKey),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('게시물 2'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('대표 게시물에서 빼기'));
      await tester.pumpAndSettle();
      expect(find.text('2 / ${FeaturedPostLimits.maxPosts}'), findsOneWidget);

      await systemBack(tester);
      await tester.tap(find.text('저장 안 함'));
      await tester.pumpAndSettle();

      // 설정 화면의 줄은 서버에 있는 개수로 돌아온다.
      expect(topPath(tester), isNot(AppRoutes.creatorFeaturedPosts));
      expect(find.text('3 / ${FeaturedPostLimits.maxPosts}'), findsOneWidget);

      // 다시 열면 바뀐 내용이 남아 있지 않다(저장하기가 없다).
      await tester.ensureVisible(
        find.byKey(CreatorProfileSetupPage.featuredPostsTileKey),
      );
      await tester.tap(
        find.byKey(CreatorProfileSetupPage.featuredPostsTileKey),
      );
      await tester.pumpAndSettle();
      expect(find.text('저장하기'), findsNothing);
      expect(find.text('게시물 2'), findsOneWidget);
    },
  );

  testWidgets('does not send the card values when saving', (tester) async {
    final repo = FakeCreatorProfileRepository();
    await _pump(tester, repo: repo);
    await _typeName(tester, '서윤');
    await _chooseProvince(tester, '서울특별시');

    await tester.tap(find.text('시작하기'));
    await tester.pumpAndSettle();

    expect(repo.saveCalls, 1);
    expect(repo.savedDisplayName, '서윤');
  });

  testWidgets('the text fields draw no border of their own', (tester) async {
    await _pump(tester);

    // 앱 테마의 입력칸 테두리가 칸 안에 한 겹 더 그려지지 않아야 한다(바깥 상자가 칸 모양이다).
    for (final key in [
      CreatorProfileSetupPage.nameFieldKey,
      CreatorProfileSetupPage.sigunguFieldKey,
      CreatorProfileSetupPage.focusFieldKey,
      CreatorProfileSetupPage.instagramFieldKey,
    ]) {
      final decoration = tester.widget<TextField>(find.byKey(key)).decoration!;
      expect(decoration.border, InputBorder.none);
      expect(decoration.enabledBorder, InputBorder.none);
      expect(decoration.focusedBorder, InputBorder.none);
    }
  });

  testWidgets('start button is disabled until a display name is typed', (
    tester,
  ) async {
    await _pump(tester);
    await _chooseProvince(tester, '서울특별시');
    expect(_start(tester).onPressed, isNull);

    await _typeName(tester, '서윤');
    expect(_start(tester).onPressed, isNotNull);

    await _typeName(tester, '   ');
    expect(_start(tester).onPressed, isNull);
  });

  testWidgets('start button stays disabled until a province is chosen', (
    tester,
  ) async {
    await _pump(tester);
    await _typeName(tester, '서윤');
    expect(_start(tester).onPressed, isNull);

    await _chooseProvince(tester, '경기도');

    expect(find.text('경기도'), findsOneWidget);
    expect(_start(tester).onPressed, isNotNull);
  });

  testWidgets('the province sheet lists all 17 provinces', (tester) async {
    await _pump(tester);
    await tester.tap(find.byKey(CreatorProfileSetupPage.regionTileKey));
    await tester.pumpAndSettle();

    expect(find.text('서울특별시'), findsOneWidget);
    // 목록은 스크롤되므로 마지막 항목까지 내려서 있는지 본다.
    await tester.scrollUntilVisible(
      find.text('제주특별자치도'),
      200,
      scrollable: find.descendant(
        of: find.byKey(CreatorProfileSetupPage.sidoListKey),
        matching: find.byType(Scrollable),
      ),
    );
    expect(find.text('제주특별자치도'), findsOneWidget);
  });

  testWidgets('saves and goes to the collaboration principles', (tester) async {
    final repo = FakeCreatorProfileRepository();
    await _pump(tester, repo: repo);
    await _typeName(tester, '서윤');
    await _chooseProvince(tester, '서울특별시');
    await tester.enterText(
      find.byKey(CreatorProfileSetupPage.sigunguFieldKey),
      '마포구',
    );
    await tester.enterText(
      find.byKey(CreatorProfileSetupPage.focusFieldKey),
      '맛집 릴스',
    );
    await tester.enterText(
      find.byKey(CreatorProfileSetupPage.instagramFieldKey),
      'seoyun.reels',
    );
    await tester.pump();

    await tester.tap(find.text('시작하기'));
    await tester.pumpAndSettle();

    expect(repo.saveCalls, 1);
    expect(repo.savedDisplayName, '서윤');
    expect(repo.savedRegionSido, '서울특별시');
    expect(repo.savedRegionSigungu, '마포구');
    expect(repo.savedContentFocus, '맛집 릴스');
    expect(repo.savedInstagramHandle, 'seoyun.reels');
    // 프로필 다음에 협업 원칙(09)이 이어진다.
    expect(currentPath(tester), AppRoutes.creatorPrinciples);
    expect(find.byType(PrinciplesPage), findsOneWidget);
  });

  testWidgets('toasts an error and keeps the input when saving fails', (
    tester,
  ) async {
    final repo = FakeCreatorProfileRepository()..failSave = true;
    await _pump(tester, repo: repo);
    await _typeName(tester, '서윤');
    await _chooseProvince(tester, '서울특별시');

    await tester.tap(find.text('시작하기'));
    await tester.pumpAndSettle();

    // 문구는 토스트로만 뜬다. 시작하기 단추 위 본문에는 남지 않는다.
    expect(find.text('저장하지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(CreatorProfileSetupPage),
        matching: find.text('저장하지 못했어요. 다시 시도해 주세요.'),
      ),
      findsNothing,
    );
    expect(currentPath(tester), AppRoutes.creatorProfileSetup);
    expect(find.text('서윤'), findsOneWidget);
    expect(find.text('서울특별시'), findsOneWidget);
    expect(_start(tester).onPressed, isNotNull);

    // 토스트가 사라진 뒤 같은 실패가 또 나도 다시 뜬다.
    await tester.pump(const Duration(seconds: 4));
    expect(find.text('저장하지 못했어요. 다시 시도해 주세요.'), findsNothing);
    await tester.tap(find.text('시작하기'));
    await tester.pumpAndSettle();
    expect(find.text('저장하지 못했어요. 다시 시도해 주세요.'), findsOneWidget);

    // 다시 누르면 다시 저장한다.
    await tester.pump(const Duration(seconds: 4));
    repo.failSave = false;
    await tester.tap(find.text('시작하기'));
    await tester.pumpAndSettle();
    expect(currentPath(tester), AppRoutes.creatorPrinciples);
  });

  testWidgets('skips setup when a profile already exists', (tester) async {
    final repo = FakeCreatorProfileRepository(
      profile: const CreatorProfile(displayName: '서윤', regionSido: '서울특별시'),
    );
    await _pump(tester, repo: repo);

    expect(currentPath(tester), AppRoutes.creator);
    expect(find.byType(CreatorProfileSetupPage), findsNothing);
  });

  testWidgets('shows the size message and keeps no photo over 5MB', (
    tester,
  ) async {
    final picker = FakePhotoPicker(
      next: PickedPhoto(
        bytes: Uint8List(maxPhotoBytes + 1),
        contentType: 'image/jpeg',
      ),
    );
    await _pump(tester, picker: picker);

    await tester.tap(find.text('사진 고르기 (선택)'));
    await tester.pumpAndSettle();

    expect(find.text('사진이 너무 커요. 5MB 이하로 골라 주세요.'), findsOneWidget);
    expect(find.byType(Image), findsNothing);
  });

  testWidgets('a picked photo is shown in the circle and uploaded on save', (
    tester,
  ) async {
    final repo = FakeCreatorProfileRepository();
    final uploader = FakePhotoUploader()..path = 'creators/user-1/a.png';
    final picker = FakePhotoPicker(
      next: PickedPhoto(bytes: _png, contentType: 'image/png'),
    );
    await _pump(tester, repo: repo, picker: picker, uploader: uploader);
    await _typeName(tester, '서윤');
    await _chooseProvince(tester, '서울특별시');

    await tester.tap(find.text('사진 고르기 (선택)'));
    await tester.pumpAndSettle();
    expect(find.byType(Image), findsOneWidget);
    // 사진을 고른 뒤에는 `사진 바꾸기`로 바뀐다.
    expect(find.text('사진 바꾸기'), findsOneWidget);

    await tester.tap(find.text('시작하기'));
    await tester.pumpAndSettle();

    expect(uploader.uploadCalls, 1);
    expect(repo.savedPhotoPath, 'creators/user-1/a.png');
  });

  testWidgets('the back button goes to the role screen when nothing is below', (
    tester,
  ) async {
    await _pump(tester);

    await tester.tap(find.bySemanticsLabel('뒤로'));
    await tester.pumpAndSettle();

    expect(currentPath(tester), AppRoutes.role);
  });

  testWidgets('fits a small phone with large text and the keyboard room', (
    tester,
  ) async {
    useSmallPhoneWithLargeText(tester);
    await pumpCoraApp(
      tester,
      auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
      me: FakeMeRepository(role: UserRole.creator),
      overrides: [
        creatorProfileRepositoryProvider.overrideWithValue(
          FakeCreatorProfileRepository(),
        ),
        photoPickerProvider.overrideWithValue(FakePhotoPicker()),
        photoUploaderProvider.overrideWithValue(FakePhotoUploader()),
      ],
    );

    expect(tester.takeException(), isNull);
    expect(find.text('시작하기'), findsOneWidget);
  });

  for (final brightness in Brightness.values) {
    group('new profile fields in ${brightness.name} mode', () {
      Future<void> pumpThemed(
        WidgetTester tester, {
        FakeCreatorProfileRepository? repo,
      }) async {
        tester.platformDispatcher.platformBrightnessTestValue = brightness;
        addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
        await _pump(tester, repo: repo);
      }

      testWidgets('shows the nationwide row first in the sido sheet', (
        tester,
      ) async {
        await pumpThemed(tester);
        await tester.tap(find.byKey(CreatorProfileSetupPage.regionTileKey));
        await tester.pumpAndSettle();

        final nationwide = find.text(CreatorProfileText.nationwideRow);
        expect(nationwide, findsOneWidget);
        expect(
          tester.getTopLeft(nationwide).dy,
          lessThan(tester.getTopLeft(find.text('서울특별시')).dy),
        );
        // 전국 줄 다음에 지금의 17개가 그대로 이어진다.
        expect(find.text('서울특별시'), findsOneWidget);
      });

      testWidgets('picking nationwide fills the region and hides the sigungu', (
        tester,
      ) async {
        await pumpThemed(tester);
        expect(
          find.byKey(CreatorProfileSetupPage.sigunguFieldKey),
          findsOneWidget,
        );

        await _chooseProvince(tester, CreatorProfileText.nationwideRow);

        expect(find.text(CreatorProfileText.nationwideValue), findsOneWidget);
        expect(
          find.byKey(CreatorProfileSetupPage.sigunguFieldKey),
          findsNothing,
        );
        await _typeName(tester, '서윤');
        expect(_start(tester).onPressed, isNotNull);
      });

      testWidgets('hides the sigungu field for nationwide', (tester) async {
        await pumpThemed(tester);
        await _chooseProvince(tester, '서울특별시');
        expect(find.text('구·군 (선택)'), findsOneWidget);
        expect(find.text(CreatorProfileText.sigunguHint), findsOneWidget);

        await _chooseProvince(tester, CreatorProfileText.nationwideRow);

        expect(find.text('구·군 (선택)'), findsNothing);
        expect(find.text(CreatorProfileText.sigunguHint), findsNothing);
      });

      testWidgets('counts bio characters', (tester) async {
        await pumpThemed(tester);
        expect(find.text(CreatorProfileText.bioLabel), findsOneWidget);
        expect(find.text('0/100'), findsOneWidget);

        await tester.enterText(
          find.byKey(CreatorProfileSetupPage.bioFieldKey),
          '성수동 맛집',
        );
        await tester.pump();

        expect(find.text('6/100'), findsOneWidget);
        // 100자를 넘게 쓸 수 없다.
        await tester.enterText(
          find.byKey(CreatorProfileSetupPage.bioFieldKey),
          '가' * 120,
        );
        await tester.pump();
        expect(find.text('100/100'), findsOneWidget);
      });

      testWidgets('shows the blog field with its hint', (tester) async {
        await pumpThemed(tester);

        expect(find.text(CreatorProfileText.blogLabel), findsOneWidget);
        expect(find.text(CreatorProfileText.blogHint), findsOneWidget);
      });

      testWidgets('turns a pasted blog address into the id', (tester) async {
        final repo = FakeCreatorProfileRepository();
        await pumpThemed(tester, repo: repo);
        await _typeName(tester, '서윤');
        await _chooseProvince(tester, CreatorProfileText.nationwideRow);

        await tester.enterText(
          find.byKey(CreatorProfileSetupPage.blogFieldKey),
          'https://m.blog.naver.com/seoyun/223456789',
        );
        await tester.pump();

        expect(
          tester
              .widget<TextField>(
                find.byKey(CreatorProfileSetupPage.blogFieldKey),
              )
              .controller!
              .text,
          'seoyun',
        );
        await tester.tap(find.text('시작하기'));
        await tester.pumpAndSettle();
        expect(repo.savedNaverBlogId, 'seoyun');
        expect(repo.savedNationwide, isTrue);
        expect(repo.savedRegionSido, isNull);
      });

      testWidgets('shows the server message under the bio field', (
        tester,
      ) async {
        final repo = FakeCreatorProfileRepository()
          ..failSaveMessage = '소개에는 연락처나 주소를 넣을 수 없어요.';
        await pumpThemed(tester, repo: repo);
        await _typeName(tester, '서윤');
        await _chooseProvince(tester, CreatorProfileText.nationwideRow);
        await tester.enterText(
          find.byKey(CreatorProfileSetupPage.bioFieldKey),
          '010-0000-0003',
        );
        await tester.pump();

        await tester.tap(find.text('시작하기'));
        await tester.pumpAndSettle();

        final message = find.text('소개에는 연락처나 주소를 넣을 수 없어요.');
        expect(message, findsOneWidget);
        expect(
          tester.getTopLeft(message).dy,
          greaterThan(
            tester
                .getBottomLeft(find.byKey(CreatorProfileSetupPage.bioFieldKey))
                .dy,
          ),
        );
        // 칸 아래 안내이므로 아래 단추 위의 공통 오류 줄은 뜨지 않는다.
        expect(find.text('저장하지 못했어요. 다시 시도해 주세요.'), findsNothing);
        expect(currentPath(tester), AppRoutes.creatorProfileSetup);
      });

      testWidgets('opens the edit mode filled with the current values', (
        tester,
      ) async {
        final repo = FakeCreatorProfileRepository(
          profile: const CreatorProfile(
            displayName: '서윤',
            regionSido: '서울특별시',
            regionSigungu: '성동구',
            bio: '성수동 맛집을 찍어요',
            naverBlogId: 'seoyun',
          ),
        );
        await pumpThemed(tester, repo: repo);
        expect(currentPath(tester), AppRoutes.creator);

        routerOf(tester).push(AppRoutes.creatorProfileEdit);
        await tester.pumpAndSettle();

        String text(Key key) =>
            tester.widget<TextField>(find.byKey(key)).controller!.text;
        expect(text(CreatorProfileSetupPage.nameFieldKey), '서윤');
        expect(text(CreatorProfileSetupPage.sigunguFieldKey), '성동구');
        expect(text(CreatorProfileSetupPage.bioFieldKey), '성수동 맛집을 찍어요');
        expect(text(CreatorProfileSetupPage.blogFieldKey), 'seoyun');
        expect(find.text('서울특별시'), findsOneWidget);
        expect(find.text('11/100'), findsOneWidget);
        expect(_start(tester).onPressed, isNotNull);

        // 저장하면 협업 원칙이 아니라 왔던 화면으로 돌아간다.
        await tester.tap(find.text('시작하기'));
        await tester.pumpAndSettle();
        expect(repo.saveCalls, 1);
        expect(repo.savedBio, '성수동 맛집을 찍어요');
        expect(repo.savedNaverBlogId, 'seoyun');
        expect(currentPath(tester), AppRoutes.creator);
      });

      testWidgets('edit mode shows the existing photo and the change label', (
        tester,
      ) async {
        final repo = FakeCreatorProfileRepository(
          profile: const CreatorProfile(
            displayName: '서윤',
            regionSido: '서울특별시',
            photoUrl:
                'https://x.supabase.co/storage/v1/object/public/photos/creators/u1/a.png',
          ),
        );
        await pumpThemed(tester, repo: repo);

        routerOf(tester).push(AppRoutes.creatorProfileEdit);
        await tester.pumpAndSettle();

        expect(find.text('사진 바꾸기'), findsOneWidget);
        expect(find.text('사진 고르기 (선택)'), findsNothing);
        expect(find.byType(Image), findsOneWidget);
      });

      testWidgets(
        'edit mode shows an error with a retry when the profile cannot be loaded',
        (tester) async {
          final repo = FakeCreatorProfileRepository(
            profile: const CreatorProfile(
              displayName: '서윤',
              regionSido: '서울특별시',
              bio: '성수동 맛집을 찍어요',
            ),
          );
          await pumpThemed(tester, repo: repo);
          repo.failFetch = true;

          routerOf(tester).push(AppRoutes.creatorProfileEdit);
          await tester.pumpAndSettle();

          // 빈 폼 대신 오류만 보인다(빈 폼에 저장하면 기존 값이 지워진다).
          expect(find.text(CreatorProfileText.loadFailed), findsOneWidget);
          expect(find.text('시작하기'), findsNothing);
          expect(
            find.byKey(CreatorProfileSetupPage.nameFieldKey),
            findsNothing,
          );

          repo.failFetch = false;
          await tester.tap(find.text('다시 시도'));
          await tester.pumpAndSettle();

          expect(find.text(CreatorProfileText.loadFailed), findsNothing);
          expect(
            tester
                .widget<TextField>(
                  find.byKey(CreatorProfileSetupPage.bioFieldKey),
                )
                .controller!
                .text,
            '성수동 맛집을 찍어요',
          );
        },
      );

      testWidgets('opens the edit mode of a nationwide profile', (
        tester,
      ) async {
        final repo = FakeCreatorProfileRepository(
          profile: const CreatorProfile(displayName: '서윤', nationwide: true),
        );
        await pumpThemed(tester, repo: repo);

        routerOf(tester).push(AppRoutes.creatorProfileEdit);
        await tester.pumpAndSettle();

        expect(find.text(CreatorProfileText.nationwideValue), findsOneWidget);
        expect(
          find.byKey(CreatorProfileSetupPage.sigunguFieldKey),
          findsNothing,
        );
      });

      testWidgets(
        'lays out without overflow at text scale 1.3 with a 100 character bio',
        (tester) async {
          tester.platformDispatcher.platformBrightnessTestValue = brightness;
          addTearDown(
            tester.platformDispatcher.clearPlatformBrightnessTestValue,
          );
          useSmallPhoneWithLargeText(tester);
          await pumpCoraApp(
            tester,
            auth: FakeAuthRepository(
              session: FakeAuthRepository.signedInSession,
            ),
            me: FakeMeRepository(role: UserRole.creator),
            overrides: [
              creatorProfileRepositoryProvider.overrideWithValue(
                FakeCreatorProfileRepository()
                  ..failSaveMessage = '소개에는 연락처나 주소를 넣을 수 없어요.',
              ),
              photoPickerProvider.overrideWithValue(FakePhotoPicker()),
              photoUploaderProvider.overrideWithValue(FakePhotoUploader()),
            ],
          );

          await _typeName(tester, '서윤' * 10);
          await tester.enterText(
            find.byKey(CreatorProfileSetupPage.bioFieldKey),
            '가' * 100,
          );
          await tester.enterText(
            find.byKey(CreatorProfileSetupPage.blogFieldKey),
            'abcdefghijklmnopqrst',
          );
          await tester.pump();
          expect(find.text('100/100'), findsOneWidget);

          // 시·도 줄 아래의 칸과 서버 안내까지 모두 그려 본다.
          // 글자가 커서 시·도 줄이 화면 밖일 수 있어 먼저 보이게 한다.
          await tester.ensureVisible(
            find.byKey(CreatorProfileSetupPage.regionTileKey),
          );
          await _chooseProvince(tester, '서울특별시');
          await tester.tap(find.text('시작하기'));
          await tester.pumpAndSettle();
          await tester.drag(
            find.byType(SingleChildScrollView).first,
            const Offset(0, -2000),
          );
          await tester.pumpAndSettle();

          expect(tester.takeException(), isNull);
          expect(find.text('소개에는 연락처나 주소를 넣을 수 없어요.'), findsOneWidget);
        },
      );
    });
  }
}
