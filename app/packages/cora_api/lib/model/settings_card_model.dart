//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class SettingsCardModel {
  /// Returns a new [SettingsCardModel] instance.
  SettingsCardModel({
    required this.name,
    required this.photoUrl,
    required this.subtitle,
  });

  /// 크리에이터는 활동명, 광고주는 가게 이름.
  String name;

  /// 크리에이터는 프로필 사진, 광고주는 가게 대표 사진.
  String? photoUrl;

  /// 크리에이터는 `크리에이터 · @아이디`(연결이 없으면 `크리에이터`), 광고주는 `광고주`.
  String subtitle;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is SettingsCardModel &&
          other.name == name &&
          other.photoUrl == photoUrl &&
          other.subtitle == subtitle;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (name.hashCode) +
      (photoUrl == null ? 0 : photoUrl!.hashCode) +
      (subtitle.hashCode);

  @override
  String toString() =>
      'SettingsCardModel[name=$name, photoUrl=$photoUrl, subtitle=$subtitle]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'name'] = this.name;
    if (this.photoUrl != null) {
      json[r'photoUrl'] = this.photoUrl;
    } else {
      json[r'photoUrl'] = null;
    }
    json[r'subtitle'] = this.subtitle;
    return json;
  }

  /// Returns a new [SettingsCardModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static SettingsCardModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'name'),
            'Required key "SettingsCardModel[name]" is missing from JSON.');
        assert(json[r'name'] != null,
            'Required key "SettingsCardModel[name]" has a null value in JSON.');
        assert(json.containsKey(r'photoUrl'),
            'Required key "SettingsCardModel[photoUrl]" is missing from JSON.');
        assert(json.containsKey(r'subtitle'),
            'Required key "SettingsCardModel[subtitle]" is missing from JSON.');
        assert(json[r'subtitle'] != null,
            'Required key "SettingsCardModel[subtitle]" has a null value in JSON.');
        return true;
      }());

      return SettingsCardModel(
        name: mapValueOfType<String>(json, r'name')!,
        photoUrl: mapValueOfType<String>(json, r'photoUrl'),
        subtitle: mapValueOfType<String>(json, r'subtitle')!,
      );
    }
    return null;
  }

  static List<SettingsCardModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <SettingsCardModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = SettingsCardModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, SettingsCardModel> mapFromJson(dynamic json) {
    final map = <String, SettingsCardModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = SettingsCardModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of SettingsCardModel-objects as value to a dart map
  static Map<String, List<SettingsCardModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<SettingsCardModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = SettingsCardModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'name',
    'photoUrl',
    'subtitle',
  };
}
