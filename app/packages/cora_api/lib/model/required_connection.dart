//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

/// 이 오퍼를 수락하려면 연결해야 하는 계정. 기다리는 중(WAITING)이 아니면 null.
enum RequiredConnection {
  INSTAGRAM._(r'INSTAGRAM'),
  TIKTOK._(r'TIKTOK'),
  THREADS._(r'THREADS'),
  ;

  /// Instantiate a new enum with the provided value.
  const RequiredConnection._(this._value);

  /// The underlying value of this enum member.
  final String _value;

  @override
  String toString() => _value;

  /// Encodes this enum as a value suitable for JSON.
  String toJson() => _value;

  /// Returns the instance of [RequiredConnection] that was successfully decoded
  /// from the passed [value] on success, null otherwise.
  static RequiredConnection? fromJson(dynamic value) =>
      RequiredConnectionTypeTransformer().decode(value);

  /// Returns a [List] containing instances of [RequiredConnection]
  /// that were successfully decoded from the passed [JSON][json].
  static List<RequiredConnection> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <RequiredConnection>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = RequiredConnection.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }
}

/// Transformation class that can [encode] an instance of [RequiredConnection] to String,
/// and [decode] dynamic data back to [RequiredConnection].
class RequiredConnectionTypeTransformer {
  factory RequiredConnectionTypeTransformer() =>
      _instance ??= const RequiredConnectionTypeTransformer._();

  const RequiredConnectionTypeTransformer._();

  /// Encodes this enum as a value suitable for JSON.
  String encode(RequiredConnection data) => data._value;

  /// Returns the instance of [RequiredConnection] that was successfully decoded
  /// from the passed [data] value on success, null otherwise.
  ///
  /// If [allowNull] is true and the [dynamic value][data] cannot be decoded successfully,
  /// then null is returned. However, if [allowNull] is false and the [dynamic value][data]
  /// cannot be decoded successfully, then an [UnimplementedError] is thrown.
  ///
  /// The [allowNull] is very handy when an API changes and a new enum value is added or removed,
  /// and users are still using an old app with the old code.
  RequiredConnection? decode(dynamic data, {bool allowNull = true}) {
    if (data is RequiredConnection) {
      return data;
    }
    if (data != null) {
      switch (data) {
        case r'INSTAGRAM':
          return RequiredConnection.INSTAGRAM;
        case r'TIKTOK':
          return RequiredConnection.TIKTOK;
        case r'THREADS':
          return RequiredConnection.THREADS;
        default:
          if (!allowNull) {
            throw ArgumentError('Unknown enum value to decode: $data');
          }
      }
    }
    return null;
  }

  /// The singleton instance of this transformer.
  static RequiredConnectionTypeTransformer? _instance;
}
