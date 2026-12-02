//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class PatchCreatorProfileDto {
  /// Returns a new [PatchCreatorProfileDto] instance.
  PatchCreatorProfileDto({
    this.availableFrom,
    this.bio,
    this.customTags = const [],
    this.displayName,
    this.feeBand,
    this.photoPath,
  });

  /// 작업을 다시 받을 수 있는 날(YYYY-MM-DD, 한국 시간 오늘 포함 이후). null이면 지워요.
  DateTime? availableFrom;

  /// 빈 값이나 null이면 소개를 지워요.
  String? bio;

  /// 자유 꼬리표. 앞의 #은 떼고, 한글·영문·숫자·_ 12자까지 3개까지 저장해요. 보낸 목록으로 바꿔요.
  List<String> customTags;

  ///
  /// Please note: This property should have been non-nullable! Since the specification file
  /// does not include a default value (using the "default:" property), however, the generated
  /// source code must fall back to having a nullable type.
  /// Consider adding a "default:" property in the specification file to hide this note.
  ///
  String? displayName;

  ///
  /// Please note: This property should have been non-nullable! Since the specification file
  /// does not include a default value (using the "default:" property), however, the generated
  /// source code must fall back to having a nullable type.
  /// Consider adding a "default:" property in the specification file to hide this note.
  ///
  FeeBand? feeBand;

  ///
  /// Please note: This property should have been non-nullable! Since the specification file
  /// does not include a default value (using the "default:" property), however, the generated
  /// source code must fall back to having a nullable type.
  /// Consider adding a "default:" property in the specification file to hide this note.
  ///
  String? photoPath;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is PatchCreatorProfileDto &&
          other.availableFrom == availableFrom &&
          other.bio == bio &&
          _deepEquality.equals(other.customTags, customTags) &&
          other.displayName == displayName &&
          other.feeBand == feeBand &&
          other.photoPath == photoPath;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (availableFrom == null ? 0 : availableFrom!.hashCode) +
      (bio == null ? 0 : bio!.hashCode) +
      (customTags.hashCode) +
      (displayName == null ? 0 : displayName!.hashCode) +
      (feeBand == null ? 0 : feeBand!.hashCode) +
      (photoPath == null ? 0 : photoPath!.hashCode);

  @override
  String toString() =>
      'PatchCreatorProfileDto[availableFrom=$availableFrom, bio=$bio, customTags=$customTags, displayName=$displayName, feeBand=$feeBand, photoPath=$photoPath]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    if (this.availableFrom != null) {
      json[r'availableFrom'] = _dateFormatter.format(this.availableFrom!);
    } else {
      json[r'availableFrom'] = null;
    }
    if (this.bio != null) {
      json[r'bio'] = this.bio;
    } else {
      json[r'bio'] = null;
    }
    json[r'customTags'] = this.customTags;
    if (this.displayName != null) {
      json[r'displayName'] = this.displayName;
    } else {
      json[r'displayName'] = null;
    }
    if (this.feeBand != null) {
      json[r'feeBand'] = this.feeBand;
    } else {
      json[r'feeBand'] = null;
    }
    if (this.photoPath != null) {
      json[r'photoPath'] = this.photoPath;
    } else {
      json[r'photoPath'] = null;
    }
    return json;
  }

  /// Returns a new [PatchCreatorProfileDto] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static PatchCreatorProfileDto? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        return true;
      }());

      return PatchCreatorProfileDto(
        availableFrom: mapDateTime(json, r'availableFrom', r''),
        bio: mapValueOfType<String>(json, r'bio'),
        customTags: json[r'customTags'] is Iterable
            ? (json[r'customTags'] as Iterable)
                .cast<String>()
                .toList(growable: false)
            : const [],
        displayName: mapValueOfType<String>(json, r'displayName'),
        feeBand: FeeBand.fromJson(json[r'feeBand']),
        photoPath: mapValueOfType<String>(json, r'photoPath'),
      );
    }
    return null;
  }

  static List<PatchCreatorProfileDto> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <PatchCreatorProfileDto>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = PatchCreatorProfileDto.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, PatchCreatorProfileDto> mapFromJson(dynamic json) {
    final map = <String, PatchCreatorProfileDto>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = PatchCreatorProfileDto.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of PatchCreatorProfileDto-objects as value to a dart map
  static Map<String, List<PatchCreatorProfileDto>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<PatchCreatorProfileDto>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = PatchCreatorProfileDto.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{};
}
