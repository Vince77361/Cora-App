import 'dart:async';

import 'package:cora/core/media/photo_picker.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/core/ui/cora_primary_button.dart';
import 'package:cora/core/ui/cora_state_view.dart';
import 'package:cora/features/auth/domain/current_user_provider.dart';
import 'package:cora/features/store_onboarding/domain/my_store.dart';
import 'package:cora/features/store_onboarding/domain/store_repository_provider.dart';
import 'package:cora/features/store_onboarding/presentation/pages/store_edit_page.dart';
import 'package:cora/features/store_onboarding/presentation/pages/store_page_preview_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_photos.dart';
import '../../support/load_app_fonts.dart';
import 'fake_store_repository.dart';
import 'store_app_harness.dart';

Finder _input(String name) => find.byKey(ValueKey('storeEdit.$name'));

Future<void> _openEdit(
  WidgetTester tester, {
  FakeStoreRepository? stores,
  FakePhotoPicker? picker,
  FakePhotoUploader? uploader,
}) async {
  await pumpStoreApp(
    tester,
    stores: stores ?? FakeStoreRepository(store: sampleStore()),
    picker: picker,
    uploader: uploader,
  );
  // A3의 항목 칸을 눌러 연다(옛 `정보 고치기` 버튼은 없다).
  await tester.tap(find.text('대표 메뉴'));
  await tester.pumpAndSettle();
}

/// 시트 뒤에는 가게 페이지가 그대로 남아 있어, 고치기 화면 안에서만 찾는다.
Finder _inEdit(Finder finder) =>
    find.descendant(of: find.byType(StoreEditPage), matching: finder);

Finder _text(String text) => _inEdit(find.text(text));

VoidCallback? _saveAction(WidgetTester tester) => tester
    .widget<CoraPrimaryButton>(_inEdit(find.byType(CoraPrimaryButton)))
    .onPressed;

Future<void> _scrollTo(WidgetTester tester, Finder finder) =>
    tester.scrollUntilVisible(
      finder,
      120,
      scrollable: _inEdit(find.byType(Scrollable)).first,
    );

void main() {
  setUpAll(loadAppFonts);

  testWidgets('shows the field names and the filled values', (tester) async {
    await _openEdit(tester);

    expect(_text('가게 정보 고치기'), findsOneWidget);
    expect(_text('가게 이름'), findsOneWidget);
    expect(_text('업종'), findsOneWidget);
    expect(_text('동네'), findsOneWidget);
    expect(_text('업종 분류'), findsOneWidget);
    expect(_text('지역'), findsOneWidget);
    expect(_text('구·군'), findsOneWidget);
    expect(_text('대표 메뉴'), findsOneWidget);
    expect(_text('영업시간'), findsOneWidget);
    await _scrollTo(tester, _text('소개'));
    expect(_text('좌석'), findsOneWidget);
    expect(_text('찍기 좋은 시간'), findsOneWidget);
    expect(_text('소개'), findsOneWidget);
    expect(_text('사진 바꾸기'), findsOneWidget);
    expect(_text('저장'), findsOneWidget);
    expect(_text('한그릇 라멘'), findsOneWidget);
    expect(_text('맛집·카페'), findsOneWidget);
    expect(_text('서울특별시'), findsOneWidget);
  });

  testWidgets('has an address box with the saved address, up to 100 chars', (
    tester,
  ) async {
    await _openEdit(tester, stores: FakeStoreRepository(store: naverStore()));

    expect(_text('주소'), findsOneWidget);
    expect(_text('서울 성동구 성수이로 100'), findsOneWidget);
    final field = tester.widget<TextField>(_input('address'));
    expect(
      field.inputFormatters!
          .whereType<LengthLimitingTextInputFormatter>()
          .single
          .maxLength,
      100,
    );
  });

  testWidgets('saves a new address and the preview shows it', (tester) async {
    final stores = FakeStoreRepository(store: naverStore());
    await _openEdit(tester, stores: stores);

    await tester.enterText(_input('address'), '서울 성동구 아차산로 33');
    await tester.pump();
    await tester.tap(_text('저장'));
    await tester.pumpAndSettle();

    expect(stores.edits.single.address, '서울 성동구 아차산로 33');
    expect(stores.edits.single.name, isNull);
    expect(find.byType(StorePagePreviewPage), findsOneWidget);
    expect(find.text('서울 성동구 아차산로 33'), findsOneWidget);
  });

  testWidgets('saves edits and returns to the preview', (tester) async {
    final stores = FakeStoreRepository(store: sampleStore());
    await _openEdit(tester, stores: stores);

    await tester.enterText(_input('name'), '두그릇 라멘');
    await tester.enterText(_input('hours'), '10:00 – 20:00');
    await tester.pump();
    await tester.tap(_text('저장'));
    await tester.pumpAndSettle();

    final edit = stores.edits.single;
    expect(edit.name, '두그릇 라멘');
    expect(edit.hours, '10:00 – 20:00');
    // 건드리지 않은 칸은 보내지 않는다(서버가 보낸 칸의 "네이버" 표시를 빼기 때문이다).
    expect(edit.industry, isNull);
    expect(edit.regionSido, isNull);
    expect(edit.coverPhotoPath, isNull);
    expect(find.byType(StoreEditPage), findsNothing);
    expect(find.byType(StorePagePreviewPage), findsOneWidget);
    expect(find.text('두그릇 라멘'), findsOneWidget);
    expect(find.text('10:00 – 20:00'), findsOneWidget);
  });

  testWidgets('lets the owner switch reservation required on and off', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    final stores = FakeStoreRepository(store: sampleStore());
    await _openEdit(tester, stores: stores);

    final row = _inEdit(find.bySemanticsLabel('예약이 필요한 가게예요'));
    await _scrollTo(tester, row);
    expect(
      tester.getSemantics(row),
      isSemantics(hasToggledState: true, isToggled: false, hasTapAction: true),
    );

    await tester.tap(row);
    await tester.pump();
    expect(
      tester.getSemantics(row),
      isSemantics(hasToggledState: true, isToggled: true),
    );
    await tester.tap(_text('저장'));
    await tester.pumpAndSettle();

    // 스위치만 바꾸면 스위치 값만 보낸다(다른 칸의 "네이버" 표시를 지우지 않게).
    expect(stores.edits.single.reservationRequired, isTrue);
    expect(stores.edits.single.name, isNull);
    expect(stores.store!.reservationRequired, isTrue);

    // 다시 열면 켜진 채로 보이고, 끄고 저장하면 꺼진다.
    await tester.tap(find.text('대표 메뉴'));
    await tester.pumpAndSettle();
    await _scrollTo(tester, row);
    expect(
      tester.getSemantics(row),
      isSemantics(hasToggledState: true, isToggled: true),
    );
    await tester.tap(row);
    await tester.pump();
    await tester.tap(_text('저장'));
    await tester.pumpAndSettle();

    expect(stores.edits, hasLength(2));
    expect(stores.edits.last.reservationRequired, isFalse);
    expect(stores.store!.reservationRequired, isFalse);
    semantics.dispose();
  });

  testWidgets('does not send the reservation switch when it is untouched', (
    tester,
  ) async {
    final stores = FakeStoreRepository(store: sampleStore());
    await _openEdit(tester, stores: stores);

    await tester.enterText(_input('hours'), '10:00 – 20:00');
    await tester.pump();
    await tester.tap(_text('저장'));
    await tester.pumpAndSettle();

    expect(stores.edits.single.reservationRequired, isNull);
  });

  testWidgets('the save button is off while the store name is empty', (
    tester,
  ) async {
    await _openEdit(tester);

    await tester.enterText(_input('name'), '   ');
    await tester.pump();

    expect(_saveAction(tester), isNull);

    await tester.enterText(_input('name'), '새 이름');
    await tester.pump();
    expect(_saveAction(tester), isNotNull);
  });

  testWidgets('keeps the input and toasts an error when saving fails', (
    tester,
  ) async {
    final stores = FakeStoreRepository(store: sampleStore())..failUpdate = true;
    await _openEdit(tester, stores: stores);

    await tester.enterText(_input('name'), '두그릇 라멘');
    await tester.pump();
    await tester.tap(_text('저장'));
    await tester.pumpAndSettle();

    expect(find.byType(StoreEditPage), findsOneWidget);
    // 문구는 토스트로만 뜨고 저장 단추 위 본문에는 남지 않는다.
    expect(find.text('저장하지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(StoreEditPage),
        matching: find.text('저장하지 못했어요. 다시 시도해 주세요.'),
      ),
      findsNothing,
    );
    expect(_text('두그릇 라멘'), findsOneWidget);
    expect(_saveAction(tester), isNotNull);

    // 토스트가 사라진 뒤 같은 실패가 또 나도 다시 뜬다.
    await tester.pump(const Duration(seconds: 4));
    expect(find.text('저장하지 못했어요. 다시 시도해 주세요.'), findsNothing);
    await tester.tap(_text('저장'));
    await tester.pumpAndSettle();
    expect(find.text('저장하지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets('picks the industry class and the province from sheets', (
    tester,
  ) async {
    final stores = FakeStoreRepository(store: sampleStore(regionSido: null));
    await _openEdit(tester, stores: stores);

    expect(_text('시·도 고르기'), findsOneWidget);
    await tester.tap(_text('맛집·카페'));
    await tester.pumpAndSettle();
    // 13개 분류가 시트에 있다.
    expect(find.text('다이어트 보조제'), findsOneWidget);
    await tester.tap(find.text('뷰티·미용'));
    await tester.pumpAndSettle();

    await tester.tap(_text('시·도 고르기'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('부산광역시'));
    await tester.pumpAndSettle();
    await tester.enterText(_input('regionSigungu'), '해운대구');
    await tester.pump();
    await tester.tap(_text('저장'));
    await tester.pumpAndSettle();

    final edit = stores.edits.single;
    expect(edit.industry, IndustryCategory.beauty);
    expect(edit.regionSido, '부산광역시');
    expect(edit.regionSigungu, '해운대구');
  });

  testWidgets('shows all 17 provinces in the sheet', (tester) async {
    await _openEdit(tester);

    await tester.tap(_text('서울특별시'));
    await tester.pumpAndSettle();

    final list = find.byKey(StoreEditPage.sidoListKey);
    expect(list, findsOneWidget);
    await tester.drag(list, const Offset(0, -2000));
    await tester.pumpAndSettle();
    expect(find.text('제주특별자치도'), findsOneWidget);
  });

  testWidgets('uploads the picked photo and sends its path on save', (
    tester,
  ) async {
    final stores = FakeStoreRepository(store: sampleStore());
    final picker = FakePhotoPicker(
      next: PickedPhoto(bytes: Uint8List(8), contentType: 'image/png'),
    );
    final uploader = FakePhotoUploader()..path = 'stores/user-1/new.png';
    await _openEdit(tester, stores: stores, picker: picker, uploader: uploader);

    await tester.tap(_text('사진 바꾸기'));
    await tester.pumpAndSettle();
    await tester.tap(_text('저장'));
    await tester.pumpAndSettle();

    expect(uploader.uploadCalls, 1);
    expect(uploader.lastContentType, 'image/png');
    expect(stores.edits.single.coverPhotoPath, 'stores/user-1/new.png');
  });

  testWidgets('toasts the size message when the picked photo is over 5MB', (
    tester,
  ) async {
    final picker = FakePhotoPicker(
      next: PickedPhoto(
        bytes: Uint8List(5 * 1024 * 1024 + 1),
        contentType: 'image/jpeg',
      ),
    );
    final uploader = FakePhotoUploader();
    await _openEdit(tester, picker: picker, uploader: uploader);

    await tester.tap(_text('사진 바꾸기'));
    await tester.pumpAndSettle();

    expect(find.text('사진이 너무 커요. 5MB 이하로 골라 주세요.'), findsOneWidget);
    expect(uploader.uploadCalls, 0);
  });

  testWidgets('toasts the failure message when the photo upload fails', (
    tester,
  ) async {
    final picker = FakePhotoPicker(
      next: PickedPhoto(bytes: Uint8List(8), contentType: 'image/jpeg'),
    );
    final uploader = FakePhotoUploader()..fail = true;
    await _openEdit(tester, picker: picker, uploader: uploader);

    await tester.tap(_text('사진 바꾸기'));
    await tester.pumpAndSettle();

    expect(find.text('사진을 올리지 못했어요. 다시 시도해 주세요.'), findsOneWidget);

    // 같은 실패가 연달아 나도 두 번째 토스트가 다시 뜬다.
    await tester.pump(const Duration(seconds: 4));
    expect(find.text('사진을 올리지 못했어요. 다시 시도해 주세요.'), findsNothing);
    await tester.tap(_text('사진 바꾸기'));
    await tester.pumpAndSettle();
    expect(find.text('사진을 올리지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets('the save button waits while a photo is uploading', (
    tester,
  ) async {
    final picker = FakePhotoPicker(
      next: PickedPhoto(bytes: Uint8List(8), contentType: 'image/jpeg'),
    );
    final uploader = FakePhotoUploader()..hold = Completer<void>();
    await _openEdit(tester, picker: picker, uploader: uploader);

    await tester.tap(_text('사진 바꾸기'));
    await tester.pump();
    await tester.pump();

    expect(_text('사진을 올리는 중이에요'), findsOneWidget);
    expect(_saveAction(tester), isNull);

    uploader.hold!.complete();
    await tester.pumpAndSettle();
    expect(_saveAction(tester), isNotNull);
  });

  group('while the store is loading', () {
    Future<void> pumpEdit(WidgetTester tester, FakeStoreRepository stores) =>
        tester.pumpWidget(
          ProviderScope(
            overrides: [
              storeRepositoryProvider.overrideWithValue(stores),
              // 내 가게는 로그인한 사용자가 있어야 불러온다.
              currentUserIdProvider.overrideWithValue('u1'),
            ],
            child: MaterialApp(
              theme: coraLightTheme,
              home: const StoreEditPage(),
            ),
          ),
        );

    testWidgets('shows the shared loading state until the store arrives', (
      tester,
    ) async {
      final hold = Completer<void>();
      await pumpEdit(
        tester,
        FakeStoreRepository(store: sampleStore())..holdFetch = hold,
      );
      await tester.pump();

      expect(find.byType(CoraStateView), findsOneWidget);
      expect(find.text('불러오는 중'), findsOneWidget);

      hold.complete();
      await tester.pumpAndSettle();
      expect(find.byType(CoraStateView), findsNothing);
      expect(find.text('가게 정보 고치기'), findsOneWidget);
    });

    testWidgets('shows the shared failed state and retries', (tester) async {
      final stores = FakeStoreRepository(store: sampleStore())
        ..failFetch = true;
      await pumpEdit(tester, stores);
      await tester.pumpAndSettle();

      expect(find.byType(CoraStateView), findsOneWidget);
      expect(find.text('가게 정보를 불러오지 못했어요.'), findsOneWidget);
      expect(find.text('연결이 불안정해요. 잠시 뒤 다시 시도해 주세요.'), findsOneWidget);

      stores.failFetch = false;
      await tester.tap(find.text('다시 시도'));
      await tester.pumpAndSettle();
      expect(find.byType(CoraStateView), findsNothing);
      expect(find.text('가게 정보 고치기'), findsOneWidget);
    });
  });
}
