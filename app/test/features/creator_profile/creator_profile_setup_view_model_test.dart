import 'dart:async';
import 'dart:typed_data';

import 'package:cora/core/media/photo_picker.dart';
import 'package:cora/core/network/photo_uploader.dart';
import 'package:cora/features/creator_profile/domain/creator_profile.dart';
import 'package:cora/features/creator_profile/domain/creator_profile_repository.dart';
import 'package:cora/features/creator_profile/presentation/viewmodels/creator_profile_setup_view_model.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_photos.dart';
import 'fake_creator_profile_repository.dart';

ProviderContainer _container({
  FakeCreatorProfileRepository? repo,
  FakePhotoUploader? uploader,
  FakePhotoPicker? picker,
}) {
  final container = ProviderContainer(
    overrides: [
      creatorProfileRepositoryProvider.overrideWithValue(
        repo ?? FakeCreatorProfileRepository(),
      ),
      photoUploaderProvider.overrideWithValue(uploader ?? FakePhotoUploader()),
      photoPickerProvider.overrideWithValue(picker ?? FakePhotoPicker()),
    ],
  );
  addTearDown(container.dispose);
  return container;
}

CreatorProfileSetupViewModel _vm(ProviderContainer c) =>
    c.read(creatorProfileSetupViewModelProvider.notifier);

CreatorProfileSetupState _state(ProviderContainer c) =>
    c.read(creatorProfileSetupViewModelProvider).requireValue;

Future<ProviderContainer> _ready(ProviderContainer c) async {
  c.listen(creatorProfileSetupViewModelProvider, (_, _) {});
  await c.read(creatorProfileSetupViewModelProvider.future);
  return c;
}

void main() {
  test('cannot submit until a name and a province are both given', () async {
    final c = await _ready(_container());
    expect(_state(c).canSubmit, isFalse);

    _vm(c).setDisplayName('  ');
    expect(_state(c).canSubmit, isFalse);

    _vm(c).setDisplayName('서윤');
    expect(_state(c).canSubmit, isFalse);

    _vm(c).setRegionSido('서울특별시');
    expect(_state(c).canSubmit, isTrue);
  });

  test('saves the trimmed values and leaves blank optional ones out', () async {
    final repo = FakeCreatorProfileRepository();
    final c = await _ready(_container(repo: repo));
    _vm(c)
      ..setDisplayName('  서윤  ')
      ..setRegionSido('경기도')
      ..setRegionSigungu('  ')
      ..setContentFocus(' 맛집 릴스 ')
      ..setInstagramHandle('');

    final ok = await _vm(c).submit();

    expect(ok, isTrue);
    expect(repo.savedDisplayName, '서윤');
    expect(repo.savedRegionSido, '경기도');
    expect(repo.savedRegionSigungu, isNull);
    expect(repo.savedContentFocus, '맛집 릴스');
    expect(repo.savedInstagramHandle, isNull);
    expect(repo.savedPhotoPath, isNull);
  });

  test('uploads the picked photo first and saves its path', () async {
    final repo = FakeCreatorProfileRepository();
    final uploader = FakePhotoUploader()..path = 'creators/u/p.png';
    final picker = FakePhotoPicker(
      next: PickedPhoto(bytes: Uint8List(10), contentType: 'image/png'),
    );
    final c = await _ready(
      _container(repo: repo, uploader: uploader, picker: picker),
    );
    _vm(c)
      ..setDisplayName('서윤')
      ..setRegionSido('서울특별시');

    await _vm(c).pickPhoto();
    expect(_state(c).photo, isNotNull);
    final ok = await _vm(c).submit();

    expect(ok, isTrue);
    expect(uploader.lastPurpose, PhotoPurpose.creatorPhoto);
    expect(uploader.lastContentType, 'image/png');
    expect(repo.savedPhotoPath, 'creators/u/p.png');
  });

  test(
    'keeps the current photo when the picker is closed without a choice',
    () async {
      final picker = FakePhotoPicker(
        next: PickedPhoto(bytes: Uint8List(10), contentType: 'image/jpeg'),
      );
      final c = await _ready(_container(picker: picker));
      await _vm(c).pickPhoto();
      picker.next = null;
      await _vm(c).pickPhoto();
      expect(_state(c).photo, isNotNull);
    },
  );

  test(
    'refuses a photo over 5MB when it is picked and does not keep it',
    () async {
      final picker = FakePhotoPicker(
        next: PickedPhoto(
          bytes: Uint8List(maxPhotoBytes + 1),
          contentType: 'image/jpeg',
        ),
      );
      final c = await _ready(_container(picker: picker));

      await _vm(c).pickPhoto();

      expect(_state(c).photo, isNull);
      expect(_state(c).error, CreatorProfileSetupError.photoTooLarge);
    },
  );

  test('a failed save keeps every input and reports the error', () async {
    final repo = FakeCreatorProfileRepository()..failSave = true;
    final c = await _ready(_container(repo: repo));
    _vm(c)
      ..setDisplayName('서윤')
      ..setRegionSido('서울특별시')
      ..setContentFocus('맛집 릴스');

    final ok = await _vm(c).submit();

    expect(ok, isFalse);
    final s = _state(c);
    expect(s.error, CreatorProfileSetupError.saveFailed);
    expect(s.saving, isFalse);
    expect(s.displayName, '서윤');
    expect(s.regionSido, '서울특별시');
    expect(s.contentFocus, '맛집 릴스');
  });

  test('a failed photo upload does not save the profile', () async {
    final repo = FakeCreatorProfileRepository();
    final uploader = FakePhotoUploader()..fail = true;
    final picker = FakePhotoPicker(
      next: PickedPhoto(bytes: Uint8List(10), contentType: 'image/jpeg'),
    );
    final c = await _ready(
      _container(repo: repo, uploader: uploader, picker: picker),
    );
    _vm(c)
      ..setDisplayName('서윤')
      ..setRegionSido('서울특별시');
    await _vm(c).pickPhoto();

    final ok = await _vm(c).submit();

    expect(ok, isFalse);
    expect(repo.saveCalls, 0);
    expect(_state(c).error, CreatorProfileSetupError.saveFailed);
  });

  test('editing an input clears a previous error', () async {
    final repo = FakeCreatorProfileRepository()..failSave = true;
    final c = await _ready(_container(repo: repo));
    _vm(c)
      ..setDisplayName('서윤')
      ..setRegionSido('서울특별시');
    await _vm(c).submit();

    _vm(c).setDisplayName('서윤이');

    expect(_state(c).error, isNull);
  });

  test('ignores a second submit while saving', () async {
    final repo = FakeCreatorProfileRepository();
    final c = await _ready(_container(repo: repo));
    _vm(c)
      ..setDisplayName('서윤')
      ..setRegionSido('서울특별시');
    final hold = repo.holdSave = Completer<void>();

    final first = _vm(c).submit();
    await Future<void>.delayed(Duration.zero);
    expect(_state(c).saving, isTrue);
    final second = await _vm(c).submit();
    hold.complete();
    await first;

    expect(second, isFalse);
    expect(repo.saveCalls, 1);
  });

  test('enables start with a name and nationwide', () async {
    final c = await _ready(_container());
    _vm(c).setDisplayName('서윤');
    expect(_state(c).canSubmit, isFalse);

    _vm(c).setNationwide();

    expect(_state(c).nationwide, isTrue);
    expect(_state(c).canSubmit, isTrue);
  });

  test('clears the sigungu when nationwide is picked', () async {
    final c = await _ready(_container());
    _vm(c)
      ..setRegionSido('서울특별시')
      ..setRegionSigungu('성동구');

    _vm(c).setNationwide();

    expect(_state(c).regionSido, isNull);
    expect(_state(c).regionSigungu, '');
    // 시·도를 다시 고르면 전국이 풀린다.
    _vm(c).setRegionSido('경기도');
    expect(_state(c).nationwide, isFalse);
    expect(_state(c).regionSido, '경기도');
  });

  test('sends nationwide without sido', () async {
    final repo = FakeCreatorProfileRepository();
    final c = await _ready(_container(repo: repo));
    _vm(c)
      ..setDisplayName('서윤')
      ..setRegionSido('서울특별시')
      ..setRegionSigungu('성동구')
      ..setNationwide();

    final ok = await _vm(c).submit();

    expect(ok, isTrue);
    expect(repo.savedNationwide, isTrue);
    expect(repo.savedRegionSido, isNull);
    expect(repo.savedRegionSigungu, isNull);
  });

  test('prefills the form when a profile exists', () async {
    final repo = FakeCreatorProfileRepository(
      profile: const CreatorProfile(
        displayName: '서윤',
        regionSido: '서울특별시',
        regionSigungu: '성동구',
        contentFocus: '맛집 릴스',
        instagramHandle: 'seoyun.reels',
        bio: '성수동 맛집을 찍어요',
        naverBlogId: 'seoyun',
        photoUrl:
            'https://x.supabase.co/storage/v1/object/public/photos/creators/u1/a.png',
      ),
    );
    final c = await _ready(_container(repo: repo));

    final s = _state(c);
    expect(s.displayName, '서윤');
    expect(s.nationwide, isFalse);
    expect(s.regionSido, '서울특별시');
    expect(s.regionSigungu, '성동구');
    expect(s.contentFocus, '맛집 릴스');
    expect(s.instagramHandle, 'seoyun.reels');
    expect(s.bio, '성수동 맛집을 찍어요');
    expect(s.naverBlog, 'seoyun');
    expect(s.photoUrl, contains('creators/u1/a.png'));
    expect(s.canSubmit, isTrue);
  });

  test('prefills nationwide from a nationwide profile', () async {
    final repo = FakeCreatorProfileRepository(
      profile: const CreatorProfile(displayName: '서윤', nationwide: true),
    );
    final c = await _ready(_container(repo: repo));

    expect(_state(c).nationwide, isTrue);
    expect(_state(c).regionSido, isNull);
    expect(_state(c).canSubmit, isTrue);
  });

  test('starts empty when the profile cannot be read', () async {
    final repo = FakeCreatorProfileRepository()..failFetch = true;
    final c = await _ready(_container(repo: repo));

    expect(_state(c).displayName, '');
    expect(_state(c).canSubmit, isFalse);
    // 만들기는 빈 칸으로 열리지만, 화면이 고치기에서 오류를 보이도록 읽기 실패를 표시해 둔다.
    expect(_state(c).loadFailed, isTrue);
  });

  test(
    'shows an error instead of an empty form when loading the profile for editing fails',
    () async {
      final repo = FakeCreatorProfileRepository(
        profile: const CreatorProfile(displayName: '서윤', regionSido: '서울특별시'),
      )..failFetch = true;
      final c = await _ready(_container(repo: repo));

      expect(_state(c).loadFailed, isTrue);
      expect(_state(c).displayName, '');

      // 다시 읽으면 값으로 채워지고 읽기 실패 표시가 사라진다.
      repo.failFetch = false;
      c.invalidate(creatorProfileSetupViewModelProvider);
      await c.read(creatorProfileSetupViewModelProvider.future);
      expect(_state(c).loadFailed, isFalse);
      expect(_state(c).displayName, '서윤');
    },
  );

  test('does not save when the photo path cannot be recovered', () async {
    final repo = FakeCreatorProfileRepository(
      profile: const CreatorProfile(
        displayName: '서윤',
        regionSido: '서울특별시',
        photoUrl: 'https://cdn.example.com/avatars/a.png',
      ),
    );
    final c = await _ready(_container(repo: repo));

    final ok = await _vm(c).submit();

    // 그대로 저장하면 서버가 사진을 지운다.
    expect(ok, isFalse);
    expect(repo.saveCalls, 0);
    expect(_state(c).error, CreatorProfileSetupError.saveFailed);
  });

  test(
    'saves a profile without a photo even when no path can be found',
    () async {
      final repo = FakeCreatorProfileRepository(
        profile: const CreatorProfile(displayName: '서윤', regionSido: '서울특별시'),
      );
      final c = await _ready(_container(repo: repo));

      expect(await _vm(c).submit(), isTrue);
      expect(repo.savedPhotoPath, isNull);
    },
  );

  test('always sends the current bio and blog id, null when empty', () async {
    final repo = FakeCreatorProfileRepository(
      profile: const CreatorProfile(
        displayName: '서윤',
        regionSido: '서울특별시',
        bio: '성수동 맛집을 찍어요',
        naverBlogId: 'seoyun',
      ),
    );
    final c = await _ready(_container(repo: repo));

    // 이름만 고쳐도 서버는 보내지 않은 소개·블로그를 지우므로 지금 값을 그대로 보낸다.
    _vm(c).setDisplayName('서윤이');
    await _vm(c).submit();
    expect(repo.savedBio, '성수동 맛집을 찍어요');
    expect(repo.savedNaverBlogId, 'seoyun');

    // 지운 칸은 빈 글자가 아니라 null로 보낸다.
    _vm(c)
      ..setBio('   ')
      ..setNaverBlog('');
    await _vm(c).submit();
    expect(repo.savedBio, isNull);
    expect(repo.savedNaverBlogId, isNull);
  });

  test('sends the blog id taken from a pasted address', () async {
    final repo = FakeCreatorProfileRepository();
    final c = await _ready(_container(repo: repo));
    _vm(c)
      ..setDisplayName('서윤')
      ..setNationwide()
      ..setNaverBlog('https://m.blog.naver.com/seoyun/223456789');

    await _vm(c).submit();

    expect(repo.savedNaverBlogId, 'seoyun');
  });

  test('keeps the current photo when saving without a new one', () async {
    final repo = FakeCreatorProfileRepository(
      profile: const CreatorProfile(
        displayName: '서윤',
        regionSido: '서울특별시',
        photoUrl:
            'https://x.supabase.co/storage/v1/object/public/photos/creators/u1/a.png',
      ),
    );
    final c = await _ready(_container(repo: repo));

    await _vm(c).submit();

    // 서버는 photoPath를 보내지 않으면 사진을 지운다. 주소에서 저장 경로를 되찾아 보낸다.
    expect(repo.savedPhotoPath, 'creators/u1/a.png');
  });

  test('shows the server message under the bio field', () async {
    final repo = FakeCreatorProfileRepository()
      ..failSaveMessage = '소개에는 연락처나 주소를 넣을 수 없어요.';
    final c = await _ready(_container(repo: repo));
    _vm(c)
      ..setDisplayName('서윤')
      ..setNationwide()
      ..setBio('010-0000-0003');

    final ok = await _vm(c).submit();

    expect(ok, isFalse);
    expect(_state(c).bioError, '소개에는 연락처나 주소를 넣을 수 없어요.');
    expect(_state(c).blogError, isNull);
    expect(_state(c).error, isNull);
    expect(_state(c).bio, '010-0000-0003');

    // 소개를 고치면 그 칸의 안내가 사라진다.
    _vm(c).setBio('성수동 맛집을 찍어요');
    expect(_state(c).bioError, isNull);
  });

  test('shows the server message under the blog field', () async {
    final repo = FakeCreatorProfileRepository()
      ..failSaveMessage = '블로그 아이디를 확인해 주세요.';
    final c = await _ready(_container(repo: repo));
    _vm(c)
      ..setDisplayName('서윤')
      ..setNationwide()
      ..setNaverBlog('x');

    await _vm(c).submit();

    expect(_state(c).blogError, '블로그 아이디를 확인해 주세요.');
    expect(_state(c).bioError, isNull);
  });

  test(
    'a server message for no particular field is the generic error',
    () async {
      final repo = FakeCreatorProfileRepository()
        ..failSaveMessage = '시·도를 골라 주세요.';
      final c = await _ready(_container(repo: repo));
      _vm(c)
        ..setDisplayName('서윤')
        ..setNationwide();

      await _vm(c).submit();

      expect(_state(c).error, CreatorProfileSetupError.saveFailed);
      expect(_state(c).bioError, isNull);
    },
  );
}
