//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class UpsertCreatorProfileDto {
  /// Returns a new [UpsertCreatorProfileDto] instance.
  UpsertCreatorProfileDto({
    this.bio,
    this.cardHeadline,
    this.cardPhotoPath,
    this.contentFocus,
    required this.displayName,
    this.instagramHandle,
    this.nationwide = false,
    this.naverBlogId,
    this.photoPath,
    this.regionSido,
    this.regionSigungu,
  });

  ///
  /// Please note: This property should have been non-nullable! Since the specification file
  /// does not include a default value (using the "default:" property), however, the generated
  /// source code must fall back to having a nullable type.
  /// Consider adding a "default:" property in the specification file to hide this note.
  ///
  String? bio;

  /// 더는 읽지 않아요. 카드 첫 장은 대표 게시물(PUT /creators/me/featured-posts)의 1번이에요.
  ///
  /// Please note: This property should have been non-nullable! Since the specification file
  /// does not include a default value (using the "default:" property), however, the generated
  /// source code must fall back to having a nullable type.
  /// Consider adding a "default:" property in the specification file to hide this note.
  ///
  String? cardHeadline;

  /// 더는 읽지 않아요. 카드 첫 장은 대표 게시물(PUT /creators/me/featured-posts)의 1번이에요.
  ///
  /// Please note: This property should have been non-nullable! Since the specification file
  /// does not include a default value (using the "default:" property), however, the generated
  /// source code must fall back to having a nullable type.
  /// Consider adding a "default:" property in the specification file to hide this note.
  ///
  String? cardPhotoPath;

  ///
  /// Please note: This property should have been non-nullable! Since the specification file
  /// does not include a default value (using the "default:" property), however, the generated
  /// source code must fall back to having a nullable type.
  /// Consider adding a "default:" property in the specification file to hide this note.
  ///
  String? contentFocus;

  String displayName;

  /// 영문, 숫자, 점, 밑줄. 앞의 @ 하나는 떼고 저장한다.
  ///
  /// Please note: This property should have been non-nullable! Since the specification file
  /// does not include a default value (using the "default:" property), however, the generated
  /// source code must fall back to having a nullable type.
  /// Consider adding a "default:" property in the specification file to hide this note.
  ///
  String? instagramHandle;

  /// 지역 상관없음. true면 regionSido·regionSigungu를 함께 보낼 수 없어요.
  bool nationwide;

  /// 네이버 블로그 아이디(영소문자·숫자·-·_ 4~20자).
  ///
  /// Please note: This property should have been non-nullable! Since the specification file
  /// does not include a default value (using the "default:" property), however, the generated
  /// source code must fall back to having a nullable type.
  /// Consider adding a "default:" property in the specification file to hide this note.
  ///
  String? naverBlogId;

  ///
  /// Please note: This property should have been non-nullable! Since the specification file
  /// does not include a default value (using the "default:" property), however, the generated
  /// source code must fall back to having a nullable type.
  /// Consider adding a "default:" property in the specification file to hide this note.
  ///
  String? photoPath;

  /// 시·도 고정 목록(SIDO_LIST) 중 하나. 전국(nationwide)이 아니면 필수예요.
  ///
  /// Please note: This property should have been non-nullable! Since the specification file
  /// does not include a default value (using the "default:" property), however, the generated
  /// source code must fall back to having a nullable type.
  /// Consider adding a "default:" property in the specification file to hide this note.
  ///
  String? regionSido;

  ///
  /// Please note: This property should have been non-nullable! Since the specification file
  /// does not include a default value (using the "default:" property), however, the generated
  /// source code must fall back to having a nullable type.
  /// Consider adding a "default:" property in the specification file to hide this note.
  ///
  String? regionSigungu;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is UpsertCreatorProfileDto &&
          other.bio == bio &&
          other.cardHeadline == cardHeadline &&
          other.cardPhotoPath == cardPhotoPath &&
          other.contentFocus == contentFocus &&
          other.displayName == displayName &&
          other.instagramHandle == instagramHandle &&
          other.nationwide == nationwide &&
          other.naverBlogId == naverBlogId &&
          other.photoPath == photoPath &&
          other.regionSido == regionSido &&
          other.regionSigungu == regionSigungu;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (bio == null ? 0 : bio!.hashCode) +
      (cardHeadline == null ? 0 : cardHeadline!.hashCode) +
      (cardPhotoPath == null ? 0 : cardPhotoPath!.hashCode) +
      (contentFocus == null ? 0 : contentFocus!.hashCode) +
      (displayName.hashCode) +
      (instagramHandle == null ? 0 : instagramHandle!.hashCode) +
      (nationwide.hashCode) +
      (naverBlogId == null ? 0 : naverBlogId!.hashCode) +
      (photoPath == null ? 0 : photoPath!.hashCode) +
      (regionSido == null ? 0 : regionSido!.hashCode) +
      (regionSigungu == null ? 0 : regionSigungu!.hashCode);

  @override
  String toString() =>
      'UpsertCreatorProfileDto[bio=$bio, cardHeadline=$cardHeadline, cardPhotoPath=$cardPhotoPath, contentFocus=$contentFocus, displayName=$displayName, instagramHandle=$instagramHandle, nationwide=$nationwide, naverBlogId=$naverBlogId, photoPath=$photoPath, regionSido=$regionSido, regionSigungu=$regionSigungu]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    if (this.bio != null) {
      json[r'bio'] = this.bio;
    } else {
      json[r'bio'] = null;
    }
    if (this.cardHeadline != null) {
      json[r'cardHeadline'] = this.cardHeadline;
    } else {
      json[r'cardHeadline'] = null;
    }
    if (this.cardPhotoPath != null) {
      json[r'cardPhotoPath'] = this.cardPhotoPath;
    } else {
      json[r'cardPhotoPath'] = null;
    }
    if (this.contentFocus != null) {
      json[r'contentFocus'] = this.contentFocus;
    } else {
      json[r'contentFocus'] = null;
    }
    json[r'displayName'] = this.displayName;
    if (this.instagramHandle != null) {
      json[r'instagramHandle'] = this.instagramHandle;
    } else {
      json[r'instagramHandle'] = null;
    }
    json[r'nationwide'] = this.nationwide;
    if (this.naverBlogId != null) {
      json[r'naverBlogId'] = this.naverBlogId;
    } else {
      json[r'naverBlogId'] = null;
    }
    if (this.photoPath != null) {
      json[r'photoPath'] = this.photoPath;
    } else {
      json[r'photoPath'] = null;
    }
    if (this.regionSido != null) {
      json[r'regionSido'] = this.regionSido;
    } else {
      json[r'regionSido'] = null;
    }
    if (this.regionSigungu != null) {
      json[r'regionSigungu'] = this.regionSigungu;
    } else {
      json[r'regionSigungu'] = null;
    }
    return json;
  }

  /// Returns a new [UpsertCreatorProfileDto] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static UpsertCreatorProfileDto? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'displayName'),
            'Required key "UpsertCreatorProfileDto[displayName]" is missing from JSON.');
        assert(json[r'displayName'] != null,
            'Required key "UpsertCreatorProfileDto[displayName]" has a null value in JSON.');
        return true;
      }());

      return UpsertCreatorProfileDto(
        bio: mapValueOfType<String>(json, r'bio'),
        cardHeadline: mapValueOfType<String>(json, r'cardHeadline'),
        cardPhotoPath: mapValueOfType<String>(json, r'cardPhotoPath'),
        contentFocus: mapValueOfType<String>(json, r'contentFocus'),
        displayName: mapValueOfType<String>(json, r'displayName')!,
        instagramHandle: mapValueOfType<String>(json, r'instagramHandle'),
        nationwide: mapValueOfType<bool>(json, r'nationwide') ?? false,
        naverBlogId: mapValueOfType<String>(json, r'naverBlogId'),
        photoPath: mapValueOfType<String>(json, r'photoPath'),
        regionSido: mapValueOfType<String>(json, r'regionSido'),
        regionSigungu: mapValueOfType<String>(json, r'regionSigungu'),
      );
    }
    return null;
  }

  static List<UpsertCreatorProfileDto> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <UpsertCreatorProfileDto>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = UpsertCreatorProfileDto.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, UpsertCreatorProfileDto> mapFromJson(dynamic json) {
    final map = <String, UpsertCreatorProfileDto>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = UpsertCreatorProfileDto.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of UpsertCreatorProfileDto-objects as value to a dart map
  static Map<String, List<UpsertCreatorProfileDto>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<UpsertCreatorProfileDto>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = UpsertCreatorProfileDto.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'displayName',
  };
}
