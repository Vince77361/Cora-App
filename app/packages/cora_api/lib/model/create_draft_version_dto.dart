//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class CreateDraftVersionDto {
  /// Returns a new [CreateDraftVersionDto] instance.
  CreateDraftVersionDto({
    this.pieces = const [],
  });

  /// 편 구성. 편 수는 계약한 편 수와 같아야 하고 편 번호는 1부터 이어진다.
  List<DraftPieceManifestDto> pieces;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CreateDraftVersionDto &&
          _deepEquality.equals(other.pieces, pieces);

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (pieces.hashCode);

  @override
  String toString() => 'CreateDraftVersionDto[pieces=$pieces]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'pieces'] = this.pieces;
    return json;
  }

  /// Returns a new [CreateDraftVersionDto] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static CreateDraftVersionDto? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'pieces'),
            'Required key "CreateDraftVersionDto[pieces]" is missing from JSON.');
        assert(json[r'pieces'] != null,
            'Required key "CreateDraftVersionDto[pieces]" has a null value in JSON.');
        return true;
      }());

      return CreateDraftVersionDto(
        pieces: DraftPieceManifestDto.listFromJson(json[r'pieces']),
      );
    }
    return null;
  }

  static List<CreateDraftVersionDto> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <CreateDraftVersionDto>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = CreateDraftVersionDto.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, CreateDraftVersionDto> mapFromJson(dynamic json) {
    final map = <String, CreateDraftVersionDto>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = CreateDraftVersionDto.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of CreateDraftVersionDto-objects as value to a dart map
  static Map<String, List<CreateDraftVersionDto>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<CreateDraftVersionDto>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = CreateDraftVersionDto.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'pieces',
  };
}
