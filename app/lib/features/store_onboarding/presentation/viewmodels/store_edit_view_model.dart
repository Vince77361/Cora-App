import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/media/photo_picker.dart';
import '../../../../core/network/photo_uploader.dart';
import '../../../settings/presentation/viewmodels/settings_view_model.dart';
import '../../domain/my_store.dart';
import '../../domain/store_repository.dart';
import 'my_store_view_model.dart';

/// 가게 정보 고치기 화면의 상태. 화면을 떠나면 고치던 값도 버린다(저장하지 않은 채 닫으면 취소).
final storeEditViewModelProvider =
    AsyncNotifierProvider.autoDispose<StoreEditViewModel, StoreEditState>(
      StoreEditViewModel.new,
      retry: (_, _) => null,
    );

/// 글자로 고치는 항목들.
enum StoreTextField {
  name,
  category,
  neighborhood,
  regionSigungu,
  address,
  signatureMenu,
  hours,
  seats,
  bestShootingTime,
  intro,
}

/// 사진을 바꾸다 막힌 이유.
enum StorePhotoProblem { tooLarge, failed }

class StoreEditState {
  const StoreEditState({
    required this.values,
    required this.industry,
    required this.regionSido,
    required this.coverPhotoUrl,
    required this.initialValues,
    required this.initialIndustry,
    required this.initialRegionSido,
    this.reservationRequired = false,
    this.initialReservationRequired = false,
    this.coverPreview,
    this.coverPhotoPath,
    this.uploadingPhoto = false,
    this.photoProblem,
    this.saving = false,
    this.saveFailed = false,
  });

  final Map<StoreTextField, String> values;
  final IndustryCategory industry;
  final String? regionSido;

  /// 화면을 열었을 때의 값. 저장할 때 바뀐 칸만 보내려고 둔다. 서버는 요청에 담긴 칸의 "네이버" 표시를
  /// 같은 값이어도 빼므로, 건드리지 않은 칸까지 보내면 하나만 고쳐도 표시가 모두 사라진다.
  final Map<StoreTextField, String> initialValues;
  final IndustryCategory initialIndustry;
  final String? initialRegionSido;

  /// 예약이 필요한 가게인지(스위치). 열었을 때 값과 다를 때만 보낸다.
  final bool reservationRequired;
  final bool initialReservationRequired;

  /// 지금 가게의 대표 사진 주소.
  final String? coverPhotoUrl;

  /// 방금 고른 사진(저장 전). 올리기가 끝나면 주소 대신 이것을 보여 준다.
  final Uint8List? coverPreview;

  /// 방금 올린 사진의 저장 위치. 저장할 때 서버에 보낸다.
  final String? coverPhotoPath;
  final bool uploadingPhoto;
  final StorePhotoProblem? photoProblem;
  final bool saving;
  final bool saveFailed;

  String valueOf(StoreTextField field) => values[field] ?? '';

  /// 열었을 때와 다른 칸인지(앞뒤 공백만 다른 것은 같은 값으로 본다).
  bool changed(StoreTextField field) =>
      valueOf(field).trim() != (initialValues[field] ?? '').trim();

  /// 가게 이름은 필수라 비어 있으면 저장할 수 없다.
  bool get canSave =>
      valueOf(StoreTextField.name).trim().isNotEmpty &&
      !saving &&
      !uploadingPhoto;

  /// 저장에 성공한 뒤의 상태. 지금 값을 기준값으로 삼고, 이미 보낸 사진 위치는 비운다.
  StoreEditState savedAsBaseline() => StoreEditState(
    values: values,
    industry: industry,
    regionSido: regionSido,
    coverPhotoUrl: coverPhotoUrl,
    initialValues: values,
    initialIndustry: industry,
    initialRegionSido: regionSido,
    reservationRequired: reservationRequired,
    initialReservationRequired: reservationRequired,
    coverPreview: coverPreview,
    uploadingPhoto: uploadingPhoto,
    photoProblem: photoProblem,
  );

  StoreEditState copyWith({
    Map<StoreTextField, String>? values,
    IndustryCategory? industry,
    String? Function()? regionSido,
    bool? reservationRequired,
    Uint8List? coverPreview,
    String? coverPhotoPath,
    bool? uploadingPhoto,
    StorePhotoProblem? Function()? photoProblem,
    bool? saving,
    bool? saveFailed,
  }) => StoreEditState(
    values: values ?? this.values,
    industry: industry ?? this.industry,
    regionSido: regionSido == null ? this.regionSido : regionSido(),
    coverPhotoUrl: coverPhotoUrl,
    initialValues: initialValues,
    initialIndustry: initialIndustry,
    initialRegionSido: initialRegionSido,
    reservationRequired: reservationRequired ?? this.reservationRequired,
    initialReservationRequired: initialReservationRequired,
    coverPreview: coverPreview ?? this.coverPreview,
    coverPhotoPath: coverPhotoPath ?? this.coverPhotoPath,
    uploadingPhoto: uploadingPhoto ?? this.uploadingPhoto,
    photoProblem: photoProblem == null ? this.photoProblem : photoProblem(),
    saving: saving ?? this.saving,
    saveFailed: saveFailed ?? this.saveFailed,
  );
}

class StoreEditViewModel extends AsyncNotifier<StoreEditState> {
  @override
  Future<StoreEditState> build() async {
    final store = await ref.read(myStoreViewModelProvider.future);
    // 가게가 없으면 이 화면에 올 수 없다(링크 입력이 가게를 만든다).
    if (store == null) throw const StoreFailure();
    final values = {
      StoreTextField.name: store.name ?? '',
      StoreTextField.category: store.category ?? '',
      StoreTextField.neighborhood: store.neighborhood ?? '',
      StoreTextField.regionSigungu: store.regionSigungu ?? '',
      StoreTextField.address: store.address ?? '',
      StoreTextField.signatureMenu: store.signatureMenu ?? '',
      StoreTextField.hours: store.hours ?? '',
      StoreTextField.seats: store.seats ?? '',
      StoreTextField.bestShootingTime: store.bestShootingTime ?? '',
      StoreTextField.intro: store.intro ?? '',
    };
    return StoreEditState(
      values: values,
      industry: store.industry,
      regionSido: store.regionSido,
      coverPhotoUrl: store.coverPhotoUrl,
      initialValues: values,
      initialIndustry: store.industry,
      initialRegionSido: store.regionSido,
      reservationRequired: store.reservationRequired,
      initialReservationRequired: store.reservationRequired,
    );
  }

  void setText(StoreTextField field, String text) {
    final current = state.value;
    if (current == null) return;
    state = AsyncData(
      current.copyWith(
        values: {...current.values, field: text},
        saveFailed: false,
      ),
    );
  }

  void setIndustry(IndustryCategory industry) {
    final current = state.value;
    if (current == null) return;
    state = AsyncData(current.copyWith(industry: industry));
  }

  void setRegionSido(String sido) {
    final current = state.value;
    if (current == null) return;
    state = AsyncData(current.copyWith(regionSido: () => sido));
  }

  void setReservationRequired(bool required) {
    final current = state.value;
    if (current == null) return;
    state = AsyncData(
      current.copyWith(reservationRequired: required, saveFailed: false),
    );
  }

  /// 사진 보관함에서 한 장 골라 올린다. 올린 위치는 [save]가 서버에 보낸다.
  Future<void> changePhoto() async {
    final current = state.value;
    if (current == null || current.uploadingPhoto) return;
    final picked = await ref.read(photoPickerProvider).pick();
    if (picked == null || !ref.mounted) return;
    state = AsyncData(
      current.copyWith(uploadingPhoto: true, photoProblem: () => null),
    );
    try {
      final path = await ref
          .read(photoUploaderProvider)
          .upload(
            purpose: PhotoPurpose.storeCover,
            bytes: picked.bytes,
            contentType: picked.contentType,
          );
      if (!ref.mounted) return;
      state = AsyncData(
        (state.value ?? current).copyWith(
          uploadingPhoto: false,
          coverPreview: picked.bytes,
          coverPhotoPath: path,
        ),
      );
    } on PhotoTooLargeException {
      _photoFailed(StorePhotoProblem.tooLarge);
    } on PhotoUploadException {
      _photoFailed(StorePhotoProblem.failed);
    }
  }

  void _photoFailed(StorePhotoProblem problem) {
    if (!ref.mounted) return;
    state = AsyncData(
      state.value!.copyWith(uploadingPhoto: false, photoProblem: () => problem),
    );
  }

  /// 고친 값을 저장한다. 성공하면 true. 실패하면 화면에 남아 값을 그대로 두고 [StoreEditState.saveFailed]가 켜진다.
  Future<bool> save() async {
    final current = state.value;
    if (current == null || !current.canSave) return false;
    // 바뀐 칸만 보낸다. 비운 칸은 빈 글자로 보내 서버가 지우게 하고, 그대로인 칸은 null로 둬 보내지 않는다.
    String? sent(StoreTextField field) =>
        current.changed(field) ? current.valueOf(field).trim() : null;
    final edit = StoreEdit(
      name: sent(StoreTextField.name),
      category: sent(StoreTextField.category),
      industry: current.industry == current.initialIndustry
          ? null
          : current.industry,
      neighborhood: sent(StoreTextField.neighborhood),
      regionSido: current.regionSido == current.initialRegionSido
          ? null
          : current.regionSido,
      regionSigungu: sent(StoreTextField.regionSigungu),
      address: sent(StoreTextField.address),
      signatureMenu: sent(StoreTextField.signatureMenu),
      hours: sent(StoreTextField.hours),
      seats: sent(StoreTextField.seats),
      bestShootingTime: sent(StoreTextField.bestShootingTime),
      intro: sent(StoreTextField.intro),
      coverPhotoPath: current.coverPhotoPath,
      reservationRequired:
          current.reservationRequired == current.initialReservationRequired
          ? null
          : current.reservationRequired,
    );
    // 보낼 칸이 없으면 서버를 부르지 않는다. saving을 켜기 전에 돌려보내 상태가 남지 않게 한다.
    if (edit.isEmpty) return true;
    state = AsyncData(current.copyWith(saving: true, saveFailed: false));
    try {
      await ref.read(myStoreViewModelProvider.notifier).saveEdit(edit);
      // 설정의 프로필 카드(대표 사진·가게 이름)가 저장 직후 서버 값으로 바뀌게 한다. 설정이 열려 있지 않으면 아무 일도
      // 하지 않는다.
      if (ref.mounted) ref.invalidate(settingsViewModelProvider);
      // 화면이 남아 있으면 방금 저장한 값이 새 기준이다. 그래야 다시 원래 값으로 바꾼 칸도 보내진다.
      if (ref.mounted) {
        state = AsyncData((state.value ?? current).savedAsBaseline());
      }
      return true;
    } on StoreFailure {
      if (ref.mounted) {
        state = AsyncData(
          (state.value ?? current).copyWith(saving: false, saveFailed: true),
        );
      }
      return false;
    }
  }
}
