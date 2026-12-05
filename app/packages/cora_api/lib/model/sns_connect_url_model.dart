//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class SnsConnectUrlModel {
  /// Returns a new [SnsConnectUrlModel] instance.
  SnsConnectUrlModel({
    required this.connectUrl,
  });

  /// 앱이 열어서 플랫폼 승인을 받을 주소.
  String connectUrl;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is SnsConnectUrlModel && other.connectUrl == connectUrl;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (connectUrl.hashCode);

  @override
  String toString() => 'SnsConnectUrlModel[connectUrl=$connectUrl]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'connectUrl'] = this.connectUrl;
    return json;
  }

  /// Returns a new [SnsConnectUrlModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static SnsConnectUrlModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'connectUrl'),
            'Required key "SnsConnectUrlModel[connectUrl]" is missing from JSON.');
        assert(json[r'connectUrl'] != null,
            'Required key "SnsConnectUrlModel[connectUrl]" has a null value in JSON.');
        return true;
      }());

      return SnsConnectUrlModel(
        connectUrl: mapValueOfType<String>(json, r'connectUrl')!,
      );
    }
    return null;
  }

  static List<SnsConnectUrlModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <SnsConnectUrlModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = SnsConnectUrlModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, SnsConnectUrlModel> mapFromJson(dynamic json) {
    final map = <String, SnsConnectUrlModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = SnsConnectUrlModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of SnsConnectUrlModel-objects as value to a dart map
  static Map<String, List<SnsConnectUrlModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<SnsConnectUrlModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = SnsConnectUrlModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'connectUrl',
  };
}
