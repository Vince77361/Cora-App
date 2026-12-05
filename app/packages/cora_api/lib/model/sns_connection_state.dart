//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

/// NEEDS_RECONNECT면 사용자가 다시 연결해야 한다.
enum SnsConnectionState {
  ACTIVE._(r'ACTIVE'),
  NEEDS_RECONNECT._(r'NEEDS_RECONNECT'),
  ;

  /// Instantiate a new enum with the provided value.
  const SnsConnectionState._(this._value);

  /// The underlying value of this enum member.
  final String _value;

  @override
  String toString() => _value;

  /// Encodes this enum as a value suitable for JSON.
  String toJson() => _value;

  /// Returns the instance of [SnsConnectionState] that was successfully decoded
  /// from the passed [value] on success, null otherwise.
  static SnsConnectionState? fromJson(dynamic value) =>
      SnsConnectionStateTypeTransformer().decode(value);

  /// Returns a [List] containing instances of [SnsConnectionState]
  /// that were successfully decoded from the passed [JSON][json].
  static List<SnsConnectionState> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <SnsConnectionState>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = SnsConnectionState.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }
}

/// Transformation class that can [encode] an instance of [SnsConnectionState] to String,
/// and [decode] dynamic data back to [SnsConnectionState].
class SnsConnectionStateTypeTransformer {
  factory SnsConnectionStateTypeTransformer() =>
      _instance ??= const SnsConnectionStateTypeTransformer._();

  const SnsConnectionStateTypeTransformer._();

  /// Encodes this enum as a value suitable for JSON.
  String encode(SnsConnectionState data) => data._value;

  /// Returns the instance of [SnsConnectionState] that was successfully decoded
  /// from the passed [data] value on success, null otherwise.
  ///
  /// If [allowNull] is true and the [dynamic value][data] cannot be decoded successfully,
  /// then null is returned. However, if [allowNull] is false and the [dynamic value][data]
  /// cannot be decoded successfully, then an [UnimplementedError] is thrown.
  ///
  /// The [allowNull] is very handy when an API changes and a new enum value is added or removed,
  /// and users are still using an old app with the old code.
  SnsConnectionState? decode(dynamic data, {bool allowNull = true}) {
    if (data is SnsConnectionState) {
      return data;
    }
    if (data != null) {
      switch (data) {
        case r'ACTIVE':
          return SnsConnectionState.ACTIVE;
        case r'NEEDS_RECONNECT':
          return SnsConnectionState.NEEDS_RECONNECT;
        default:
          if (!allowNull) {
            throw ArgumentError('Unknown enum value to decode: $data');
          }
      }
    }
    return null;
  }

  /// The singleton instance of this transformer.
  static SnsConnectionStateTypeTransformer? _instance;
}
