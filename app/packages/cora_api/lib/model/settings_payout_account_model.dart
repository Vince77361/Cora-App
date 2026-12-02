//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class SettingsPayoutAccountModel {
  /// Returns a new [SettingsPayoutAccountModel] instance.
  SettingsPayoutAccountModel({
    required this.accountLast4,
    required this.bankName,
  });

  String accountLast4;

  /// 은행의 짧은 이름.
  String bankName;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is SettingsPayoutAccountModel &&
          other.accountLast4 == accountLast4 &&
          other.bankName == bankName;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (accountLast4.hashCode) + (bankName.hashCode);

  @override
  String toString() =>
      'SettingsPayoutAccountModel[accountLast4=$accountLast4, bankName=$bankName]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'accountLast4'] = this.accountLast4;
    json[r'bankName'] = this.bankName;
    return json;
  }

  /// Returns a new [SettingsPayoutAccountModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static SettingsPayoutAccountModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'accountLast4'),
            'Required key "SettingsPayoutAccountModel[accountLast4]" is missing from JSON.');
        assert(json[r'accountLast4'] != null,
            'Required key "SettingsPayoutAccountModel[accountLast4]" has a null value in JSON.');
        assert(json.containsKey(r'bankName'),
            'Required key "SettingsPayoutAccountModel[bankName]" is missing from JSON.');
        assert(json[r'bankName'] != null,
            'Required key "SettingsPayoutAccountModel[bankName]" has a null value in JSON.');
        return true;
      }());

      return SettingsPayoutAccountModel(
        accountLast4: mapValueOfType<String>(json, r'accountLast4')!,
        bankName: mapValueOfType<String>(json, r'bankName')!,
      );
    }
    return null;
  }

  static List<SettingsPayoutAccountModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <SettingsPayoutAccountModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = SettingsPayoutAccountModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, SettingsPayoutAccountModel> mapFromJson(dynamic json) {
    final map = <String, SettingsPayoutAccountModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = SettingsPayoutAccountModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of SettingsPayoutAccountModel-objects as value to a dart map
  static Map<String, List<SettingsPayoutAccountModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<SettingsPayoutAccountModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = SettingsPayoutAccountModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'accountLast4',
    'bankName',
  };
}
