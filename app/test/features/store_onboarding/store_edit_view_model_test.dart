import 'dart:typed_data';

import 'package:cora/core/media/photo_picker.dart';
import 'package:cora/features/settings/domain/settings_repository.dart';
import 'package:cora/features/settings/presentation/viewmodels/settings_view_model.dart';
import 'package:cora/features/store_onboarding/domain/my_store.dart';
import 'package:cora/features/store_onboarding/presentation/viewmodels/my_store_view_model.dart';
import 'package:cora/features/store_onboarding/presentation/viewmodels/store_edit_view_model.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_photos.dart';
import '../settings/fake_settings_repository.dart';
import 'fake_store_repository.dart';
import 'store_view_model_support.dart';

Future<ProviderContainer> _open({
  FakeStoreRepository? stores,
  FakePhotoPicker? picker,
  FakePhotoUploader? uploader,
}) async {
  final container = storeContainer(
    stores: stores ?? FakeStoreRepository(store: sampleStore()),
    picker: picker,
    uploader: uploader,
  );
  await container.read(myStoreViewModelProvider.future);
  container.listen(storeEditViewModelProvider, (_, _) {});
  await container.read(storeEditViewModelProvider.future);
  return container;
}

StoreEditViewModel _vm(ProviderContainer c) =>
    c.read(storeEditViewModelProvider.notifier);
StoreEditState _state(ProviderContainer c) =>
    c.read(storeEditViewModelProvider).requireValue;

void main() {
  test('starts from the saved store', () async {
    final c = await _open();

    expect(_state(c).valueOf(StoreTextField.name), '한그릇 라멘');
    expect(_state(c).valueOf(StoreTextField.hours), '11:30 – 21:00');
    expect(_state(c).industry, IndustryCategory.foodCafe);
    expect(_state(c).regionSido, '서울특별시');
  });

  test('cannot save without a store name', () async {
    final c = await _open();

    _vm(c).setText(StoreTextField.name, '  ');
    expect(_state(c).canSave, isFalse);
    expect(await _vm(c).save(), isFalse);

    _vm(c).setText(StoreTextField.name, '새 이름');
    expect(_state(c).canSave, isTrue);
  });

  test('save sends trimmed values and updates the shared store', () async {
    final stores = FakeStoreRepository(store: sampleStore());
    final c = await _open(stores: stores);
    _vm(c).setText(StoreTextField.name, ' 두그릇 라멘 ');
    _vm(c).setText(StoreTextField.seats, '');
    _vm(c).setIndustry(IndustryCategory.beauty);
    _vm(c).setRegionSido('부산광역시');

    expect(await _vm(c).save(), isTrue);

    final edit = stores.edits.single;
    expect(edit.name, '두그릇 라멘');
    // 비운 항목은 빈 글자로 보내 서버가 지우게 한다.
    expect(edit.seats, '');
    expect(edit.industry, IndustryCategory.beauty);
    expect(edit.regionSido, '부산광역시');
    expect(c.read(myStoreViewModelProvider).value?.name, '두그릇 라멘');
  });

  test('save reloads the settings card right away', () async {
    final settings = FakeSettingsRepository(summary: storeSummary);
    final container = storeContainer(
      stores: FakeStoreRepository(store: sampleStore()),
      overrides: [settingsRepositoryProvider.overrideWithValue(settings)],
    );
    await container.read(myStoreViewModelProvider.future);
    container.listen(settingsViewModelProvider, (_, _) {});
    await container.read(settingsViewModelProvider.future);
    container.listen(storeEditViewModelProvider, (_, _) {});
    await container.read(storeEditViewModelProvider.future);
    expect(settings.fetchCalls, 1);

    container
        .read(storeEditViewModelProvider.notifier)
        .setText(StoreTextField.name, '두그릇 라멘');
    expect(
      await container.read(storeEditViewModelProvider.notifier).save(),
      isTrue,
    );
    await container.read(settingsViewModelProvider.future);

    expect(settings.fetchCalls, 2);
  });

  test('a failed save does not reload the settings card', () async {
    final settings = FakeSettingsRepository(summary: storeSummary);
    final container = storeContainer(
      stores: FakeStoreRepository(store: sampleStore())..failUpdate = true,
      overrides: [settingsRepositoryProvider.overrideWithValue(settings)],
    );
    await container.read(myStoreViewModelProvider.future);
    container.listen(settingsViewModelProvider, (_, _) {});
    await container.read(settingsViewModelProvider.future);
    container.listen(storeEditViewModelProvider, (_, _) {});
    await container.read(storeEditViewModelProvider.future);

    container
        .read(storeEditViewModelProvider.notifier)
        .setText(StoreTextField.name, '두그릇 라멘');
    expect(
      await container.read(storeEditViewModelProvider.notifier).save(),
      isFalse,
    );

    expect(settings.fetchCalls, 1);
  });

  test('a failed save keeps the values and flags the failure', () async {
    final c = await _open(
      stores: FakeStoreRepository(store: sampleStore())..failUpdate = true,
    );
    _vm(c).setText(StoreTextField.name, '두그릇 라멘');

    expect(await _vm(c).save(), isFalse);

    expect(_state(c).saveFailed, isTrue);
    expect(_state(c).saving, isFalse);
    expect(_state(c).valueOf(StoreTextField.name), '두그릇 라멘');
    expect(c.read(myStoreViewModelProvider).value?.name, '한그릇 라멘');

    _vm(c).setText(StoreTextField.name, '두그릇 라멘!');
    expect(_state(c).saveFailed, isFalse);
  });

  test('changePhoto uploads for the store cover and keeps the path', () async {
    final uploader = FakePhotoUploader()..path = 'stores/user-1/a.jpg';
    final c = await _open(
      picker: FakePhotoPicker(
        next: PickedPhoto(bytes: Uint8List(4), contentType: 'image/jpeg'),
      ),
      uploader: uploader,
    );

    await _vm(c).changePhoto();

    expect(_state(c).coverPhotoPath, 'stores/user-1/a.jpg');
    expect(_state(c).coverPreview, isNotNull);
    expect(_state(c).uploadingPhoto, isFalse);
  });

  test('changePhoto does nothing when the picker is closed', () async {
    final uploader = FakePhotoUploader();
    final c = await _open(uploader: uploader);

    await _vm(c).changePhoto();

    expect(uploader.uploadCalls, 0);
    expect(_state(c).coverPhotoPath, isNull);
  });

  test('changePhoto reports a photo over 5MB without uploading it', () async {
    final uploader = FakePhotoUploader();
    final c = await _open(
      picker: FakePhotoPicker(
        next: PickedPhoto(
          bytes: Uint8List(5 * 1024 * 1024 + 1),
          contentType: 'image/jpeg',
        ),
      ),
      uploader: uploader,
    );

    await _vm(c).changePhoto();

    expect(_state(c).photoProblem, StorePhotoProblem.tooLarge);
    expect(uploader.uploadCalls, 0);
  });
  test('starts with the saved address', () async {
    final c = await _open(stores: FakeStoreRepository(store: naverStore()));

    expect(_state(c).valueOf(StoreTextField.address), '서울 성동구 성수이로 100');
  });

  test('sends address and clears it when blank', () async {
    final stores = FakeStoreRepository(store: naverStore());
    final c = await _open(stores: stores);

    _vm(c).setText(StoreTextField.address, ' 서울 성동구 아차산로 33 ');
    expect(await _vm(c).save(), isTrue);
    expect(stores.edits.last.address, '서울 성동구 아차산로 33');
    expect(c.read(myStoreViewModelProvider).value?.address, '서울 성동구 아차산로 33');

    final c2 = await _open(stores: stores);
    _vm(c2).setText(StoreTextField.address, '   ');
    expect(await _vm(c2).save(), isTrue);
    // 비우면 빈 글자로 보내 서버가 지우게 한다.
    expect(stores.edits.last.address, '');
    expect(c2.read(myStoreViewModelProvider).value?.address, isNull);
  });

  test(
    'leaves the address out when the store has none and it stays empty',
    () async {
      final stores = FakeStoreRepository(store: sampleStore());
      final c = await _open(stores: stores);
      _vm(c).setText(StoreTextField.hours, '10:00 – 20:00');

      expect(await _vm(c).save(), isTrue);

      expect(stores.edits.single.address, isNull);
    },
  );

  test('sends only the fields the owner changed', () async {
    // 서버는 요청에 담긴 칸의 "네이버" 표시를 뺀다(같은 값이어도). 건드리지 않은 칸까지 보내면
    // 영업시간만 고쳐도 표시가 모두 사라진다.
    final stores = FakeStoreRepository(store: naverStore());
    final c = await _open(stores: stores);
    _vm(c).setText(StoreTextField.hours, '10:00 – 20:00');

    expect(await _vm(c).save(), isTrue);

    final edit = stores.edits.single;
    expect(edit.hours, '10:00 – 20:00');
    expect(edit.name, isNull);
    expect(edit.category, isNull);
    expect(edit.industry, isNull);
    expect(edit.neighborhood, isNull);
    expect(edit.regionSido, isNull);
    expect(edit.regionSigungu, isNull);
    expect(edit.address, isNull);
    expect(edit.signatureMenu, isNull);
    expect(edit.seats, isNull);
    expect(edit.intro, isNull);
    expect(edit.coverPhotoPath, isNull);
    expect(
      c.read(myStoreViewModelProvider).value?.naverFilledFields,
      hasLength(5),
    );
  });

  test(
    'sends nothing when only surrounding spaces differ from the saved values',
    () async {
      final stores = FakeStoreRepository(store: naverStore());
      final c = await _open(stores: stores);
      _vm(c).setText(StoreTextField.name, ' 한그릇 라멘 ');

      expect(await _vm(c).save(), isTrue);

      // 공백만 다른 것은 바뀐 값이 아니고, 보낼 칸이 없으면 서버를 부르지 않는다.
      expect(stores.edits, isEmpty);
      expect(
        c.read(myStoreViewModelProvider).value?.naverFilledFields,
        hasLength(5),
      );
    },
  );

  test('drops the naver tag of the edited field only', () async {
    final stores = FakeStoreRepository(store: naverStore());
    final c = await _open(stores: stores);
    _vm(c).setText(StoreTextField.address, '서울 성동구 아차산로 33');

    expect(await _vm(c).save(), isTrue);

    expect(c.read(myStoreViewModelProvider).value?.naverFilledFields, [
      'name',
      'category',
      'industry',
      'region',
    ]);
  });

  test('sends nothing for a field changed and then put back', () async {
    final stores = FakeStoreRepository(store: naverStore());
    final c = await _open(stores: stores);
    _vm(c).setText(StoreTextField.address, '서울 성동구 아차산로 33');
    _vm(c).setText(StoreTextField.address, '서울 성동구 성수이로 100');
    _vm(c).setIndustry(IndustryCategory.beauty);
    _vm(c).setIndustry(IndustryCategory.foodCafe);
    _vm(c).setRegionSido('부산광역시');
    _vm(c).setRegionSido('서울특별시');

    expect(await _vm(c).save(), isTrue);

    expect(stores.edits, isEmpty);
    expect(_state(c).saving, isFalse);
  });

  test(
    'takes the saved values as the new baseline for the next save',
    () async {
      final stores = FakeStoreRepository(store: naverStore());
      final c = await _open(stores: stores);
      _vm(c).setText(StoreTextField.hours, '10:00 – 20:00');
      expect(await _vm(c).save(), isTrue);
      expect(stores.edits.single.hours, '10:00 – 20:00');

      // 같은 화면에서 저장 뒤 열 때의 값으로 되돌리면 그것도 바뀐 값이라 보낸다.
      _vm(c).setText(StoreTextField.hours, '11:30 – 21:00');
      expect(await _vm(c).save(), isTrue);
      expect(stores.edits, hasLength(2));
      expect(stores.edits.last.hours, '11:30 – 21:00');

      // 아무것도 안 바꾸고 다시 저장하면 보내지 않는다.
      expect(await _vm(c).save(), isTrue);
      expect(stores.edits, hasLength(2));
      expect(_state(c).saving, isFalse);
    },
  );

  test('does not resend an uploaded cover photo after it was saved', () async {
    final stores = FakeStoreRepository(store: naverStore());
    final c = await _open(
      stores: stores,
      picker: FakePhotoPicker(
        next: PickedPhoto(bytes: Uint8List(4), contentType: 'image/jpeg'),
      ),
    );
    await _vm(c).changePhoto();
    expect(await _vm(c).save(), isTrue);
    expect(stores.edits.single.coverPhotoPath, isNotNull);

    expect(await _vm(c).save(), isTrue);

    expect(stores.edits, hasLength(1));
  });

  test('sends blank text for cleared category and neighborhood and drops '
      'their naver marks', () async {
    final stores = FakeStoreRepository(store: naverStore());
    final c = await _open(stores: stores);
    _vm(c).setText(StoreTextField.category, '  ');
    _vm(c).setText(StoreTextField.neighborhood, '');

    expect(await _vm(c).save(), isTrue);

    final edit = stores.edits.single;
    expect(edit.category, '');
    expect(edit.neighborhood, '');
    expect(edit.name, isNull);
    expect(c.read(myStoreViewModelProvider).value?.naverFilledFields, [
      'name',
      'industry',
      'address',
    ]);
    expect(
      c.read(myStoreViewModelProvider).value?.categoryAndNeighborhood,
      isNull,
    );
  });

  test('sends only the industry and drops only its naver mark', () async {
    final stores = FakeStoreRepository(store: naverStore());
    final c = await _open(stores: stores);
    _vm(c).setIndustry(IndustryCategory.beauty);

    expect(await _vm(c).save(), isTrue);

    final edit = stores.edits.single;
    expect(edit.industry, IndustryCategory.beauty);
    expect(edit.category, isNull);
    expect(edit.neighborhood, isNull);
    expect(edit.regionSido, isNull);
    expect(c.read(myStoreViewModelProvider).value?.naverFilledFields, [
      'name',
      'category',
      'address',
      'region',
    ]);
  });

  test('drops the region mark when only the province changes', () async {
    final stores = FakeStoreRepository(store: naverStore());
    final c = await _open(stores: stores);
    _vm(c).setRegionSido('부산광역시');

    expect(await _vm(c).save(), isTrue);

    expect(stores.edits.single.regionSido, '부산광역시');
    expect(c.read(myStoreViewModelProvider).value?.naverFilledFields, [
      'name',
      'category',
      'industry',
      'address',
    ]);
  });
}
