//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class DraftFileManifestDto {
  /// Returns a new [DraftFileManifestDto] instance.
  DraftFileManifestDto({
    required this.contentType,
    required this.sizeBytes,
  });

  String contentType;

  /// 올릴 파일의 크기(바이트). 선언한 값이며, 제출을 마칠 때 저장소의 실제 크기와 같아야 한다.
  ///
  /// Minimum value: 1
  int sizeBytes;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is DraftFileManifestDto &&
          other.contentType == contentType &&
          other.sizeBytes == sizeBytes;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (contentType.hashCode) + (sizeBytes.hashCode);

  @override
  String toString() =>
      'DraftFileManifestDto[contentType=$contentType, sizeBytes=$sizeBytes]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'contentType'] = this.contentType;
    json[r'sizeBytes'] = this.sizeBytes;
    return json;
  }

  /// Returns a new [DraftFileManifestDto] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static DraftFileManifestDto? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'contentType'),
            'Required key "DraftFileManifestDto[contentType]" is missing from JSON.');
        assert(json[r'contentType'] != null,
            'Required key "DraftFileManifestDto[contentType]" has a null value in JSON.');
        assert(json.containsKey(r'sizeBytes'),
            'Required key "DraftFileManifestDto[sizeBytes]" is missing from JSON.');
        assert(json[r'sizeBytes'] != null,
            'Required key "DraftFileManifestDto[sizeBytes]" has a null value in JSON.');
        return true;
      }());

      return DraftFileManifestDto(
        contentType: mapValueOfType<String>(json, r'contentType')!,
        sizeBytes: mapValueOfType<int>(json, r'sizeBytes')!,
      );
    }
    return null;
  }

  static List<DraftFileManifestDto> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <DraftFileManifestDto>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = DraftFileManifestDto.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, DraftFileManifestDto> mapFromJson(dynamic json) {
    final map = <String, DraftFileManifestDto>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = DraftFileManifestDto.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of DraftFileManifestDto-objects as value to a dart map
  static Map<String, List<DraftFileManifestDto>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<DraftFileManifestDto>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = DraftFileManifestDto.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'contentType',
    'sizeBytes',
  };
}
