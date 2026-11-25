//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class DisputeDeliveryDto {
  /// Returns a new [DisputeDeliveryDto] instance.
  DisputeDeliveryDto({
    this.note,
    required this.reason,
  });

  /// 덧붙일 말(선택, 200자 이하). 운영팀만 본다.
  ///
  /// Please note: This property should have been non-nullable! Since the specification file
  /// does not include a default value (using the "default:" property), however, the generated
  /// source code must fall back to having a nullable type.
  /// Consider adding a "default:" property in the specification file to hide this note.
  ///
  String? note;

  /// 이의 사유. LINK_BROKEN 링크가 열리지 않아요 / NOT_AS_AGREED 약속한 내용과 달라요 / POST_REMOVED 게시물이 삭제됐어요 / OTHER 그 밖의 문제.
  DeliveryDisputeReason reason;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is DisputeDeliveryDto &&
          other.note == note &&
          other.reason == reason;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (note == null ? 0 : note!.hashCode) + (reason.hashCode);

  @override
  String toString() => 'DisputeDeliveryDto[note=$note, reason=$reason]';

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

  /// Returns a new [DisputeDeliveryDto] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static DisputeDeliveryDto? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'reason'),
            'Required key "DisputeDeliveryDto[reason]" is missing from JSON.');
        assert(json[r'reason'] != null,
            'Required key "DisputeDeliveryDto[reason]" has a null value in JSON.');
        return true;
      }());

      return DisputeDeliveryDto(
        note: mapValueOfType<String>(json, r'note'),
        reason: DeliveryDisputeReason.fromJson(json[r'reason'])!,
      );
    }
    return null;
  }

  static List<DisputeDeliveryDto> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <DisputeDeliveryDto>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = DisputeDeliveryDto.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, DisputeDeliveryDto> mapFromJson(dynamic json) {
    final map = <String, DisputeDeliveryDto>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = DisputeDeliveryDto.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of DisputeDeliveryDto-objects as value to a dart map
  static Map<String, List<DisputeDeliveryDto>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<DisputeDeliveryDto>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = DisputeDeliveryDto.listFromJson(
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
