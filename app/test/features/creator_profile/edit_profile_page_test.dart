import 'dart:async';
import 'dart:typed_data';

import 'package:cora/core/media/photo_picker.dart';
import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/network/photo_uploader.dart';
import 'package:cora/core/theme/cora_colors.dart';
import 'package:cora/core/theme/cora_shadows.dart';
import 'package:cora/core/ui/cora_primary_button.dart';
import 'package:cora/features/creator_profile/domain/creator_profile.dart';
import 'package:cora/features/creator_profile/presentation/pages/edit_profile_page.dart';
import 'package:cora/features/principles/domain/principles.dart';
import 'package:cora/features/principles/presentation/pages/principles_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_photos.dart';
import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../store_browse/creator_app_harness.dart';
import 'fake_creator_profile_repository.dart';

CreatorProfile _profile({
  List<String> customTags = const ['데일리룩', '액세서리'],
  List<String> principleTags = const ['얼굴출연없음'],
  DateTime? availableFrom,
  FeeBand? feeBand = FeeBand.w300k,
  String? bio = '같은 옷을 여러 방식으로 입어봐요. 출근룩과 주말룩을 주로 올려요.',
}) => CreatorProfile(
  displayName: '민의 옷장 기록',
  regionSido: '서울특별시',
  bio: bio,
  customTags: customTags,
  principleTags: principleTags,
  // FakeClock의 오늘은 11월 11일이다.
  availableFrom: availableFrom ?? DateTime(2026, 11, 16),
  feeBand: feeBand,
);

/// 가장 나중에 연 프로필 수정(E6) 화면이 닫힐 때의 값. async 함수가 Future를 돌려주면 그 끝까지 기다리게 되므로
/// 값을 돌려주지 않고 여기에 둔다.
Future<bool?>? _closed;

/// 크리에이터로 앱을 띄우고 프로필 수정(E6)을 `push`로 연다.
Future<void> _open(
  WidgetTester tester, {
  FakeCreatorProfileRepository? repo,
  FakePhotoPicker? picker,
  FakePhotoUploader? uploader,
  bool smallPhoneLargeText = false,
  bool dark = false,
}) async {
  if (dark) {
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
  }
  await pumpCreatorApp(
    tester,
    smallPhoneLargeText: smallPhoneLargeText,
    profileRepo: repo ?? FakeCreatorProfileRepository(profile: _profile()),
    overrides: [
      photoPickerProvider.overrideWithValue(picker ?? FakePhotoPicker()),
      photoUploaderProvider.overrideWithValue(uploader ?? FakePhotoUploader()),
    ],
  );
  _closed = routerOf(tester).push<bool>(AppRoutes.creatorProfileEditor);
  await tester.pumpAndSettle();
}

TextField _field(WidgetTester tester, Key key) =>
    tester.widget<TextField>(find.byKey(key));

Future<void> _tapSave(WidgetTester tester) async {
  await tester.tap(find.byKey(EditProfilePage.saveKey));
  await tester.pumpAndSettle();
}

Color? _fillOf(WidgetTester tester, Key key) {
  final box = tester.widget<DecoratedBox>(
    find
        .descendant(of: find.byKey(key), matching: find.byType(DecoratedBox))
        .first,
  );
  return (box.decoration as BoxDecoration).color;
}

void main() {
  setUpAll(loadAppFonts);

  testWidgets('fills the values from a fake repository', (tester) async {
    await _open(tester);

    expect(topPath(tester), AppRoutes.creatorProfileEditor);
    expect(find.text('프로필 수정'), findsOneWidget);
    expect(
      _field(tester, EditProfilePage.nameKey).controller!.text,
      '민의 옷장 기록',
    );
    expect(
      _field(tester, EditProfilePage.bioKey).controller!.text,
      '같은 옷을 여러 방식으로 입어봐요. 출근룩과 주말룩을 주로 올려요.',
    );
    expect(find.text('활동명'), findsOneWidget);
    expect(find.text('소개'), findsOneWidget);
    expect(find.text('잘 만드는 콘텐츠'), findsOneWidget);
    // 자유 꼬리표가 앞, 원칙 꼬리표가 뒤다.
    expect(find.text('#데일리룩'), findsOneWidget);
    expect(find.text('#액세서리'), findsOneWidget);
    expect(find.text('#얼굴출연없음'), findsOneWidget);
    expect(find.text('+ 추가'), findsOneWidget);
    expect(find.text('희망 제작비'), findsOneWidget);
    expect(find.text('30만 원부터'), findsOneWidget);
    expect(find.text('가능한 시작일'), findsOneWidget);
    expect(find.text('11월 16일 이후'), findsOneWidget);
    expect(find.text('저장하기'), findsOneWidget);
    expect(find.bySemanticsLabel('현재 프로필 사진'), findsOneWidget);
    expect(find.bySemanticsLabel('사진 바꾸기'), findsOneWidget);
  });

  testWidgets('shows the load failure card when the profile is unreadable', (
    tester,
  ) async {
    await _open(
      tester,
      repo: FakeCreatorProfileRepository(profile: _profile())..failFetch = true,
    );

    expect(find.text('프로필을 불러오지 못했어요.'), findsOneWidget);
    expect(find.byKey(EditProfilePage.saveKey), findsNothing);
  });

  testWidgets('sends only the changed fields on save', (tester) async {
    final repo = FakeCreatorProfileRepository(profile: _profile());
    await _open(tester, repo: repo);
    final closed = _closed!;

    await tester.enterText(find.byKey(EditProfilePage.bioKey), '새 소개예요');
    await tester.pump();
    await _tapSave(tester);

    final patch = repo.patches.single;
    expect(patch.bio!.value, '새 소개예요');
    expect(patch.displayName, isNull);
    expect(patch.customTags, isNull);
    expect(patch.availableFrom, isNull);
    expect(patch.feeBand, isNull);
    expect(patch.photoPath, isNull);
    expect(await closed, isTrue);
    expect(topPath(tester), isNot(AppRoutes.creatorProfileEditor));
  });

  testWidgets('does not send an untouched bio when only the name changes', (
    tester,
  ) async {
    final repo = FakeCreatorProfileRepository(profile: _profile());
    await _open(tester, repo: repo);

    await tester.enterText(find.byKey(EditProfilePage.nameKey), '새 활동명');
    await tester.pump();
    await _tapSave(tester);

    final patch = repo.patches.single;
    expect(patch.displayName, '새 활동명');
    expect(patch.bio, isNull);
  });

  testWidgets('sends a cleared bio as an explicit null', (tester) async {
    final repo = FakeCreatorProfileRepository(profile: _profile());
    await _open(tester, repo: repo);

    await tester.enterText(find.byKey(EditProfilePage.bioKey), '');
    await tester.pump();
    await _tapSave(tester);

    final patch = repo.patches.single;
    expect(patch.bio, isNotNull);
    expect(patch.bio!.value, isNull);
  });

  testWidgets('does not call the server when nothing changed', (tester) async {
    final repo = FakeCreatorProfileRepository(profile: _profile());
    await _open(tester, repo: repo);
    final closed = _closed!;

    await _tapSave(tester);

    expect(repo.patchCalls, 0);
    // 바뀐 것이 없으면 저장하지 않고 바로 돌아간다.
    expect(await closed, isNot(true));
    expect(topPath(tester), isNot(AppRoutes.creatorProfileEditor));
  });

  testWidgets('adds a tag and hides add at three tags', (tester) async {
    final repo = FakeCreatorProfileRepository(profile: _profile());
    await _open(tester, repo: repo);

    await tester.tap(find.text('+ 추가'));
    await tester.pumpAndSettle();
    expect(find.text('꼬리표 추가'), findsOneWidget);
    expect(find.text('데일리룩'), findsOneWidget); // 예시 글
    await tester.enterText(find.byKey(EditProfilePage.tagFieldKey), '#새 꼬리');
    await tester.pump();
    // `#`와 공백은 입력되지 않는다.
    expect(_field(tester, EditProfilePage.tagFieldKey).controller!.text, '새꼬리');
    await tester.tap(find.text('추가'));
    await tester.pumpAndSettle();

    expect(find.text('#새꼬리'), findsOneWidget);
    // 자유 꼬리표가 3개가 되면 `+ 추가`가 사라진다.
    expect(find.text('+ 추가'), findsNothing);

    await _tapSave(tester);
    expect(repo.patches.single.customTags, ['데일리룩', '액세서리', '새꼬리']);
  });

  testWidgets('stops a tag at 12 characters', (tester) async {
    await _open(tester);

    await tester.tap(find.text('+ 추가'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byKey(EditProfilePage.tagFieldKey),
      '가나다라마바사아자차카타파하',
    );
    await tester.pump();

    expect(
      _field(tester, EditProfilePage.tagFieldKey).controller!.text,
      '가나다라마바사아자차카타',
    );
  });

  testWidgets('does not add a blank tag', (tester) async {
    final repo = FakeCreatorProfileRepository(profile: _profile());
    await _open(tester, repo: repo);

    await tester.tap(find.text('+ 추가'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(EditProfilePage.tagFieldKey), '# ');
    await tester.pump();
    // `#`와 공백만 있으면 입력이 비어 `추가`가 꺼진다.
    final add = tester.widget<CoraPrimaryButton>(
      find.widgetWithText(CoraPrimaryButton, '추가'),
    );
    expect(add.onPressed, isNull);
    await tester.tap(find.text('추가'));
    await tester.pumpAndSettle();
    expect(find.text('꼬리표 추가'), findsOneWidget);
    expect(repo.patchCalls, 0);
  });

  testWidgets('removes a custom tag after confirming', (tester) async {
    final repo = FakeCreatorProfileRepository(profile: _profile());
    await _open(tester, repo: repo);

    await tester.tap(find.text('#데일리룩'));
    await tester.pumpAndSettle();
    expect(find.text('꼬리표를 지울까요?'), findsOneWidget);
    await tester.tap(find.text('지우기'));
    await tester.pumpAndSettle();

    expect(find.text('#데일리룩'), findsNothing);
    expect(find.text('#액세서리'), findsOneWidget);

    await _tapSave(tester);
    expect(repo.patches.single.customTags, ['액세서리']);
  });

  testWidgets('keeps a custom tag when the confirm is cancelled', (
    tester,
  ) async {
    await _open(tester);

    await tester.tap(find.text('#데일리룩'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('취소'));
    await tester.pumpAndSettle();

    expect(find.text('#데일리룩'), findsOneWidget);
    expect(find.text('꼬리표를 지울까요?'), findsNothing);
  });

  testWidgets('opens principles when a principle tag is tapped', (
    tester,
  ) async {
    await _open(tester);

    await tester.tap(find.text('#얼굴출연없음'));
    await tester.pumpAndSettle();

    expect(topPath(tester), AppRoutes.creatorPrinciples);
  });

  testWidgets(
    'reads the principle values again when coming back from principles',
    (tester) async {
      final repo = FakeCreatorProfileRepository(profile: _profile());
      await _open(tester, repo: repo);

      await tester.enterText(find.byKey(EditProfilePage.nameKey), '고친 이름');
      await tester.pump();
      await tester.tap(find.text('#얼굴출연없음'));
      await tester.pumpAndSettle();
      // 원칙 화면에서 원칙을 바꿔 저장한 것처럼 서버의 값이 바뀐다.
      repo.profile = _profile(
        principleTags: const ['패션', '솔직후기'],
        feeBand: FeeBand.w500kPlus,
      );
      // 원칙 화면의 `나중에`가 E6으로 돌아온다(홈으로 가지 않는다).
      await tester.tap(find.byKey(PrinciplesPage.laterKey));
      await tester.pumpAndSettle();

      expect(topPath(tester), AppRoutes.creatorProfileEditor);
      expect(find.text('#패션'), findsOneWidget);
      expect(find.text('#솔직후기'), findsOneWidget);
      expect(find.text('#얼굴출연없음'), findsNothing);
      expect(find.text('50만 원부터'), findsOneWidget);
      // 고치던 활동명은 그대로고, 원칙이 바꾼 값은 저장할 변경에 들어가지 않는다.
      expect(_field(tester, EditProfilePage.nameKey).controller!.text, '고친 이름');
      await _tapSave(tester);
      final patch = repo.patches.single;
      expect(patch.displayName, '고친 이름');
      expect(patch.feeBand, isNull);
    },
  );

  testWidgets('comes back from principles with the back arrow', (tester) async {
    await _open(tester);

    await tester.tap(find.text('#얼굴출연없음'));
    await tester.pumpAndSettle();
    expect(topPath(tester), AppRoutes.creatorPrinciples);
    await tester.tap(find.bySemanticsLabel('이전 질문'));
    await tester.pumpAndSettle();

    expect(topPath(tester), AppRoutes.creatorProfileEditor);
  });

  testWidgets('opens principles when the fee is tapped without principles', (
    tester,
  ) async {
    final repo = FakeCreatorProfileRepository(
      profile: _profile(feeBand: null, principleTags: const []),
    );
    await _open(tester, repo: repo);

    expect(find.text('정하기'), findsOneWidget);
    await tester.tap(find.byKey(EditProfilePage.feeKey));
    await tester.pumpAndSettle();

    expect(topPath(tester), AppRoutes.creatorPrinciples);
  });

  testWidgets('changes the fee band from the four-choice sheet', (
    tester,
  ) async {
    final repo = FakeCreatorProfileRepository(profile: _profile());
    await _open(tester, repo: repo);

    await tester.tap(find.byKey(EditProfilePage.feeKey));
    await tester.pumpAndSettle();
    for (final label in ['20만 원부터', '40만 원부터', '50만 원부터']) {
      expect(find.text(label), findsOneWidget);
    }
    // 시트 제목과 칸 이름이 둘 다 `희망 제작비`다.
    expect(find.text('희망 제작비'), findsNWidgets(2));
    await tester.tap(find.text('40만 원부터'));
    await tester.pumpAndSettle();

    expect(find.text('40만 원부터'), findsOneWidget);
    await _tapSave(tester);
    expect(repo.patches.single.feeBand, FeeBand.w400k);
  });

  testWidgets('clears the available date from the date sheet', (tester) async {
    final repo = FakeCreatorProfileRepository(profile: _profile());
    await _open(tester, repo: repo);

    await tester.tap(find.byKey(EditProfilePage.availableKey));
    await tester.pumpAndSettle();
    expect(find.byType(CalendarDatePicker), findsOneWidget);
    await tester.tap(find.text('지우기'));
    await tester.pumpAndSettle();

    expect(find.text('언제든'), findsOneWidget);
    await _tapSave(tester);
    final patch = repo.patches.single;
    expect(patch.availableFrom, isNotNull);
    expect(patch.availableFrom!.value, isNull);
  });

  testWidgets('sets a new available date from the calendar', (tester) async {
    final repo = FakeCreatorProfileRepository(profile: _profile());
    await _open(tester, repo: repo);

    await tester.tap(find.byKey(EditProfilePage.availableKey));
    await tester.pumpAndSettle();
    await tester.tap(find.text('20'));
    await tester.pump();
    await tester.tap(find.text('정하기'));
    await tester.pumpAndSettle();

    expect(find.text('11월 20일 이후'), findsOneWidget);
    await _tapSave(tester);
    expect(repo.patches.single.availableFrom!.value, DateTime(2026, 11, 20));
  });

  testWidgets(
    'shows anytime for a past available date and does not resend it',
    (tester) async {
      final repo = FakeCreatorProfileRepository(
        profile: _profile(availableFrom: DateTime(2026, 11, 1)),
      );
      await _open(tester, repo: repo);

      expect(find.text('언제든'), findsOneWidget);
      await _tapSave(tester);
      expect(repo.patchCalls, 0);
    },
  );

  testWidgets('uploads a picked photo and sends its path', (tester) async {
    final repo = FakeCreatorProfileRepository(profile: _profile());
    final picker = FakePhotoPicker(
      next: PickedPhoto(bytes: Uint8List(8), contentType: 'image/jpeg'),
    );
    final uploader = FakePhotoUploader()..path = 'creators/u1/new.jpg';
    await _open(tester, repo: repo, picker: picker, uploader: uploader);

    await tester.tap(find.bySemanticsLabel('사진 바꾸기'));
    await tester.pumpAndSettle();
    await _tapSave(tester);

    expect(uploader.lastPurpose, PhotoPurpose.creatorPhoto);
    expect(repo.patches.single.photoPath, 'creators/u1/new.jpg');
  });

  testWidgets('tells that a photo over 5MB is too large and sends nothing', (
    tester,
  ) async {
    final repo = FakeCreatorProfileRepository(profile: _profile());
    final picker = FakePhotoPicker(
      next: PickedPhoto(
        bytes: Uint8List(maxPhotoBytes + 1),
        contentType: 'image/jpeg',
      ),
    );
    await _open(tester, repo: repo, picker: picker);

    await tester.tap(find.bySemanticsLabel('사진 바꾸기'));
    await tester.pumpAndSettle();
    expect(find.text('사진이 너무 커요. 5MB 이하로 골라 주세요.'), findsOneWidget);
    await tester.pumpAndSettle(const Duration(seconds: 4));

    await _tapSave(tester);
    expect(repo.patchCalls, 0);
  });

  testWidgets('stays on the page with a notice when saving fails', (
    tester,
  ) async {
    final repo = FakeCreatorProfileRepository(profile: _profile())
      ..failPatch = true;
    await _open(tester, repo: repo);

    await tester.enterText(find.byKey(EditProfilePage.bioKey), '새 소개');
    await tester.pump();
    await tester.tap(find.byKey(EditProfilePage.saveKey));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));

    expect(topPath(tester), AppRoutes.creatorProfileEditor);
    expect(find.text('저장하지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
    // 3초 뒤에 사라진다.
    await tester.pumpAndSettle(const Duration(seconds: 4));
    expect(find.text('저장하지 못했어요. 다시 시도해 주세요.'), findsNothing);
    // 입력은 남아 있어 다시 시도할 수 있다.
    expect(_field(tester, EditProfilePage.bioKey).controller!.text, '새 소개');
  });

  testWidgets('shows the server message when it rejects the input', (
    tester,
  ) async {
    final repo = FakeCreatorProfileRepository(profile: _profile())
      ..failPatchMessage = '소개에는 연락처나 주소를 넣을 수 없어요.';
    await _open(tester, repo: repo);

    await tester.enterText(find.byKey(EditProfilePage.bioKey), '010-0000-0001');
    await tester.pump();
    await tester.tap(find.byKey(EditProfilePage.saveKey));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));

    expect(find.text('소개에는 연락처나 주소를 넣을 수 없어요.'), findsOneWidget);
    expect(topPath(tester), AppRoutes.creatorProfileEditor);
    await tester.pumpAndSettle(const Duration(seconds: 4));
  });

  testWidgets('blocks the save button while saving', (tester) async {
    final hold = Completer<void>();
    final repo = FakeCreatorProfileRepository(profile: _profile())
      ..holdPatch = hold;
    await _open(tester, repo: repo);
    final closed = _closed!;

    await tester.enterText(find.byKey(EditProfilePage.bioKey), '새 소개');
    await tester.pump();
    await tester.tap(find.byKey(EditProfilePage.saveKey));
    await tester.pump();
    // 저장 중에 다시 눌러도 한 번만 보낸다.
    await tester.tap(find.byKey(EditProfilePage.saveKey));
    await tester.pump();
    expect(repo.patchCalls, 1);

    hold.complete();
    await tester.pumpAndSettle();
    expect(await closed, isTrue);
    expect(repo.patchCalls, 1);
  });

  testWidgets('disables both text fields while saving', (tester) async {
    final hold = Completer<void>();
    final repo = FakeCreatorProfileRepository(profile: _profile())
      ..holdPatch = hold;
    await _open(tester, repo: repo);

    TextField field(Key key) => tester.widget<TextField>(find.byKey(key));
    expect(field(EditProfilePage.nameKey).enabled, isTrue);
    expect(field(EditProfilePage.bioKey).enabled, isTrue);

    await tester.enterText(find.byKey(EditProfilePage.bioKey), '새 소개');
    await tester.pump();
    await tester.tap(find.byKey(EditProfilePage.saveKey));
    await tester.pump();

    expect(field(EditProfilePage.nameKey).enabled, isFalse);
    expect(field(EditProfilePage.bioKey).enabled, isFalse);

    hold.complete();
    await tester.pumpAndSettle();
  });

  testWidgets('keeps the save button lime in dark', (tester) async {
    await _open(tester, dark: true);

    expect(_fillOf(tester, EditProfilePage.saveKey), CoraColors.dark.accent);
    expect(_fillOf(tester, EditProfilePage.saveKey), const Color(0xFFC6FF3D));
    final label = tester.widget<Text>(
      find.descendant(
        of: find.byKey(EditProfilePage.saveKey),
        matching: find.text('저장하기'),
      ),
    );
    expect(label.style?.color, const Color(0xFF1F2A00));
    expect(label.style?.fontWeight, FontWeight.w700);
  });

  testWidgets(
    'draws the camera button with the avatar edit tokens in light and dark',
    (tester) async {
      for (final dark in [false, true]) {
        // 앞 반복의 앱을 걷어 내고 새로 띄운다.
        await tester.pumpWidget(const SizedBox());
        await _open(tester, dark: dark);
        final colors = dark ? CoraColors.dark : CoraColors.light;

        final button = tester.widget<DecoratedBox>(
          find.descendant(
            of: find.byKey(EditProfilePage.cameraKey),
            matching: find.byType(DecoratedBox),
          ),
        );
        final decoration = button.decoration as BoxDecoration;
        expect(decoration.color, colors.avatarEditButton);
        expect(decoration.shape, BoxShape.circle);
        expect(
          decoration.boxShadow!.single.color,
          CoraShadows.avatarEdit(colors.avatarEditShadow).single.color,
        );
        expect(
          tester.getSize(find.byKey(EditProfilePage.cameraKey)),
          const Size(36, 36),
        );
        expect(
          tester.getSize(find.byKey(EditProfilePage.avatarKey)),
          const Size(104, 104),
        );
        final avatar = tester.widget<ColoredBox>(
          find
              .descendant(
                of: find.byKey(EditProfilePage.avatarKey),
                matching: find.byType(ColoredBox),
              )
              .first,
        );
        expect(avatar.color, colors.avatarPlaceholder);
      }
    },
  );

  testWidgets('does not overflow at 1.3x text scale', (tester) async {
    final repo = FakeCreatorProfileRepository(
      profile: _profile(customTags: const ['가나다라마바사아자차카타', '액세서리', '데일리룩']),
    );
    await _open(tester, repo: repo, smallPhoneLargeText: true);

    expect(tester.takeException(), isNull);
    // 키보드 없이도 저장 단추가 보이고, 칸 영역은 스크롤된다.
    expect(find.byKey(EditProfilePage.saveKey), findsOneWidget);
    await tester.drag(
      find.byType(SingleChildScrollView).first,
      const Offset(0, -300),
    );
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });

  testWidgets('lays out the canvas sizes at 390 x 844', (tester) async {
    await _open(tester);
    useCanvasPhone(tester);
    await tester.pumpAndSettle();

    Rect boxOf(Key fieldKey) => tester.getRect(
      find
          .ancestor(
            of: find.byKey(fieldKey),
            matching: find.byType(DecoratedBox),
          )
          .first,
    );
    // 캔버스: 머리 64, 사진 위 8, 칸 위 20(사진 아래 기준), 칸 좌우 16, 칸 사이 10.
    final avatar = tester.getRect(find.byKey(EditProfilePage.avatarKey));
    expect(avatar, const Rect.fromLTWH(143, 72, 104, 104));
    final camera = tester.getRect(find.byKey(EditProfilePage.cameraKey));
    expect(camera.right, avatar.right);
    expect(camera.bottom, avatar.bottom);

    final name = boxOf(EditProfilePage.nameKey);
    expect(name.left, 16);
    expect(name.width, 358);
    expect(name.top, avatar.bottom + 20);
    final bio = boxOf(EditProfilePage.bioKey);
    expect(bio.top, closeTo(name.bottom + 10, 0.01));
    final tags = tester.getRect(find.byKey(EditProfilePage.tagsKey));
    expect(tags.top, closeTo(bio.bottom + 10, 0.01));
    expect(tags.width, 358);
    final fee = tester.getRect(find.byKey(EditProfilePage.feeKey));
    final date = tester.getRect(find.byKey(EditProfilePage.availableKey));
    expect(fee.top, closeTo(tags.bottom + 10, 0.01));
    expect(fee.width, 174);
    expect(date.width, 174);
    expect(date.left, fee.right + 10);
    // 소개는 세 줄(15px, 줄 높이 1.55)이다. Flutter는 입력 칸의 줄 높이를 정수로 맞춰 CSS(119.1)와 1px쯤 어긋난다.
    expect(bio.height, closeTo(14 + 17.376 + 4 + 3 * 15 * 1.55 + 14, 1.5));

    final save = tester.getRect(find.byKey(EditProfilePage.saveKey));
    expect(save, const Rect.fromLTWH(16, 844 - 32 - 58, 358, 58));
  });
}
