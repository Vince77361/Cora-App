//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

/// 수당을 무엇으로 세는가. VIEW: 조회수(단가는 1,000회당 원), CLICK: 블로그 추적 링크 클릭(단가는 1클릭당 원). 형식이 정한다.
enum CountUnit {
  VIEW._(r'VIEW'),
  CLICK._(r'CLICK'),
  ;

  /// Instantiate a new enum with the provided value.
  const CountUnit._(this._value);

  /// The underlying value of this enum member.
  final String _value;

  @override
  String toString() => _value;

  /// Encodes this enum as a value suitable for JSON.
  String toJson() => _value;

  /// Returns the instance of [CountUnit] that was successfully decoded
  /// from the passed [value] on success, null otherwise.
  static CountUnit? fromJson(dynamic value) =>
      CountUnitTypeTransformer().decode(value);

  /// Returns a [List] containing instances of [CountUnit]
  /// that were successfully decoded from the passed [JSON][json].
  static List<CountUnit> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <CountUnit>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = CountUnit.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }
}

/// Transformation class that can [encode] an instance of [CountUnit] to String,
/// and [decode] dynamic data back to [CountUnit].
class CountUnitTypeTransformer {
  factory CountUnitTypeTransformer() =>
      _instance ??= const CountUnitTypeTransformer._();

  const CountUnitTypeTransformer._();

  /// Encodes this enum as a value suitable for JSON.
  String encode(CountUnit data) => data._value;

  /// Returns the instance of [CountUnit] that was successfully decoded
  /// from the passed [data] value on success, null otherwise.
  ///
  /// If [allowNull] is true and the [dynamic value][data] cannot be decoded successfully,
  /// then null is returned. However, if [allowNull] is false and the [dynamic value][data]
  /// cannot be decoded successfully, then an [UnimplementedError] is thrown.
  ///
  /// The [allowNull] is very handy when an API changes and a new enum value is added or removed,
  /// and users are still using an old app with the old code.
  CountUnit? decode(dynamic data, {bool allowNull = true}) {
    if (data is CountUnit) {
      return data;
    }
    if (data != null) {
      switch (data) {
        case r'VIEW':
          return CountUnit.VIEW;
        case r'CLICK':
          return CountUnit.CLICK;
        default:
          if (!allowNull) {
            throw ArgumentError('Unknown enum value to decode: $data');
          }
      }
    }
    return null;
  }

  /// The singleton instance of this transformer.
  static CountUnitTypeTransformer? _instance;
}
