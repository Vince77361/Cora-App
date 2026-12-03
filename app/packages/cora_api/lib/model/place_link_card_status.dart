//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

enum PlaceLinkCardStatus {
  PENDING._(r'PENDING'),
  LINKED._(r'LINKED'),
  REJECTED._(r'REJECTED'),
  ;

  /// Instantiate a new enum with the provided value.
  const PlaceLinkCardStatus._(this._value);

  /// The underlying value of this enum member.
  final String _value;

  @override
  String toString() => _value;

  /// Encodes this enum as a value suitable for JSON.
  String toJson() => _value;

  /// Returns the instance of [PlaceLinkCardStatus] that was successfully decoded
  /// from the passed [value] on success, null otherwise.
  static PlaceLinkCardStatus? fromJson(dynamic value) =>
      PlaceLinkCardStatusTypeTransformer().decode(value);

  /// Returns a [List] containing instances of [PlaceLinkCardStatus]
  /// that were successfully decoded from the passed [JSON][json].
  static List<PlaceLinkCardStatus> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <PlaceLinkCardStatus>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = PlaceLinkCardStatus.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }
}

/// Transformation class that can [encode] an instance of [PlaceLinkCardStatus] to String,
/// and [decode] dynamic data back to [PlaceLinkCardStatus].
class PlaceLinkCardStatusTypeTransformer {
  factory PlaceLinkCardStatusTypeTransformer() =>
      _instance ??= const PlaceLinkCardStatusTypeTransformer._();

  const PlaceLinkCardStatusTypeTransformer._();

  /// Encodes this enum as a value suitable for JSON.
  String encode(PlaceLinkCardStatus data) => data._value;

  /// Returns the instance of [PlaceLinkCardStatus] that was successfully decoded
  /// from the passed [data] value on success, null otherwise.
  ///
  /// If [allowNull] is true and the [dynamic value][data] cannot be decoded successfully,
  /// then null is returned. However, if [allowNull] is false and the [dynamic value][data]
  /// cannot be decoded successfully, then an [UnimplementedError] is thrown.
  ///
  /// The [allowNull] is very handy when an API changes and a new enum value is added or removed,
  /// and users are still using an old app with the old code.
  PlaceLinkCardStatus? decode(dynamic data, {bool allowNull = true}) {
    if (data is PlaceLinkCardStatus) {
      return data;
    }
    if (data != null) {
      switch (data) {
        case r'PENDING':
          return PlaceLinkCardStatus.PENDING;
        case r'LINKED':
          return PlaceLinkCardStatus.LINKED;
        case r'REJECTED':
          return PlaceLinkCardStatus.REJECTED;
        default:
          if (!allowNull) {
            throw ArgumentError('Unknown enum value to decode: $data');
          }
      }
    }
    return null;
  }

  /// The singleton instance of this transformer.
  static PlaceLinkCardStatusTypeTransformer? _instance;
}
