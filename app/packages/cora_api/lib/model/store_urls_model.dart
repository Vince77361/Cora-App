//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class StoreUrlsModel {
  /// Returns a new [StoreUrlsModel] instance.
  StoreUrlsModel({
    required this.android,
    required this.ios,
  });

  /// Google Play 주소(https). 없으면 null.
  String? android;

  /// App Store 주소(https). 없으면 null.
  String? ios;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is StoreUrlsModel && other.android == android && other.ios == ios;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (android == null ? 0 : android!.hashCode) +
      (ios == null ? 0 : ios!.hashCode);

  @override
  String toString() => 'StoreUrlsModel[android=$android, ios=$ios]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    if (this.android != null) {
      json[r'android'] = this.android;
    } else {
      json[r'android'] = null;
    }
    if (this.ios != null) {
      json[r'ios'] = this.ios;
    } else {
      json[r'ios'] = null;
    }
    return json;
  }

  /// Returns a new [StoreUrlsModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static StoreUrlsModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'android'),
            'Required key "StoreUrlsModel[android]" is missing from JSON.');
        assert(json.containsKey(r'ios'),
            'Required key "StoreUrlsModel[ios]" is missing from JSON.');
        return true;
      }());

      return StoreUrlsModel(
        android: mapValueOfType<String>(json, r'android'),
        ios: mapValueOfType<String>(json, r'ios'),
      );
    }
    return null;
  }

  static List<StoreUrlsModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <StoreUrlsModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = StoreUrlsModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, StoreUrlsModel> mapFromJson(dynamic json) {
    final map = <String, StoreUrlsModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = StoreUrlsModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of StoreUrlsModel-objects as value to a dart map
  static Map<String, List<StoreUrlsModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<StoreUrlsModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = StoreUrlsModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'android',
    'ios',
  };
}
