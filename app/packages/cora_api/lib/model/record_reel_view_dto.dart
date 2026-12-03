//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class RecordReelViewDto {
  /// Returns a new [RecordReelViewDto] instance.
  RecordReelViewDto({
    required this.postId,
  });

  /// 한 칸에 1초 이상 머문 대표 게시물.
  String postId;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is RecordReelViewDto && other.postId == postId;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (postId.hashCode);

  @override
  String toString() => 'RecordReelViewDto[postId=$postId]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'postId'] = this.postId;
    return json;
  }

  /// Returns a new [RecordReelViewDto] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static RecordReelViewDto? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'postId'),
            'Required key "RecordReelViewDto[postId]" is missing from JSON.');
        assert(json[r'postId'] != null,
            'Required key "RecordReelViewDto[postId]" has a null value in JSON.');
        return true;
      }());

      return RecordReelViewDto(
        postId: mapValueOfType<String>(json, r'postId')!,
      );
    }
    return null;
  }

  static List<RecordReelViewDto> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <RecordReelViewDto>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = RecordReelViewDto.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, RecordReelViewDto> mapFromJson(dynamic json) {
    final map = <String, RecordReelViewDto>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = RecordReelViewDto.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of RecordReelViewDto-objects as value to a dart map
  static Map<String, List<RecordReelViewDto>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<RecordReelViewDto>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = RecordReelViewDto.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'postId',
  };
}
