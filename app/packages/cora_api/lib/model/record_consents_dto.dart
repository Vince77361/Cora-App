//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class RecordConsentsDto {
  /// Returns a new [RecordConsentsDto] instance.
  RecordConsentsDto({
    this.ageOver14,
    required this.privacyVersion,
    required this.termsVersion,
    required this.via,
  });

  /// 만 14세 이상 확인. REQUIRE_AGE_14이고 아직 기록이 없으면 true여야 한다(아니면 400). 한 번 기록되면 다시 받지 않는다.
  ///
  /// Please note: This property should have been non-nullable! Since the specification file
  /// does not include a default value (using the "default:" property), however, the generated
  /// source code must fall back to having a nullable type.
  /// Consider adding a "default:" property in the specification file to hide this note.
  ///
  bool? ageOver14;

  /// 앱이 본 개인정보 처리방침 버전. 서버의 현재 버전과 다르면 409.
  String privacyVersion;

  /// 앱이 본 이용약관 버전. 서버의 현재 버전과 다르면 409.
  String termsVersion;

  /// SIGN_IN_NOTICE(로그인 안내를 첫 동의로 기록) 또는 CONSENT_SCREEN(동의 화면에서 직접 체크).
  ConsentVia via;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is RecordConsentsDto &&
          other.ageOver14 == ageOver14 &&
          other.privacyVersion == privacyVersion &&
          other.termsVersion == termsVersion &&
          other.via == via;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (ageOver14 == null ? 0 : ageOver14!.hashCode) +
      (privacyVersion.hashCode) +
      (termsVersion.hashCode) +
      (via.hashCode);

  @override
  String toString() =>
      'RecordConsentsDto[ageOver14=$ageOver14, privacyVersion=$privacyVersion, termsVersion=$termsVersion, via=$via]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    if (this.ageOver14 != null) {
      json[r'ageOver14'] = this.ageOver14;
    } else {
      json[r'ageOver14'] = null;
    }
    json[r'privacyVersion'] = this.privacyVersion;
    json[r'termsVersion'] = this.termsVersion;
    json[r'via'] = this.via;
    return json;
  }

  /// Returns a new [RecordConsentsDto] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static RecordConsentsDto? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'privacyVersion'),
            'Required key "RecordConsentsDto[privacyVersion]" is missing from JSON.');
        assert(json[r'privacyVersion'] != null,
            'Required key "RecordConsentsDto[privacyVersion]" has a null value in JSON.');
        assert(json.containsKey(r'termsVersion'),
            'Required key "RecordConsentsDto[termsVersion]" is missing from JSON.');
        assert(json[r'termsVersion'] != null,
            'Required key "RecordConsentsDto[termsVersion]" has a null value in JSON.');
        assert(json.containsKey(r'via'),
            'Required key "RecordConsentsDto[via]" is missing from JSON.');
        assert(json[r'via'] != null,
            'Required key "RecordConsentsDto[via]" has a null value in JSON.');
        return true;
      }());

      return RecordConsentsDto(
        ageOver14: mapValueOfType<bool>(json, r'ageOver14'),
        privacyVersion: mapValueOfType<String>(json, r'privacyVersion')!,
        termsVersion: mapValueOfType<String>(json, r'termsVersion')!,
        via: ConsentVia.fromJson(json[r'via'])!,
      );
    }
    return null;
  }

  static List<RecordConsentsDto> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <RecordConsentsDto>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = RecordConsentsDto.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, RecordConsentsDto> mapFromJson(dynamic json) {
    final map = <String, RecordConsentsDto>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = RecordConsentsDto.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of RecordConsentsDto-objects as value to a dart map
  static Map<String, List<RecordConsentsDto>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<RecordConsentsDto>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = RecordConsentsDto.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'privacyVersion',
    'termsVersion',
    'via',
  };
}
