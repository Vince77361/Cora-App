import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/media/photo_picker.dart';
import '../../../../core/network/photo_uploader.dart';
import '../../../principles/domain/principles.dart' show FeeBand;
import '../../../settings/presentation/viewmodels/settings_view_model.dart';
import '../../domain/creator_profile.dart';
import '../../domain/creator_profile_repository.dart';
import '../edit_profile_text.dart';

/// 화면을 떠나면 입력도 버린다.
final editProfileViewModelProvider =
    AsyncNotifierProvider.autoDispose<EditProfileViewModel, EditProfileState>(
      EditProfileViewModel.new,
    );

/// 저장 단추를 누른 결과.
enum EditProfileResult {
  /// 서버에 저장했다.
  saved,

  /// 바뀐 칸이 없어 서버에 보내지 않았다.
  unchanged,

  /// 저장하지 못했다. 입력은 그대로 남아 있다.
  failed,
}

/// 프로필 수정(E6)의 상태. 서버에서 읽은 [original]과 사람이 고친 값들을 함께 가지고, 저장할 때 둘을 비교해 바뀐 칸만
/// 보낸다.
class EditProfileState {
  const EditProfileState({
    required this.original,
    required this.displayName,
    required this.bio,
    required this.customTags,
    required this.availableFrom,
    required this.feeBand,
    this.photo,
    this.saving = false,
  });

  factory EditProfileState.from(CreatorProfile p) => EditProfileState(
    original: p,
    displayName: p.displayName,
    bio: p.bio ?? '',
    customTags: List.unmodifiable(p.customTags),
    availableFrom: p.availableFrom,
    feeBand: p.feeBand,
  );

  /// 서버가 가진 지금 프로필. 바뀐 칸을 가리는 기준이다.
  final CreatorProfile original;
  final String displayName;
  final String bio;
  final List<String> customTags;
  final DateTime? availableFrom;
  final FeeBand? feeBand;

  /// 고른 새 사진. 저장할 때 올린다.
  final PickedPhoto? photo;
  final bool saving;

  /// 화면에 보이는 꼬리표: 자유 꼬리표가 앞, 원칙 꼬리표가 뒤. 같은 말은 자유 쪽 자리에 한 번만 둔다(서버 카드와
  /// 같은 순서).
  List<String> get visibleTags => [
    ...customTags,
    ...original.principleTags.where((t) => !customTags.contains(t)),
  ];

  bool get canAddTag => customTags.length < EditProfileText.maxCustomTags;

  /// 협업 원칙이 있어 희망 제작비 구간이 정해져 있다(서버가 원칙에서 구간을 읽는다).
  bool get hasPrinciples => original.feeBand != null;

  /// 바뀐 칸만 담은 수정 내용(사진은 올린 뒤에 더한다).
  CreatorProfilePatch get patch {
    final name = displayName.trim();
    final bioText = _blankToNull(bio);
    return CreatorProfilePatch(
      displayName: name == original.displayName ? null : name,
      bio: bioText == original.bio ? null : PatchField(bioText),
      customTags: _sameTags(customTags, original.customTags)
          ? null
          : List.of(customTags),
      availableFrom: _sameDay(availableFrom, original.availableFrom)
          ? null
          : PatchField(availableFrom),
      feeBand: feeBand == original.feeBand ? null : feeBand,
    );
  }

  bool get hasChanges => photo != null || !patch.isEmpty;

  EditProfileState copyWith({
    CreatorProfile? original,
    String? displayName,
    String? bio,
    List<String>? customTags,
    PatchField<DateTime?>? availableFrom,
    PatchField<FeeBand?>? feeBand,
    PickedPhoto? photo,
    bool? saving,
  }) => EditProfileState(
    original: original ?? this.original,
    displayName: displayName ?? this.displayName,
    bio: bio ?? this.bio,
    customTags: customTags ?? this.customTags,
    availableFrom: availableFrom == null
        ? this.availableFrom
        : availableFrom.value,
    feeBand: feeBand == null ? this.feeBand : feeBand.value,
    photo: photo ?? this.photo,
    saving: saving ?? this.saving,
  );

  static String? _blankToNull(String v) {
    final t = v.trim();
    return t.isEmpty ? null : t;
  }

  static bool _sameTags(List<String> a, List<String> b) {
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] != b[i]) return false;
    }
    return true;
  }

  // 날짜만 견준다.
  static bool _sameDay(DateTime? a, DateTime? b) {
    if (a == null || b == null) return a == b;
    return a.year == b.year && a.month == b.month && a.day == b.day;
  }
}

class EditProfileViewModel extends AsyncNotifier<EditProfileState> {
  /// 지금 프로필로 채워 연다. 프로필이 없거나 읽지 못하면 오류로 두어 화면이 `다시 시도`를 보인다(빈 폼으로 열면 저장이
  /// 서버 값을 덮어쓸 수 있다).
  @override
  Future<EditProfileState> build() async {
    final profile = await ref
        .read(creatorProfileRepositoryProvider)
        .fetchMine();
    if (profile == null) throw const CreatorProfileFailure();
    return EditProfileState.from(profile);
  }

  void _edit(EditProfileState Function(EditProfileState) f) {
    final current = state.value;
    if (current == null || current.saving) return;
    state = AsyncData(f(current));
  }

  void setDisplayName(String v) => _edit((s) => s.copyWith(displayName: v));
  void setBio(String v) => _edit((s) => s.copyWith(bio: v));

  /// 자유 꼬리표를 더한다. 이미 있거나 이미 3개면 아무것도 하지 않는다.
  void addTag(String tag) => _edit((s) {
    final clean = cleanTagInput(tag);
    if (clean.isEmpty || !s.canAddTag || s.customTags.contains(clean)) return s;
    return s.copyWith(customTags: [...s.customTags, clean]);
  });

  void removeTag(String tag) => _edit(
    (s) => s.copyWith(customTags: s.customTags.where((t) => t != tag).toList()),
  );

  void setAvailableFrom(DateTime? date) =>
      _edit((s) => s.copyWith(availableFrom: PatchField(date)));

  void setFeeBand(FeeBand band) =>
      _edit((s) => s.copyWith(feeBand: PatchField(band)));

  /// 보관함에서 사진을 고른다. 5MB를 넘으면 쓰지 않고 안내 문구를 돌려준다. 고르지 않고 닫으면 그대로 둔다.
  Future<String?> pickPhoto() async {
    final current = state.value;
    if (current == null || current.saving) return null;
    final picked = await ref.read(photoPickerProvider).pick();
    if (!ref.mounted || picked == null) return null;
    if (picked.bytes.length > maxPhotoBytes) {
      return EditProfileText.photoTooLarge;
    }
    _edit((s) => s.copyWith(photo: picked));
    return null;
  }

  /// 원칙 화면에서 돌아왔을 때 원칙이 만든 값(꼬리표, 희망 제작비)을 다시 읽는다. 사람이 고친 다른 칸은 그대로 두고,
  /// 희망 제작비는 서버의 값으로 맞춘다. 읽지 못하면 지금 화면을 그대로 둔다.
  Future<void> reloadPrinciples() async {
    try {
      final fresh = await ref
          .read(creatorProfileRepositoryProvider)
          .fetchMine();
      if (!ref.mounted || fresh == null) return;
      final current = state.value;
      if (current == null || current.saving) return;
      state = AsyncData(
        current.copyWith(original: fresh, feeBand: PatchField(fresh.feeBand)),
      );
    } catch (_) {
      // 지금 화면을 그대로 둔다.
    }
  }

  /// 바뀐 칸만 서버에 보낸다. 바뀐 것이 없으면 보내지 않는다. 실패하면 입력을 그대로 두고 안내할 문구를 함께 돌려준다.
  Future<({EditProfileResult result, String? message})> save() async {
    final current = state.value;
    if (current == null || current.saving) {
      return (result: EditProfileResult.failed, message: null);
    }
    if (!current.hasChanges) {
      return (result: EditProfileResult.unchanged, message: null);
    }
    state = AsyncData(current.copyWith(saving: true));
    try {
      var patch = current.patch;
      final photo = current.photo;
      if (photo != null) {
        final path = await ref
            .read(photoUploaderProvider)
            .upload(
              purpose: PhotoPurpose.creatorPhoto,
              bytes: photo.bytes,
              contentType: photo.contentType,
            );
        patch = CreatorProfilePatch(
          displayName: patch.displayName,
          bio: patch.bio,
          customTags: patch.customTags,
          availableFrom: patch.availableFrom,
          feeBand: patch.feeBand,
          photoPath: path,
        );
      }
      await ref.read(creatorProfileRepositoryProvider).patch(patch);
      // 설정의 프로필 카드(사진·이름)가 저장 직후 서버 값으로 바뀌게 한다. 돌아간 뒤에 다시 읽으면 그동안 옛 카드가
      // 보인다. 설정이 열려 있지 않으면 아무 일도 하지 않는다. 저장 도중 화면을 떠났으면 ref가 이미 없다.
      if (ref.mounted) {
        ref.invalidate(settingsViewModelProvider);
        state = AsyncData(current.copyWith(saving: false));
      }
      return (result: EditProfileResult.saved, message: null);
    } catch (error) {
      if (ref.mounted) state = AsyncData(current.copyWith(saving: false));
      return (result: EditProfileResult.failed, message: _messageFor(error));
    }
  }

  // 서버가 400으로 보낸 문구는 그대로 보이고, 그 밖의 실패는 공통 문구다(null이면 화면이 공통 문구를 쓴다).
  static String? _messageFor(Object error) => switch (error) {
    CreatorProfileFailure(:final message) => message,
    PhotoTooLargeException() => EditProfileText.photoTooLarge,
    PhotoUploadException(isRateLimited: true) => EditProfileText.rateLimited,
    _ => null,
  };
}
