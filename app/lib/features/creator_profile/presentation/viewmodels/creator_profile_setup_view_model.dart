import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/media/photo_picker.dart';
import '../../../../core/network/photo_uploader.dart';
import '../../domain/blog_id.dart';
import '../../domain/creator_profile.dart';
import '../../domain/creator_profile_repository.dart';

/// 화면을 떠나면 입력도 버린다.
final creatorProfileSetupViewModelProvider =
    AsyncNotifierProvider.autoDispose<
      CreatorProfileSetupViewModel,
      CreatorProfileSetupState
    >(CreatorProfileSetupViewModel.new);

/// 화면이 보여 줄 오류. 문구는 화면이 정한다.
enum CreatorProfileSetupError {
  /// 고른 사진이 5MB를 넘는다.
  photoTooLarge,

  /// 사진 올리기나 프로필 저장이 실패했다.
  saveFailed,

  /// 사진 올리기 주소를 한 시간에 30번 넘게 받으려 했다.
  rateLimited,
}

/// 크리에이터 최소 프로필 화면의 상태. 입력 칸의 값은 모두 여기 둔다.
class CreatorProfileSetupState {
  const CreatorProfileSetupState({
    this.displayName = '',
    this.contentFocus = '',
    this.instagramHandle = '',
    this.nationwide = false,
    this.regionSido,
    this.regionSigungu = '',
    this.bio = '',
    this.naverBlog = '',
    this.photo,
    this.photoUrl,
    this.loadFailed = false,
    this.saving = false,
    this.error,
    this.bioError,
    this.blogError,
  });

  final String displayName;
  final String contentFocus;
  final String instagramHandle;

  /// 활동 지역을 가리지 않는다(전국). 켜지면 시·도와 구·군은 비어 있다.
  final bool nationwide;

  /// 고른 시·도. 아직 안 골랐거나 전국이면 null.
  final String? regionSido;
  final String regionSigungu;

  /// 소개 글(100자까지)과 네이버 블로그 칸에 적힌 글. 블로그 칸은 주소를 붙여 넣을 수 있어 저장할 때 아이디만 뗀다.
  final String bio;
  final String naverBlog;

  /// 고른 사진. 저장할 때 올린다.
  final PickedPhoto? photo;

  /// 이미 저장돼 있는 사진의 주소(고치기). 새 사진을 고르지 않으면 이 사진을 그대로 둔다.
  final String? photoUrl;

  /// 지금 프로필을 읽지 못했다. 만들기에서는 빈 칸으로 열지만, 고치기에서는 빈 폼에 저장하면 기존 값이 지워지므로
  /// 화면이 오류와 `다시 시도`를 보인다.
  final bool loadFailed;

  final bool saving;
  final CreatorProfileSetupError? error;

  /// 서버가 400으로 돌려준 문구. 해당 칸 아래에 보인다.
  final String? bioError;
  final String? blogError;

  /// 활동 이름과 (전국 또는 시·도)가 있어야 시작할 수 있다. 저장 중에는 다시 누르지 못한다.
  bool get canSubmit =>
      displayName.trim().isNotEmpty &&
      (nationwide || regionSido != null) &&
      !saving;

  CreatorProfileSetupState copyWith({
    String? displayName,
    String? contentFocus,
    String? instagramHandle,
    bool? nationwide,
    String? regionSido,
    bool clearRegionSido = false,
    String? regionSigungu,
    String? bio,
    String? naverBlog,
    PickedPhoto? photo,
    bool clearPhoto = false,
    bool? saving,
    CreatorProfileSetupError? error,
    bool clearError = false,
    String? bioError,
    String? blogError,
    bool clearBioError = false,
    bool clearBlogError = false,
  }) => CreatorProfileSetupState(
    displayName: displayName ?? this.displayName,
    contentFocus: contentFocus ?? this.contentFocus,
    instagramHandle: instagramHandle ?? this.instagramHandle,
    nationwide: nationwide ?? this.nationwide,
    regionSido: clearRegionSido ? null : (regionSido ?? this.regionSido),
    regionSigungu: regionSigungu ?? this.regionSigungu,
    bio: bio ?? this.bio,
    naverBlog: naverBlog ?? this.naverBlog,
    photo: clearPhoto ? null : (photo ?? this.photo),
    photoUrl: photoUrl,
    loadFailed: loadFailed,
    saving: saving ?? this.saving,
    error: clearError ? null : (error ?? this.error),
    bioError: clearBioError ? null : (bioError ?? this.bioError),
    blogError: clearBlogError ? null : (blogError ?? this.blogError),
  );
}

class CreatorProfileSetupViewModel
    extends AsyncNotifier<CreatorProfileSetupState> {
  /// 이미 프로필이 있으면(고치기) 그 값으로 채워 연다. 처음 만들 때는 프로필이 없어 빈 채로 연다. 읽지
  /// 못하면 [CreatorProfileSetupState.loadFailed]로 알린다: 만들기는 그대로 빈 칸으로 열고, 고치기는
  /// 화면이 오류를 보여 빈 폼 저장으로 기존 값을 지우지 못하게 한다.
  @override
  Future<CreatorProfileSetupState> build() async {
    try {
      final profile = await ref
          .read(creatorProfileRepositoryProvider)
          .fetchMine();
      if (profile != null) return _from(profile);
    } catch (_) {
      return const CreatorProfileSetupState(loadFailed: true);
    }
    return const CreatorProfileSetupState();
  }

  static CreatorProfileSetupState _from(CreatorProfile p) =>
      CreatorProfileSetupState(
        displayName: p.displayName,
        contentFocus: p.contentFocus ?? '',
        instagramHandle: p.instagramHandle ?? '',
        nationwide: p.nationwide,
        regionSido: p.nationwide ? null : p.regionSido,
        regionSigungu: p.nationwide ? '' : (p.regionSigungu ?? ''),
        bio: p.bio ?? '',
        naverBlog: p.naverBlogId ?? '',
        photoUrl: p.photoUrl,
      );

  // 입력을 고치면 지난 오류 안내는 지운다.
  void _edit(CreatorProfileSetupState Function(CreatorProfileSetupState) f) {
    final current = state.value;
    if (current == null || current.saving) return;
    state = AsyncData(f(current).copyWith(clearError: true));
  }

  void setDisplayName(String v) => _edit((s) => s.copyWith(displayName: v));
  void setContentFocus(String v) => _edit((s) => s.copyWith(contentFocus: v));
  void setInstagramHandle(String v) =>
      _edit((s) => s.copyWith(instagramHandle: v));
  // 시·도를 고르면 전국이 풀린다.
  void setRegionSido(String v) =>
      _edit((s) => s.copyWith(regionSido: v, nationwide: false));

  // 전국이면 시·도도 구·군도 없다. 남아 있는 구·군이 저장되지 않게 여기서 비운다.
  void setNationwide() => _edit(
    (s) =>
        s.copyWith(nationwide: true, clearRegionSido: true, regionSigungu: ''),
  );
  void setRegionSigungu(String v) => _edit((s) => s.copyWith(regionSigungu: v));
  void setBio(String v) =>
      _edit((s) => s.copyWith(bio: v, clearBioError: true));
  void setNaverBlog(String v) =>
      _edit((s) => s.copyWith(naverBlog: v, clearBlogError: true));

  /// 보관함에서 사진을 고른다. 5MB를 넘으면 쓰지 않고 안내한다. 고르지 않고 닫으면 그대로 둔다.
  Future<void> pickPhoto() async {
    final current = state.value;
    if (current == null || current.saving) return;
    // 지난 오류를 먼저 비운다. 화면이 오류가 켜질 때마다 토스트를 띄우므로, 같은 오류(5MB 초과)가 연달아
    // 나도 꺼졌다 다시 켜져야 두 번째도 뜬다.
    state = AsyncData(current.copyWith(clearError: true));
    final picked = await ref.read(photoPickerProvider).pick();
    if (!ref.mounted || picked == null) return;
    final latest = state.value ?? current;
    if (picked.bytes.length > maxPhotoBytes) {
      state = AsyncData(
        latest
            .copyWith(clearPhoto: true)
            .copyWith(error: CreatorProfileSetupError.photoTooLarge),
      );
      return;
    }
    state = AsyncData(latest.copyWith(photo: picked, clearError: true));
  }

  /// 사진을 올리고 프로필을 저장한다. 저장되면 true. 실패하면 입력을 그대로 두고 false.
  Future<bool> submit() async {
    final current = state.value;
    if (current == null || !current.canSubmit) return false;
    state = AsyncData(
      current.copyWith(
        saving: true,
        clearError: true,
        clearBioError: true,
        clearBlogError: true,
      ),
    );
    try {
      // 새 사진이 없으면 지금 사진의 저장 경로를 그대로 보낸다. 서버는 통째로 바꾸므로 빼면 사진이 지워진다.
      final photoPath =
          await _upload(current.photo, PhotoPurpose.creatorPhoto) ??
          _photoPathOf(current.photoUrl);
      // 사진이 있었는데 저장 경로를 되찾지 못하면 저장하지 않는다. 그대로 보내면 서버가 사진을 지운다.
      if (photoPath == null && current.photoUrl != null) {
        throw const CreatorProfileFailure();
      }
      await ref
          .read(creatorProfileRepositoryProvider)
          .save(
            displayName: current.displayName.trim(),
            nationwide: current.nationwide,
            regionSido: current.nationwide ? null : current.regionSido,
            regionSigungu: current.nationwide
                ? null
                : _blankToNull(current.regionSigungu),
            contentFocus: _blankToNull(current.contentFocus),
            instagramHandle: _blankToNull(current.instagramHandle),
            photoPath: photoPath,
            // 서버는 통째로 바꾸므로 소개와 블로그는 지금 값을 항상 보낸다(비운 칸은 null).
            bio: _blankToNull(current.bio),
            naverBlogId: _blankToNull(blogIdFrom(current.naverBlog)),
          );
      if (!ref.mounted) return true;
      state = AsyncData(current.copyWith(saving: false, clearError: true));
      return true;
    } catch (error) {
      if (!ref.mounted) return false;
      state = AsyncData(_failed(current, error));
      return false;
    }
  }

  // 서버의 400 문구는 어느 칸이 틀렸는지 문구의 첫 낱말로 갈라 그 칸 아래에 둔다(서버 문구는 `소개…`,
  // `블로그…`로 시작한다). 어느 칸의 것도 아니면 아래 단추 위의 공통 안내로 보인다.
  static CreatorProfileSetupState _failed(
    CreatorProfileSetupState current,
    Object error,
  ) {
    final message = error is CreatorProfileFailure ? error.message : null;
    final base = current.copyWith(saving: false);
    if (message != null && message.startsWith('소개')) {
      return base.copyWith(bioError: message);
    }
    if (message != null && message.startsWith('블로그')) {
      return base.copyWith(blogError: message);
    }
    return base.copyWith(error: _errorFor(error));
  }

  // 서버가 돌려준 사진 주소(`…/object/public/photos/creators/{사용자}/{파일}`)에서 저장 경로를 되찾는다.
  // 서버는 경로가 아니라 주소만 내려 주기 때문이다. 되찾지 못하면 null(예전 사진은 지워진다).
  static String? _photoPathOf(String? url) {
    if (url == null) return null;
    return RegExp(r'/photos/(creators/[^?#]+)').firstMatch(url)?.group(1);
  }

  Future<String?> _upload(PickedPhoto? photo, PhotoPurpose purpose) async {
    if (photo == null) return null;
    return ref
        .read(photoUploaderProvider)
        .upload(
          purpose: purpose,
          bytes: photo.bytes,
          contentType: photo.contentType,
        );
  }

  static CreatorProfileSetupError _errorFor(Object error) => switch (error) {
    PhotoTooLargeException() => CreatorProfileSetupError.photoTooLarge,
    PhotoUploadException(isRateLimited: true) =>
      CreatorProfileSetupError.rateLimited,
    _ => CreatorProfileSetupError.saveFailed,
  };

  static String? _blankToNull(String v) {
    final t = v.trim();
    return t.isEmpty ? null : t;
  }
}
