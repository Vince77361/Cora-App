//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

/// 확인한 쪽. COMMISSIONER: 사장님, AUTO: 기한이 지나 자동 확인, OPERATOR: 운영팀. 확인 전이면 null.
enum DeliveryConfirmedBy {
  COMMISSIONER._(r'COMMISSIONER'),
  AUTO._(r'AUTO'),
  OPERATOR._(r'OPERATOR'),
  ;

  /// Instantiate a new enum with the provided value.
  const DeliveryConfirmedBy._(this._value);

  /// The underlying value of this enum member.
  final String _value;

  @override
  String toString() => _value;

  /// Encodes this enum as a value suitable for JSON.
  String toJson() => _value;

  /// Returns the instance of [DeliveryConfirmedBy] that was successfully decoded
  /// from the passed [value] on success, null otherwise.
  static DeliveryConfirmedBy? fromJson(dynamic value) =>
      DeliveryConfirmedByTypeTransformer().decode(value);

  /// Returns a [List] containing instances of [DeliveryConfirmedBy]
  /// that were successfully decoded from the passed [JSON][json].
  static List<DeliveryConfirmedBy> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <DeliveryConfirmedBy>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = DeliveryConfirmedBy.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }
}

/// Transformation class that can [encode] an instance of [DeliveryConfirmedBy] to String,
/// and [decode] dynamic data back to [DeliveryConfirmedBy].
class DeliveryConfirmedByTypeTransformer {
  factory DeliveryConfirmedByTypeTransformer() =>
      _instance ??= const DeliveryConfirmedByTypeTransformer._();

  const DeliveryConfirmedByTypeTransformer._();

  /// Encodes this enum as a value suitable for JSON.
  String encode(DeliveryConfirmedBy data) => data._value;

  /// Returns the instance of [DeliveryConfirmedBy] that was successfully decoded
  /// from the passed [data] value on success, null otherwise.
  ///
  /// If [allowNull] is true and the [dynamic value][data] cannot be decoded successfully,
  /// then null is returned. However, if [allowNull] is false and the [dynamic value][data]
  /// cannot be decoded successfully, then an [UnimplementedError] is thrown.
  ///
  /// The [allowNull] is very handy when an API changes and a new enum value is added or removed,
  /// and users are still using an old app with the old code.
  DeliveryConfirmedBy? decode(dynamic data, {bool allowNull = true}) {
    if (data is DeliveryConfirmedBy) {
      return data;
    }
    if (data != null) {
      switch (data) {
        case r'COMMISSIONER':
          return DeliveryConfirmedBy.COMMISSIONER;
        case r'AUTO':
          return DeliveryConfirmedBy.AUTO;
        case r'OPERATOR':
          return DeliveryConfirmedBy.OPERATOR;
        default:
          if (!allowNull) {
            throw ArgumentError('Unknown enum value to decode: $data');
          }
      }
    }
    return null;
  }

  /// The singleton instance of this transformer.
  static DeliveryConfirmedByTypeTransformer? _instance;
}
