//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class CompleteSnsConnectDto {
  /// Returns a new [CompleteSnsConnectDto] instance.
  CompleteSnsConnectDto({
    required this.code,
    required this.state,
  });

  /// 플랫폼 승인 뒤 받은 코드. 개발용 가짜 연동에서는 연결할 계정 아이디를 입력한다.
  String code;

  /// 연결을 시작할 때 받은 주소의 state 값 그대로.
  String state;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CompleteSnsConnectDto &&
          other.code == code &&
          other.state == state;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (code.hashCode) + (state.hashCode);

  @override
  String toString() => 'CompleteSnsConnectDto[code=$code, state=$state]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'code'] = this.code;
    json[r'state'] = this.state;
    return json;
  }

  /// Returns a new [CompleteSnsConnectDto] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static CompleteSnsConnectDto? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'code'),
            'Required key "CompleteSnsConnectDto[code]" is missing from JSON.');
        assert(json[r'code'] != null,
            'Required key "CompleteSnsConnectDto[code]" has a null value in JSON.');
        assert(json.containsKey(r'state'),
            'Required key "CompleteSnsConnectDto[state]" is missing from JSON.');
        assert(json[r'state'] != null,
            'Required key "CompleteSnsConnectDto[state]" has a null value in JSON.');
        return true;
      }());

      return CompleteSnsConnectDto(
        code: mapValueOfType<String>(json, r'code')!,
        state: mapValueOfType<String>(json, r'state')!,
      );
    }
    return null;
  }

  static List<CompleteSnsConnectDto> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <CompleteSnsConnectDto>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = CompleteSnsConnectDto.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, CompleteSnsConnectDto> mapFromJson(dynamic json) {
    final map = <String, CompleteSnsConnectDto>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = CompleteSnsConnectDto.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of CompleteSnsConnectDto-objects as value to a dart map
  static Map<String, List<CompleteSnsConnectDto>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<CompleteSnsConnectDto>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = CompleteSnsConnectDto.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'code',
    'state',
  };
}
