//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

/// 이의 사유. LINK_BROKEN 링크가 열리지 않아요 / NOT_AS_AGREED 약속한 내용과 달라요 / POST_REMOVED 게시물이 삭제됐어요 / OTHER 그 밖의 문제.
enum DeliveryDisputeReason {
  LINK_BROKEN._(r'LINK_BROKEN'),
  NOT_AS_AGREED._(r'NOT_AS_AGREED'),
  POST_REMOVED._(r'POST_REMOVED'),
  OTHER._(r'OTHER'),
  ;

  /// Instantiate a new enum with the provided value.
  const DeliveryDisputeReason._(this._value);

  /// The underlying value of this enum member.
  final String _value;

  @override
  String toString() => _value;

  /// Encodes this enum as a value suitable for JSON.
  String toJson() => _value;

  /// Returns the instance of [DeliveryDisputeReason] that was successfully decoded
  /// from the passed [value] on success, null otherwise.
  static DeliveryDisputeReason? fromJson(dynamic value) =>
      DeliveryDisputeReasonTypeTransformer().decode(value);

  /// Returns a [List] containing instances of [DeliveryDisputeReason]
  /// that were successfully decoded from the passed [JSON][json].
  static List<DeliveryDisputeReason> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <DeliveryDisputeReason>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = DeliveryDisputeReason.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }
}

/// Transformation class that can [encode] an instance of [DeliveryDisputeReason] to String,
/// and [decode] dynamic data back to [DeliveryDisputeReason].
class DeliveryDisputeReasonTypeTransformer {
  factory DeliveryDisputeReasonTypeTransformer() =>
      _instance ??= const DeliveryDisputeReasonTypeTransformer._();

  const DeliveryDisputeReasonTypeTransformer._();

  /// Encodes this enum as a value suitable for JSON.
  String encode(DeliveryDisputeReason data) => data._value;

  /// Returns the instance of [DeliveryDisputeReason] that was successfully decoded
  /// from the passed [data] value on success, null otherwise.
  ///
  /// If [allowNull] is true and the [dynamic value][data] cannot be decoded successfully,
  /// then null is returned. However, if [allowNull] is false and the [dynamic value][data]
  /// cannot be decoded successfully, then an [UnimplementedError] is thrown.
  ///
  /// The [allowNull] is very handy when an API changes and a new enum value is added or removed,
  /// and users are still using an old app with the old code.
  DeliveryDisputeReason? decode(dynamic data, {bool allowNull = true}) {
    if (data is DeliveryDisputeReason) {
      return data;
    }
    if (data != null) {
      switch (data) {
        case r'LINK_BROKEN':
          return DeliveryDisputeReason.LINK_BROKEN;
        case r'NOT_AS_AGREED':
          return DeliveryDisputeReason.NOT_AS_AGREED;
        case r'POST_REMOVED':
          return DeliveryDisputeReason.POST_REMOVED;
        case r'OTHER':
          return DeliveryDisputeReason.OTHER;
        default:
          if (!allowNull) {
            throw ArgumentError('Unknown enum value to decode: $data');
          }
      }
    }
    return null;
  }

  /// The singleton instance of this transformer.
  static DeliveryDisputeReasonTypeTransformer? _instance;
}
