//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class SettingsSummaryModel {
  /// Returns a new [SettingsSummaryModel] instance.
  SettingsSummaryModel({
    required this.card,
    required this.instagramHandle,
    required this.keepCount,
    required this.keepLabel,
    required this.notificationsOn,
    required this.payoutAccount,
    required this.role,
    required this.roleLabel,
  });

  SettingsCardModel card;

  /// 연결된 인스타그램 아이디(@ 없이). 광고주와 미연결은 null.
  String? instagramHandle;

  /// 보관함에 있는 상대 수.
  int keepCount;

  /// 보관함 줄의 이름. 크리에이터는 광고주를, 광고주는 크리에이터를 가리킨다.
  String keepLabel;

  /// 켜진 알림 스위치 수(끌 수 없는 필수 알림은 세지 않는다).
  int notificationsOn;

  /// 지급 계좌. 광고주와 미등록은 null.
  SettingsPayoutAccountModel? payoutAccount;

  SettingsSummaryModelRoleEnum role;

  /// `크리에이터` 또는 `광고주`.
  String roleLabel;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is SettingsSummaryModel &&
          other.card == card &&
          other.instagramHandle == instagramHandle &&
          other.keepCount == keepCount &&
          other.keepLabel == keepLabel &&
          other.notificationsOn == notificationsOn &&
          other.payoutAccount == payoutAccount &&
          other.role == role &&
          other.roleLabel == roleLabel;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (card.hashCode) +
      (instagramHandle == null ? 0 : instagramHandle!.hashCode) +
      (keepCount.hashCode) +
      (keepLabel.hashCode) +
      (notificationsOn.hashCode) +
      (payoutAccount == null ? 0 : payoutAccount!.hashCode) +
      (role.hashCode) +
      (roleLabel.hashCode);

  @override
  String toString() =>
      'SettingsSummaryModel[card=$card, instagramHandle=$instagramHandle, keepCount=$keepCount, keepLabel=$keepLabel, notificationsOn=$notificationsOn, payoutAccount=$payoutAccount, role=$role, roleLabel=$roleLabel]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'card'] = this.card;
    if (this.instagramHandle != null) {
      json[r'instagramHandle'] = this.instagramHandle;
    } else {
      json[r'instagramHandle'] = null;
    }
    json[r'keepCount'] = this.keepCount;
    json[r'keepLabel'] = this.keepLabel;
    json[r'notificationsOn'] = this.notificationsOn;
    if (this.payoutAccount != null) {
      json[r'payoutAccount'] = this.payoutAccount;
    } else {
      json[r'payoutAccount'] = null;
    }
    json[r'role'] = this.role;
    json[r'roleLabel'] = this.roleLabel;
    return json;
  }

  /// Returns a new [SettingsSummaryModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static SettingsSummaryModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'card'),
            'Required key "SettingsSummaryModel[card]" is missing from JSON.');
        assert(json[r'card'] != null,
            'Required key "SettingsSummaryModel[card]" has a null value in JSON.');
        assert(json.containsKey(r'instagramHandle'),
            'Required key "SettingsSummaryModel[instagramHandle]" is missing from JSON.');
        assert(json.containsKey(r'keepCount'),
            'Required key "SettingsSummaryModel[keepCount]" is missing from JSON.');
        assert(json[r'keepCount'] != null,
            'Required key "SettingsSummaryModel[keepCount]" has a null value in JSON.');
        assert(json.containsKey(r'keepLabel'),
            'Required key "SettingsSummaryModel[keepLabel]" is missing from JSON.');
        assert(json[r'keepLabel'] != null,
            'Required key "SettingsSummaryModel[keepLabel]" has a null value in JSON.');
        assert(json.containsKey(r'notificationsOn'),
            'Required key "SettingsSummaryModel[notificationsOn]" is missing from JSON.');
        assert(json[r'notificationsOn'] != null,
            'Required key "SettingsSummaryModel[notificationsOn]" has a null value in JSON.');
        assert(json.containsKey(r'payoutAccount'),
            'Required key "SettingsSummaryModel[payoutAccount]" is missing from JSON.');
        assert(json.containsKey(r'role'),
            'Required key "SettingsSummaryModel[role]" is missing from JSON.');
        assert(json[r'role'] != null,
            'Required key "SettingsSummaryModel[role]" has a null value in JSON.');
        assert(json.containsKey(r'roleLabel'),
            'Required key "SettingsSummaryModel[roleLabel]" is missing from JSON.');
        assert(json[r'roleLabel'] != null,
            'Required key "SettingsSummaryModel[roleLabel]" has a null value in JSON.');
        return true;
      }());

      return SettingsSummaryModel(
        card: SettingsCardModel.fromJson(json[r'card'])!,
        instagramHandle: mapValueOfType<String>(json, r'instagramHandle'),
        keepCount: mapValueOfType<int>(json, r'keepCount')!,
        keepLabel: mapValueOfType<String>(json, r'keepLabel')!,
        notificationsOn: mapValueOfType<int>(json, r'notificationsOn')!,
        payoutAccount:
            SettingsPayoutAccountModel.fromJson(json[r'payoutAccount']),
        role: SettingsSummaryModelRoleEnum.fromJson(json[r'role'])!,
        roleLabel: mapValueOfType<String>(json, r'roleLabel')!,
      );
    }
    return null;
  }

  static List<SettingsSummaryModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <SettingsSummaryModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = SettingsSummaryModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, SettingsSummaryModel> mapFromJson(dynamic json) {
    final map = <String, SettingsSummaryModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = SettingsSummaryModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of SettingsSummaryModel-objects as value to a dart map
  static Map<String, List<SettingsSummaryModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<SettingsSummaryModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = SettingsSummaryModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'card',
    'instagramHandle',
    'keepCount',
    'keepLabel',
    'notificationsOn',
    'payoutAccount',
    'role',
    'roleLabel',
  };
}

enum SettingsSummaryModelRoleEnum {
  STORE._(r'STORE'),
  CREATOR._(r'CREATOR'),
  ;

  /// Instantiate a new enum with the provided value.
  const SettingsSummaryModelRoleEnum._(this._value);

  /// The underlying value of this enum member.
  final String _value;

  @override
  String toString() => _value;

  /// Encodes this enum as a value suitable for JSON.
  String toJson() => _value;

  /// Returns the instance of [SettingsSummaryModelRoleEnum] that was successfully decoded
  /// from the passed [value] on success, null otherwise.
  static SettingsSummaryModelRoleEnum? fromJson(dynamic value) =>
      SettingsSummaryModelRoleEnumTypeTransformer().decode(value);

  /// Returns a [List] containing instances of [SettingsSummaryModelRoleEnum]
  /// that were successfully decoded from the passed [JSON][json].
  static List<SettingsSummaryModelRoleEnum> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <SettingsSummaryModelRoleEnum>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = SettingsSummaryModelRoleEnum.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }
}

/// Transformation class that can [encode] an instance of [SettingsSummaryModelRoleEnum] to String,
/// and [decode] dynamic data back to [SettingsSummaryModelRoleEnum].
class SettingsSummaryModelRoleEnumTypeTransformer {
  factory SettingsSummaryModelRoleEnumTypeTransformer() =>
      _instance ??= const SettingsSummaryModelRoleEnumTypeTransformer._();

  const SettingsSummaryModelRoleEnumTypeTransformer._();

  String encode(SettingsSummaryModelRoleEnum data) => data._value;

  /// Returns the instance of [SettingsSummaryModelRoleEnum] that was successfully decoded
  /// from the passed [data] value on success, null otherwise.
  ///
  /// If [allowNull] is true and the [dynamic value][data] cannot be decoded successfully,
  /// then null is returned. However, if [allowNull] is false and the [dynamic value][data]
  /// cannot be decoded successfully, then an [UnimplementedError] is thrown.
  ///
  /// The [allowNull] is very handy when an API changes and a new enum value is added or removed,
  /// and users are still using an old app with the old code.
  SettingsSummaryModelRoleEnum? decode(dynamic data, {bool allowNull = true}) {
    if (data is SettingsSummaryModelRoleEnum) {
      return data;
    }
    if (data != null) {
      switch (data) {
        case r'STORE':
          return SettingsSummaryModelRoleEnum.STORE;
        case r'CREATOR':
          return SettingsSummaryModelRoleEnum.CREATOR;
        default:
          if (!allowNull) {
            throw ArgumentError('Unknown enum value to decode: $data');
          }
      }
    }
    return null;
  }

  /// The singleton instance of this transformer.
  static SettingsSummaryModelRoleEnumTypeTransformer? _instance;
}
