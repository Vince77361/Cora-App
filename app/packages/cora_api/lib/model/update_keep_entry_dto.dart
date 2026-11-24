//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class UpdateKeepEntryDto {
  /// Returns a new [UpdateKeepEntryDto] instance.
  UpdateKeepEntryDto({
    this.availableFrom,
    this.hopeFee,
  });

  /// 다음에 가능한 날(YYYY-MM-DD). 한국 날짜로 오늘 이후여야 한다. 이미 저장돼 있는 값과 같으면 지난 날짜여도 그대로 둘 수 있다.
  DateTime? availableFrom;

  /// 희망 제작비(원). 1만 원 단위.
  ///
  /// Minimum value: 10000
  /// Maximum value: 10000000
  int? hopeFee;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is UpdateKeepEntryDto &&
          other.availableFrom == availableFrom &&
          other.hopeFee == hopeFee;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (availableFrom == null ? 0 : availableFrom!.hashCode) +
      (hopeFee == null ? 0 : hopeFee!.hashCode);

  @override
  String toString() =>
      'UpdateKeepEntryDto[availableFrom=$availableFrom, hopeFee=$hopeFee]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    if (this.availableFrom != null) {
      json[r'availableFrom'] = _dateFormatter.format(this.availableFrom!);
    } else {
      json[r'availableFrom'] = null;
    }
    if (this.hopeFee != null) {
      json[r'hopeFee'] = this.hopeFee;
    } else {
      json[r'hopeFee'] = null;
    }
    return json;
  }

  /// Returns a new [UpdateKeepEntryDto] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static UpdateKeepEntryDto? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        return true;
      }());

      return UpdateKeepEntryDto(
        availableFrom: mapDateTime(json, r'availableFrom', r''),
        hopeFee: mapValueOfType<int>(json, r'hopeFee'),
      );
    }
    return null;
  }

  static List<UpdateKeepEntryDto> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <UpdateKeepEntryDto>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = UpdateKeepEntryDto.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, UpdateKeepEntryDto> mapFromJson(dynamic json) {
    final map = <String, UpdateKeepEntryDto>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = UpdateKeepEntryDto.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of UpdateKeepEntryDto-objects as value to a dart map
  static Map<String, List<UpdateKeepEntryDto>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<UpdateKeepEntryDto>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = UpdateKeepEntryDto.listFromJson(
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
