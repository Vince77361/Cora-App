import 'dart:typed_data';

import 'package:cora/core/media/photo_picker.dart';
import 'package:cora/core/network/photo_uploader.dart';
import 'package:cora/features/auth/domain/current_user_provider.dart';
import 'package:cora/features/creator_profile/domain/creator_profile.dart';
import 'package:cora/features/creator_profile/domain/creator_profile_repository.dart';
import 'package:cora/features/creator_profile/presentation/viewmodels/edit_profile_view_model.dart';
import 'package:cora/features/settings/domain/settings_repository.dart';
import 'package:cora/features/settings/domain/settings_summary.dart';
import 'package:cora/features/settings/presentation/viewmodels/settings_view_model.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_photos.dart';
import '../settings/fake_settings_repository.dart';
import 'fake_creator_profile_repository.dart';

const _oldCard = SettingsCard(
  name: '서윤',
  subtitle: '크리에이터',
  photoUrl: 'https://x/old.jpg',
);
const _newCard = SettingsCard(
  name: '서윤',
  subtitle: '크리에이터',
  photoUrl: 'https://x/new.jpg',
);

SettingsSummary _summary(SettingsCard card) => SettingsSummary(
  role: creatorSummary.role,
  roleLabel: creatorSummary.roleLabel,
  card: card,
  notificationsOn: creatorSummary.notificationsOn,
  keepCount: creatorSummary.keepCount,
  keepLabel: creatorSummary.keepLabel,
);

/// 설정이 열려 있는 채로(listen) 프로필 수정을 연 컨테이너.
Future<
  ({
    ProviderContainer container,
    FakeSettingsRepository settings,
    FakeCreatorProfileRepository profiles,
  })
>
_open({FakePhotoPicker? picker}) async {
  final settings = FakeSettingsRepository(summary: _summary(_oldCard));
  final profiles = FakeCreatorProfileRepository(
    profile: const CreatorProfile(
      displayName: '서윤',
      regionSido: '서울특별시',
      customTags: [],
      principleTags: [],
    ),
  );
  final container = ProviderContainer(
    overrides: [
      currentUserIdProvider.overrideWithValue('user-1'),
      settingsRepositoryProvider.overrideWithValue(settings),
      creatorProfileRepositoryProvider.overrideWithValue(profiles),
      photoPickerProvider.overrideWithValue(picker ?? FakePhotoPicker()),
      photoUploaderProvider.overrideWithValue(FakePhotoUploader()),
    ],
  );
  addTearDown(container.dispose);
  container.listen(settingsViewModelProvider, (_, _) {});
  await container.read(settingsViewModelProvider.future);
  container.listen(editProfileViewModelProvider, (_, _) {});
  await container.read(editProfileViewModelProvider.future);
  return (container: container, settings: settings, profiles: profiles);
}

void main() {
  test('saving a new photo reloads the settings card right away', () async {
    final o = await _open(
      picker: FakePhotoPicker(
        next: PickedPhoto(bytes: Uint8List(4), contentType: 'image/jpeg'),
      ),
    );
    final vm = o.container.read(editProfileViewModelProvider.notifier);
    expect(o.settings.fetchCalls, 1);
    await vm.pickPhoto();
    // 서버는 저장하면 새 사진 주소를 준다.
    o.settings.summary = _summary(_newCard);

    final outcome = await vm.save();

    expect(outcome.result, EditProfileResult.saved);
    final card = await o.container.read(settingsViewModelProvider.future);
    expect(o.settings.fetchCalls, 2);
    expect(card.card.photoUrl, 'https://x/new.jpg');
  });

  test('a save that sends nothing does not reload the settings card', () async {
    final o = await _open();
    final vm = o.container.read(editProfileViewModelProvider.notifier);

    final outcome = await vm.save();

    expect(outcome.result, EditProfileResult.unchanged);
    expect(o.settings.fetchCalls, 1);
  });

  test('a failed save keeps the settings card as it was', () async {
    final o = await _open(
      picker: FakePhotoPicker(
        next: PickedPhoto(bytes: Uint8List(4), contentType: 'image/jpeg'),
      ),
    );
    final vm = o.container.read(editProfileViewModelProvider.notifier);
    await vm.pickPhoto();
    o.profiles.failPatch = true;

    final outcome = await vm.save();

    expect(outcome.result, EditProfileResult.failed);
    expect(o.settings.fetchCalls, 1);
  });
}
