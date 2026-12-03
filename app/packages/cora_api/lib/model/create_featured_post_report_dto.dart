//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class CreateFeaturedPostReportDto {
  /// Returns a new [CreateFeaturedPostReportDto] instance.
  CreateFeaturedPostReportDto({
    this.note,
    required this.reason,
  });

  /// 자세한 내용(선택, 200자까지). 운영자 알림에는 넣지 않는다.
  ///
  /// Please note: This property should have been non-nullable! Since the specification file
  /// does not include a default value (using the "default:" property), however, the generated
  /// source code must fall back to having a nullable type.
  /// Consider adding a "default:" property in the specification file to hide this note.
  ///
  String? note;

  /// COPYRIGHT 다른 사람의 콘텐츠예요, INAPPROPRIATE_CONTENT 부적절한 콘텐츠예요, SPAM 광고·스팸이에요, OTHER 기타.
  FeaturedPostReportReason reason;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CreateFeaturedPostReportDto &&
          other.note == note &&
          other.reason == reason;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (note == null ? 0 : note!.hashCode) + (reason.hashCode);

  @override
  String toString() =>
      'CreateFeaturedPostReportDto[note=$note, reason=$reason]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    if (this.note != null) {
      json[r'note'] = this.note;
    } else {
      json[r'note'] = null;
    }
    json[r'reason'] = this.reason;
    return json;
  }

  /// Returns a new [CreateFeaturedPostReportDto] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static CreateFeaturedPostReportDto? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'reason'),
            'Required key "CreateFeaturedPostReportDto[reason]" is missing from JSON.');
        assert(json[r'reason'] != null,
            'Required key "CreateFeaturedPostReportDto[reason]" has a null value in JSON.');
        return true;
      }());

      return CreateFeaturedPostReportDto(
        note: mapValueOfType<String>(json, r'note'),
        reason: FeaturedPostReportReason.fromJson(json[r'reason'])!,
      );
    }
    return null;
  }

  static List<CreateFeaturedPostReportDto> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <CreateFeaturedPostReportDto>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = CreateFeaturedPostReportDto.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, CreateFeaturedPostReportDto> mapFromJson(dynamic json) {
    final map = <String, CreateFeaturedPostReportDto>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = CreateFeaturedPostReportDto.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of CreateFeaturedPostReportDto-objects as value to a dart map
  static Map<String, List<CreateFeaturedPostReportDto>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<CreateFeaturedPostReportDto>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = CreateFeaturedPostReportDto.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'reason',
  };
}
