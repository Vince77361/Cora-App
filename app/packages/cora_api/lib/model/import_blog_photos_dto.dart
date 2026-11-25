//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class ImportBlogPhotosDto {
  /// Returns a new [ImportBlogPhotosDto] instance.
  ImportBlogPhotosDto({
    this.items = const [],
    required this.rightsConfirmed,
  });

  /// 가져올 사진(한 번에 1~3장). 대표 게시물 한도(3개)는 저장할 때 검사한다.
  List<BlogPhotoPickDto> items;

  /// \"내가 찍었거나 써도 되는 사진이에요\"를 체크했는지. true여야 가져온다.
  bool rightsConfirmed;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ImportBlogPhotosDto &&
          _deepEquality.equals(other.items, items) &&
          other.rightsConfirmed == rightsConfirmed;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (items.hashCode) + (rightsConfirmed.hashCode);

  @override
  String toString() =>
      'ImportBlogPhotosDto[items=$items, rightsConfirmed=$rightsConfirmed]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'items'] = this.items;
    json[r'rightsConfirmed'] = this.rightsConfirmed;
    return json;
  }

  /// Returns a new [ImportBlogPhotosDto] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static ImportBlogPhotosDto? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'items'),
            'Required key "ImportBlogPhotosDto[items]" is missing from JSON.');
        assert(json[r'items'] != null,
            'Required key "ImportBlogPhotosDto[items]" has a null value in JSON.');
        assert(json.containsKey(r'rightsConfirmed'),
            'Required key "ImportBlogPhotosDto[rightsConfirmed]" is missing from JSON.');
        assert(json[r'rightsConfirmed'] != null,
            'Required key "ImportBlogPhotosDto[rightsConfirmed]" has a null value in JSON.');
        return true;
      }());

      return ImportBlogPhotosDto(
        items: BlogPhotoPickDto.listFromJson(json[r'items']),
        rightsConfirmed: mapValueOfType<bool>(json, r'rightsConfirmed')!,
      );
    }
    return null;
  }

  static List<ImportBlogPhotosDto> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <ImportBlogPhotosDto>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = ImportBlogPhotosDto.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, ImportBlogPhotosDto> mapFromJson(dynamic json) {
    final map = <String, ImportBlogPhotosDto>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = ImportBlogPhotosDto.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of ImportBlogPhotosDto-objects as value to a dart map
  static Map<String, List<ImportBlogPhotosDto>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<ImportBlogPhotosDto>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = ImportBlogPhotosDto.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'items',
    'rightsConfirmed',
  };
}
