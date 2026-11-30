//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class ExpectedViewsModel {
  /// Returns a new [ExpectedViewsModel] instance.
  ExpectedViewsModel({
    required this.estimated,
    required this.max,
    required this.min,
  });

  /// 팔로워 수로 어림한 값이면 true. 정산된 조회수의 평균으로 낸 값이면 false.
  bool estimated;

  int max;

  int min;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ExpectedViewsModel &&
          other.estimated == estimated &&
          other.max == max &&
          other.min == min;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (estimated.hashCode) + (max.hashCode) + (min.hashCode);

  @override
  String toString() =>
      'ExpectedViewsModel[estimated=$estimated, max=$max, min=$min]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'estimated'] = this.estimated;
    json[r'max'] = this.max;
    json[r'min'] = this.min;
    return json;
  }

  /// Returns a new [ExpectedViewsModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static ExpectedViewsModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'estimated'),
            'Required key "ExpectedViewsModel[estimated]" is missing from JSON.');
        assert(json[r'estimated'] != null,
            'Required key "ExpectedViewsModel[estimated]" has a null value in JSON.');
        assert(json.containsKey(r'max'),
            'Required key "ExpectedViewsModel[max]" is missing from JSON.');
        assert(json[r'max'] != null,
            'Required key "ExpectedViewsModel[max]" has a null value in JSON.');
        assert(json.containsKey(r'min'),
            'Required key "ExpectedViewsModel[min]" is missing from JSON.');
        assert(json[r'min'] != null,
            'Required key "ExpectedViewsModel[min]" has a null value in JSON.');
        return true;
      }());

      return ExpectedViewsModel(
        estimated: mapValueOfType<bool>(json, r'estimated')!,
        max: mapValueOfType<int>(json, r'max')!,
        min: mapValueOfType<int>(json, r'min')!,
      );
    }
    return null;
  }

  static List<ExpectedViewsModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <ExpectedViewsModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = ExpectedViewsModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, ExpectedViewsModel> mapFromJson(dynamic json) {
    final map = <String, ExpectedViewsModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = ExpectedViewsModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of ExpectedViewsModel-objects as value to a dart map
  static Map<String, List<ExpectedViewsModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<ExpectedViewsModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = ExpectedViewsModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'estimated',
    'max',
    'min',
  };
}
