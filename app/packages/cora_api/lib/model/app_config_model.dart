//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class AppConfigModel {
  /// Returns a new [AppConfigModel] instance.
  AppConfigModel({
    required this.deliveryConfirmationEnabled,
    required this.feeRates,
    required this.notices,
    required this.reward,
  });

  /// 납품 확인(링크 제출 뒤 사장님 확인) 기능이 켜져 있다. 꺼져 있으면 앱은 확인 상자와 확인 대기 글을 숨긴다.
  bool deliveryConfirmationEnabled;

  FeeRatesModel feeRates;

  NoticesModel notices;

  RewardConfigModel reward;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is AppConfigModel &&
          other.deliveryConfirmationEnabled == deliveryConfirmationEnabled &&
          other.feeRates == feeRates &&
          other.notices == notices &&
          other.reward == reward;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (deliveryConfirmationEnabled.hashCode) +
      (feeRates.hashCode) +
      (notices.hashCode) +
      (reward.hashCode);

  @override
  String toString() =>
      'AppConfigModel[deliveryConfirmationEnabled=$deliveryConfirmationEnabled, feeRates=$feeRates, notices=$notices, reward=$reward]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'deliveryConfirmationEnabled'] = this.deliveryConfirmationEnabled;
    json[r'feeRates'] = this.feeRates;
    json[r'notices'] = this.notices;
    json[r'reward'] = this.reward;
    return json;
  }

  /// Returns a new [AppConfigModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static AppConfigModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'deliveryConfirmationEnabled'),
            'Required key "AppConfigModel[deliveryConfirmationEnabled]" is missing from JSON.');
        assert(json[r'deliveryConfirmationEnabled'] != null,
            'Required key "AppConfigModel[deliveryConfirmationEnabled]" has a null value in JSON.');
        assert(json.containsKey(r'feeRates'),
            'Required key "AppConfigModel[feeRates]" is missing from JSON.');
        assert(json[r'feeRates'] != null,
            'Required key "AppConfigModel[feeRates]" has a null value in JSON.');
        assert(json.containsKey(r'notices'),
            'Required key "AppConfigModel[notices]" is missing from JSON.');
        assert(json[r'notices'] != null,
            'Required key "AppConfigModel[notices]" has a null value in JSON.');
        assert(json.containsKey(r'reward'),
            'Required key "AppConfigModel[reward]" is missing from JSON.');
        assert(json[r'reward'] != null,
            'Required key "AppConfigModel[reward]" has a null value in JSON.');
        return true;
      }());

      return AppConfigModel(
        deliveryConfirmationEnabled:
            mapValueOfType<bool>(json, r'deliveryConfirmationEnabled')!,
        feeRates: FeeRatesModel.fromJson(json[r'feeRates'])!,
        notices: NoticesModel.fromJson(json[r'notices'])!,
        reward: RewardConfigModel.fromJson(json[r'reward'])!,
      );
    }
    return null;
  }

  static List<AppConfigModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <AppConfigModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = AppConfigModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, AppConfigModel> mapFromJson(dynamic json) {
    final map = <String, AppConfigModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = AppConfigModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of AppConfigModel-objects as value to a dart map
  static Map<String, List<AppConfigModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<AppConfigModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = AppConfigModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'deliveryConfirmationEnabled',
    'feeRates',
    'notices',
    'reward',
  };
}
