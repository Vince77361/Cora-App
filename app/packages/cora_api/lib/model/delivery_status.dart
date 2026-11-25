//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

/// PENDING: 사장님 확인을 기다림, CONFIRMED: 확인됨, DISPUTED: 사장님이 문제가 있다고 알려 운영팀이 확인 중.
enum DeliveryStatus {
  PENDING._(r'PENDING'),
  CONFIRMED._(r'CONFIRMED'),
  DISPUTED._(r'DISPUTED'),
  ;

  /// Instantiate a new enum with the provided value.
  const DeliveryStatus._(this._value);

  /// The underlying value of this enum member.
  final String _value;

  @override
  String toString() => _value;

  /// Encodes this enum as a value suitable for JSON.
  String toJson() => _value;

  /// Returns the instance of [DeliveryStatus] that was successfully decoded
  /// from the passed [value] on success, null otherwise.
  static DeliveryStatus? fromJson(dynamic value) =>
      DeliveryStatusTypeTransformer().decode(value);

  /// Returns a [List] containing instances of [DeliveryStatus]
  /// that were successfully decoded from the passed [JSON][json].
  static List<DeliveryStatus> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <DeliveryStatus>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = DeliveryStatus.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }
}

/// Transformation class that can [encode] an instance of [DeliveryStatus] to String,
/// and [decode] dynamic data back to [DeliveryStatus].
class DeliveryStatusTypeTransformer {
  factory DeliveryStatusTypeTransformer() =>
      _instance ??= const DeliveryStatusTypeTransformer._();

  const DeliveryStatusTypeTransformer._();

  /// Encodes this enum as a value suitable for JSON.
  String encode(DeliveryStatus data) => data._value;

  /// Returns the instance of [DeliveryStatus] that was successfully decoded
  /// from the passed [data] value on success, null otherwise.
  ///
  /// If [allowNull] is true and the [dynamic value][data] cannot be decoded successfully,
  /// then null is returned. However, if [allowNull] is false and the [dynamic value][data]
  /// cannot be decoded successfully, then an [UnimplementedError] is thrown.
  ///
  /// The [allowNull] is very handy when an API changes and a new enum value is added or removed,
  /// and users are still using an old app with the old code.
  DeliveryStatus? decode(dynamic data, {bool allowNull = true}) {
    if (data is DeliveryStatus) {
      return data;
    }
    if (data != null) {
      switch (data) {
        case r'PENDING':
          return DeliveryStatus.PENDING;
        case r'CONFIRMED':
          return DeliveryStatus.CONFIRMED;
        case r'DISPUTED':
          return DeliveryStatus.DISPUTED;
        default:
          if (!allowNull) {
            throw ArgumentError('Unknown enum value to decode: $data');
          }
      }
    }
    return null;
  }

  /// The singleton instance of this transformer.
  static DeliveryStatusTypeTransformer? _instance;
}
