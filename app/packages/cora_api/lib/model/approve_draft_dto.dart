//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class ApproveDraftDto {
  /// Returns a new [ApproveDraftDto] instance.
  ApproveDraftDto({
    required this.version,
  });

  /// 게시를 승인하려는 판본 번호(내가 보고 있는 판본). 그 초안의 번호와 다르면 400, 최신 판본이 아니면 409 STALE_VERSION.
  ///
  /// Minimum value: 1
  int version;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ApproveDraftDto && other.version == version;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (version.hashCode);

  @override
  String toString() => 'ApproveDraftDto[version=$version]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'version'] = this.version;
    return json;
  }

  /// Returns a new [ApproveDraftDto] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static ApproveDraftDto? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'version'),
            'Required key "ApproveDraftDto[version]" is missing from JSON.');
        assert(json[r'version'] != null,
            'Required key "ApproveDraftDto[version]" has a null value in JSON.');
        return true;
      }());

      return ApproveDraftDto(
        version: mapValueOfType<int>(json, r'version')!,
      );
    }
    return null;
  }

  static List<ApproveDraftDto> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <ApproveDraftDto>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = ApproveDraftDto.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, ApproveDraftDto> mapFromJson(dynamic json) {
    final map = <String, ApproveDraftDto>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = ApproveDraftDto.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of ApproveDraftDto-objects as value to a dart map
  static Map<String, List<ApproveDraftDto>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<ApproveDraftDto>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = ApproveDraftDto.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'version',
  };
}
