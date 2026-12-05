//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class RegisterDeviceDto {
  /// Returns a new [RegisterDeviceDto] instance.
  RegisterDeviceDto({
    required this.platform,
    required this.token,
  });

  DevicePlatform platform;

  /// 푸시 서비스가 기기에 준 토큰. 같은 토큰이 다른 사용자에게 등록돼 있으면 지금 사용자로 옮긴다(한 기기에서 계정을 바꾼 경우).
  String token;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is RegisterDeviceDto &&
          other.platform == platform &&
          other.token == token;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (platform.hashCode) + (token.hashCode);

  @override
  String toString() => 'RegisterDeviceDto[platform=$platform, token=$token]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'platform'] = this.platform;
    json[r'token'] = this.token;
    return json;
  }

  /// Returns a new [RegisterDeviceDto] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static RegisterDeviceDto? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'platform'),
            'Required key "RegisterDeviceDto[platform]" is missing from JSON.');
        assert(json[r'platform'] != null,
            'Required key "RegisterDeviceDto[platform]" has a null value in JSON.');
        assert(json.containsKey(r'token'),
            'Required key "RegisterDeviceDto[token]" is missing from JSON.');
        assert(json[r'token'] != null,
            'Required key "RegisterDeviceDto[token]" has a null value in JSON.');
        return true;
      }());

      return RegisterDeviceDto(
        platform: DevicePlatform.fromJson(json[r'platform'])!,
        token: mapValueOfType<String>(json, r'token')!,
      );
    }
    return null;
  }

  static List<RegisterDeviceDto> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <RegisterDeviceDto>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = RegisterDeviceDto.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, RegisterDeviceDto> mapFromJson(dynamic json) {
    final map = <String, RegisterDeviceDto>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = RegisterDeviceDto.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of RegisterDeviceDto-objects as value to a dart map
  static Map<String, List<RegisterDeviceDto>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<RegisterDeviceDto>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = RegisterDeviceDto.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'platform',
    'token',
  };
}
