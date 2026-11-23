//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class CreateFromNaverDto {
  /// Returns a new [CreateFromNaverDto] instance.
  CreateFromNaverDto({
    this.area,
    required this.name,
    required this.placeKey,
  });

  /// 찾을 때 쓴 동네.
  ///
  /// Please note: This property should have been non-nullable! Since the specification file
  /// does not include a default value (using the "default:" property), however, the generated
  /// source code must fall back to having a nullable type.
  /// Consider adding a "default:" property in the specification file to hide this note.
  ///
  String? area;

  /// 찾을 때 쓴 이름.
  String name;

  /// 고른 후보의 placeKey(검색 결과가 준 32자 16진수).
  String placeKey;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CreateFromNaverDto &&
          other.area == area &&
          other.name == name &&
          other.placeKey == placeKey;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (area == null ? 0 : area!.hashCode) +
      (name.hashCode) +
      (placeKey.hashCode);

  @override
  String toString() =>
      'CreateFromNaverDto[area=$area, name=$name, placeKey=$placeKey]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    if (this.area != null) {
      json[r'area'] = this.area;
    } else {
      json[r'area'] = null;
    }
    json[r'name'] = this.name;
    json[r'placeKey'] = this.placeKey;
    return json;
  }

  /// Returns a new [CreateFromNaverDto] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static CreateFromNaverDto? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'name'),
            'Required key "CreateFromNaverDto[name]" is missing from JSON.');
        assert(json[r'name'] != null,
            'Required key "CreateFromNaverDto[name]" has a null value in JSON.');
        assert(json.containsKey(r'placeKey'),
            'Required key "CreateFromNaverDto[placeKey]" is missing from JSON.');
        assert(json[r'placeKey'] != null,
            'Required key "CreateFromNaverDto[placeKey]" has a null value in JSON.');
        return true;
      }());

      return CreateFromNaverDto(
        area: mapValueOfType<String>(json, r'area'),
        name: mapValueOfType<String>(json, r'name')!,
        placeKey: mapValueOfType<String>(json, r'placeKey')!,
      );
    }
    return null;
  }

  static List<CreateFromNaverDto> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <CreateFromNaverDto>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = CreateFromNaverDto.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, CreateFromNaverDto> mapFromJson(dynamic json) {
    final map = <String, CreateFromNaverDto>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = CreateFromNaverDto.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of CreateFromNaverDto-objects as value to a dart map
  static Map<String, List<CreateFromNaverDto>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<CreateFromNaverDto>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = CreateFromNaverDto.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'name',
    'placeKey',
  };
}
