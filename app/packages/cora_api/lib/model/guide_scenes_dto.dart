//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class GuideScenesDto {
  /// Returns a new [GuideScenesDto] instance.
  GuideScenesDto({
    this.scenes = const [],
  });

  /// 장면 이름 1~5개. 이름은 앞뒤 공백을 뗀 뒤 1~20자.
  List<String> scenes;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is GuideScenesDto && _deepEquality.equals(other.scenes, scenes);

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (scenes.hashCode);

  @override
  String toString() => 'GuideScenesDto[scenes=$scenes]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'scenes'] = this.scenes;
    return json;
  }

  /// Returns a new [GuideScenesDto] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static GuideScenesDto? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'scenes'),
            'Required key "GuideScenesDto[scenes]" is missing from JSON.');
        assert(json[r'scenes'] != null,
            'Required key "GuideScenesDto[scenes]" has a null value in JSON.');
        return true;
      }());

      return GuideScenesDto(
        scenes: json[r'scenes'] is Iterable
            ? (json[r'scenes'] as Iterable)
                .cast<String>()
                .toList(growable: false)
            : const [],
      );
    }
    return null;
  }

  static List<GuideScenesDto> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <GuideScenesDto>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = GuideScenesDto.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, GuideScenesDto> mapFromJson(dynamic json) {
    final map = <String, GuideScenesDto>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = GuideScenesDto.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of GuideScenesDto-objects as value to a dart map
  static Map<String, List<GuideScenesDto>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<GuideScenesDto>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = GuideScenesDto.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'scenes',
  };
}
