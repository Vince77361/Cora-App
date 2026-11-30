//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

/// 오퍼의 종류. STANDARD: 보통 오퍼. BID: 빠른 입찰(응답 기한 2일, 새 판본을 받지 않는다).
enum OfferKind {
  STANDARD._(r'STANDARD'),
  BID._(r'BID'),
  ;

  /// Instantiate a new enum with the provided value.
  const OfferKind._(this._value);

  /// The underlying value of this enum member.
  final String _value;

  @override
  String toString() => _value;

  /// Encodes this enum as a value suitable for JSON.
  String toJson() => _value;

  /// Returns the instance of [OfferKind] that was successfully decoded
  /// from the passed [value] on success, null otherwise.
  static OfferKind? fromJson(dynamic value) =>
      OfferKindTypeTransformer().decode(value);

  /// Returns a [List] containing instances of [OfferKind]
  /// that were successfully decoded from the passed [JSON][json].
  static List<OfferKind> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <OfferKind>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = OfferKind.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }
}

/// Transformation class that can [encode] an instance of [OfferKind] to String,
/// and [decode] dynamic data back to [OfferKind].
class OfferKindTypeTransformer {
  factory OfferKindTypeTransformer() =>
      _instance ??= const OfferKindTypeTransformer._();

  const OfferKindTypeTransformer._();

  /// Encodes this enum as a value suitable for JSON.
  String encode(OfferKind data) => data._value;

  /// Returns the instance of [OfferKind] that was successfully decoded
  /// from the passed [data] value on success, null otherwise.
  ///
  /// If [allowNull] is true and the [dynamic value][data] cannot be decoded successfully,
  /// then null is returned. However, if [allowNull] is false and the [dynamic value][data]
  /// cannot be decoded successfully, then an [UnimplementedError] is thrown.
  ///
  /// The [allowNull] is very handy when an API changes and a new enum value is added or removed,
  /// and users are still using an old app with the old code.
  OfferKind? decode(dynamic data, {bool allowNull = true}) {
    if (data is OfferKind) {
      return data;
    }
    if (data != null) {
      switch (data) {
        case r'STANDARD':
          return OfferKind.STANDARD;
        case r'BID':
          return OfferKind.BID;
        default:
          if (!allowNull) {
            throw ArgumentError('Unknown enum value to decode: $data');
          }
      }
    }
    return null;
  }

  /// The singleton instance of this transformer.
  static OfferKindTypeTransformer? _instance;
}
