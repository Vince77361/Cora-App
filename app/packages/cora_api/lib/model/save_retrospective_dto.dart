//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class SaveRetrospectiveDto {
  /// Returns a new [SaveRetrospectiveDto] instance.
  SaveRetrospectiveDto({
    this.changePoints = const [],
    this.goodPoints = const [],
    this.nextAvailableFrom,
    this.nextHopeFee,
    required this.wantAgain,
  });

  /// 다음엔 바꾸고 싶은 점. 내 역할의 \"바꾸고 싶은 점\" 항목만 고를 수 있다.
  List<RetroChip> changePoints;

  /// 잘 맞았던 점. 내 역할의 \"잘 맞았던 점\" 항목만 고를 수 있다.
  List<RetroChip> goodPoints;

  /// 다음에 가능한 날(YYYY-MM-DD). 한국 날짜로 오늘 이후여야 한다. 이미 저장돼 있는 값과 같으면 지난 날짜여도 그대로 둘 수 있다.
  DateTime? nextAvailableFrom;

  /// 다음 희망 제작비(원). 1만 원 단위.
  ///
  /// Minimum value: 10000
  /// Maximum value: 10000000
  int? nextHopeFee;

  /// \"새 제안 만들기\"면 true, \"이번만 할래요\"면 false. 두 버튼이 각각 회고를 저장한다.
  bool wantAgain;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is SaveRetrospectiveDto &&
          _deepEquality.equals(other.changePoints, changePoints) &&
          _deepEquality.equals(other.goodPoints, goodPoints) &&
          other.nextAvailableFrom == nextAvailableFrom &&
          other.nextHopeFee == nextHopeFee &&
          other.wantAgain == wantAgain;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (changePoints.hashCode) +
      (goodPoints.hashCode) +
      (nextAvailableFrom == null ? 0 : nextAvailableFrom!.hashCode) +
      (nextHopeFee == null ? 0 : nextHopeFee!.hashCode) +
      (wantAgain.hashCode);

  @override
  String toString() =>
      'SaveRetrospectiveDto[changePoints=$changePoints, goodPoints=$goodPoints, nextAvailableFrom=$nextAvailableFrom, nextHopeFee=$nextHopeFee, wantAgain=$wantAgain]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'changePoints'] = this.changePoints;
    json[r'goodPoints'] = this.goodPoints;
    if (this.nextAvailableFrom != null) {
      json[r'nextAvailableFrom'] =
          _dateFormatter.format(this.nextAvailableFrom!);
    } else {
      json[r'nextAvailableFrom'] = null;
    }
    if (this.nextHopeFee != null) {
      json[r'nextHopeFee'] = this.nextHopeFee;
    } else {
      json[r'nextHopeFee'] = null;
    }
    json[r'wantAgain'] = this.wantAgain;
    return json;
  }

  /// Returns a new [SaveRetrospectiveDto] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static SaveRetrospectiveDto? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'changePoints'),
            'Required key "SaveRetrospectiveDto[changePoints]" is missing from JSON.');
        assert(json[r'changePoints'] != null,
            'Required key "SaveRetrospectiveDto[changePoints]" has a null value in JSON.');
        assert(json.containsKey(r'goodPoints'),
            'Required key "SaveRetrospectiveDto[goodPoints]" is missing from JSON.');
        assert(json[r'goodPoints'] != null,
            'Required key "SaveRetrospectiveDto[goodPoints]" has a null value in JSON.');
        assert(json.containsKey(r'wantAgain'),
            'Required key "SaveRetrospectiveDto[wantAgain]" is missing from JSON.');
        assert(json[r'wantAgain'] != null,
            'Required key "SaveRetrospectiveDto[wantAgain]" has a null value in JSON.');
        return true;
      }());

      return SaveRetrospectiveDto(
        changePoints: RetroChip.listFromJson(json[r'changePoints']),
        goodPoints: RetroChip.listFromJson(json[r'goodPoints']),
        nextAvailableFrom: mapDateTime(json, r'nextAvailableFrom', r''),
        nextHopeFee: mapValueOfType<int>(json, r'nextHopeFee'),
        wantAgain: mapValueOfType<bool>(json, r'wantAgain')!,
      );
    }
    return null;
  }

  static List<SaveRetrospectiveDto> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <SaveRetrospectiveDto>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = SaveRetrospectiveDto.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, SaveRetrospectiveDto> mapFromJson(dynamic json) {
    final map = <String, SaveRetrospectiveDto>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = SaveRetrospectiveDto.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of SaveRetrospectiveDto-objects as value to a dart map
  static Map<String, List<SaveRetrospectiveDto>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<SaveRetrospectiveDto>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = SaveRetrospectiveDto.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'changePoints',
    'goodPoints',
    'wantAgain',
  };
}
