//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class AccountDeletionRequestedModel {
  /// Returns a new [AccountDeletionRequestedModel] instance.
  AccountDeletionRequestedModel({
    required this.status,
  });

  /// 탈퇴를 받았다. 로그인은 이 순간부터 막히고, 정리는 서버가 이어서 끝낸다. 앱은 바로 로그아웃한다.
  AccountDeletionRequestedModelStatusEnum status;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is AccountDeletionRequestedModel && other.status == status;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (status.hashCode);

  @override
  String toString() => 'AccountDeletionRequestedModel[status=$status]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'status'] = this.status;
    return json;
  }

  /// Returns a new [AccountDeletionRequestedModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static AccountDeletionRequestedModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'status'),
            'Required key "AccountDeletionRequestedModel[status]" is missing from JSON.');
        assert(json[r'status'] != null,
            'Required key "AccountDeletionRequestedModel[status]" has a null value in JSON.');
        return true;
      }());

      return AccountDeletionRequestedModel(
        status:
            AccountDeletionRequestedModelStatusEnum.fromJson(json[r'status'])!,
      );
    }
    return null;
  }

  static List<AccountDeletionRequestedModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <AccountDeletionRequestedModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = AccountDeletionRequestedModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, AccountDeletionRequestedModel> mapFromJson(dynamic json) {
    final map = <String, AccountDeletionRequestedModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = AccountDeletionRequestedModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of AccountDeletionRequestedModel-objects as value to a dart map
  static Map<String, List<AccountDeletionRequestedModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<AccountDeletionRequestedModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = AccountDeletionRequestedModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'status',
  };
}

/// 탈퇴를 받았다. 로그인은 이 순간부터 막히고, 정리는 서버가 이어서 끝낸다. 앱은 바로 로그아웃한다.
enum AccountDeletionRequestedModelStatusEnum {
  REQUESTED._(r'REQUESTED'),
  ;

  /// Instantiate a new enum with the provided value.
  const AccountDeletionRequestedModelStatusEnum._(this._value);

  /// The underlying value of this enum member.
  final String _value;

  @override
  String toString() => _value;

  /// Encodes this enum as a value suitable for JSON.
  String toJson() => _value;

  /// Returns the instance of [AccountDeletionRequestedModelStatusEnum] that was successfully decoded
  /// from the passed [value] on success, null otherwise.
  static AccountDeletionRequestedModelStatusEnum? fromJson(dynamic value) =>
      AccountDeletionRequestedModelStatusEnumTypeTransformer().decode(value);

  /// Returns a [List] containing instances of [AccountDeletionRequestedModelStatusEnum]
  /// that were successfully decoded from the passed [JSON][json].
  static List<AccountDeletionRequestedModelStatusEnum> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <AccountDeletionRequestedModelStatusEnum>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = AccountDeletionRequestedModelStatusEnum.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }
}

/// Transformation class that can [encode] an instance of [AccountDeletionRequestedModelStatusEnum] to String,
/// and [decode] dynamic data back to [AccountDeletionRequestedModelStatusEnum].
class AccountDeletionRequestedModelStatusEnumTypeTransformer {
  factory AccountDeletionRequestedModelStatusEnumTypeTransformer() =>
      _instance ??=
          const AccountDeletionRequestedModelStatusEnumTypeTransformer._();

  const AccountDeletionRequestedModelStatusEnumTypeTransformer._();

  String encode(AccountDeletionRequestedModelStatusEnum data) => data._value;

  /// Returns the instance of [AccountDeletionRequestedModelStatusEnum] that was successfully decoded
  /// from the passed [data] value on success, null otherwise.
  ///
  /// If [allowNull] is true and the [dynamic value][data] cannot be decoded successfully,
  /// then null is returned. However, if [allowNull] is false and the [dynamic value][data]
  /// cannot be decoded successfully, then an [UnimplementedError] is thrown.
  ///
  /// The [allowNull] is very handy when an API changes and a new enum value is added or removed,
  /// and users are still using an old app with the old code.
  AccountDeletionRequestedModelStatusEnum? decode(dynamic data,
      {bool allowNull = true}) {
    if (data is AccountDeletionRequestedModelStatusEnum) {
      return data;
    }
    if (data != null) {
      switch (data) {
        case r'REQUESTED':
          return AccountDeletionRequestedModelStatusEnum.REQUESTED;
        default:
          if (!allowNull) {
            throw ArgumentError('Unknown enum value to decode: $data');
          }
      }
    }
    return null;
  }

  /// The singleton instance of this transformer.
  static AccountDeletionRequestedModelStatusEnumTypeTransformer? _instance;
}
