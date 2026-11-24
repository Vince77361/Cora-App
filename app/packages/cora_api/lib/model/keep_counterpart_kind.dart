//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

/// 상대가 가게(사장님), 브랜드, 크리에이터 중 누구인가. 크리에이터의 줄이면 STORE 또는 BRAND, 맡긴 쪽의 줄이면 CREATOR.
enum KeepCounterpartKind {
  STORE._(r'STORE'),
  BRAND._(r'BRAND'),
  CREATOR._(r'CREATOR'),
  ;

  /// Instantiate a new enum with the provided value.
  const KeepCounterpartKind._(this._value);

  /// The underlying value of this enum member.
  final String _value;

  @override
  String toString() => _value;

  /// Encodes this enum as a value suitable for JSON.
  String toJson() => _value;

  /// Returns the instance of [KeepCounterpartKind] that was successfully decoded
  /// from the passed [value] on success, null otherwise.
  static KeepCounterpartKind? fromJson(dynamic value) =>
      KeepCounterpartKindTypeTransformer().decode(value);

  /// Returns a [List] containing instances of [KeepCounterpartKind]
  /// that were successfully decoded from the passed [JSON][json].
  static List<KeepCounterpartKind> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <KeepCounterpartKind>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = KeepCounterpartKind.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }
}

/// Transformation class that can [encode] an instance of [KeepCounterpartKind] to String,
/// and [decode] dynamic data back to [KeepCounterpartKind].
class KeepCounterpartKindTypeTransformer {
  factory KeepCounterpartKindTypeTransformer() =>
      _instance ??= const KeepCounterpartKindTypeTransformer._();

  const KeepCounterpartKindTypeTransformer._();

  /// Encodes this enum as a value suitable for JSON.
  String encode(KeepCounterpartKind data) => data._value;

  /// Returns the instance of [KeepCounterpartKind] that was successfully decoded
  /// from the passed [data] value on success, null otherwise.
  ///
  /// If [allowNull] is true and the [dynamic value][data] cannot be decoded successfully,
  /// then null is returned. However, if [allowNull] is false and the [dynamic value][data]
  /// cannot be decoded successfully, then an [UnimplementedError] is thrown.
  ///
  /// The [allowNull] is very handy when an API changes and a new enum value is added or removed,
  /// and users are still using an old app with the old code.
  KeepCounterpartKind? decode(dynamic data, {bool allowNull = true}) {
    if (data is KeepCounterpartKind) {
      return data;
    }
    if (data != null) {
      switch (data) {
        case r'STORE':
          return KeepCounterpartKind.STORE;
        case r'BRAND':
          return KeepCounterpartKind.BRAND;
        case r'CREATOR':
          return KeepCounterpartKind.CREATOR;
        default:
          if (!allowNull) {
            throw ArgumentError('Unknown enum value to decode: $data');
          }
      }
    }
    return null;
  }

  /// The singleton instance of this transformer.
  static KeepCounterpartKindTypeTransformer? _instance;
}
