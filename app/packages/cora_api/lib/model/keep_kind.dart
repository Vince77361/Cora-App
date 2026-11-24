//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

/// COMPLETED: 완료한 협업, DROPPED: 무산된 상대.
enum KeepKind {
  COMPLETED._(r'COMPLETED'),
  DROPPED._(r'DROPPED'),
  ;

  /// Instantiate a new enum with the provided value.
  const KeepKind._(this._value);

  /// The underlying value of this enum member.
  final String _value;

  @override
  String toString() => _value;

  /// Encodes this enum as a value suitable for JSON.
  String toJson() => _value;

  /// Returns the instance of [KeepKind] that was successfully decoded
  /// from the passed [value] on success, null otherwise.
  static KeepKind? fromJson(dynamic value) =>
      KeepKindTypeTransformer().decode(value);

  /// Returns a [List] containing instances of [KeepKind]
  /// that were successfully decoded from the passed [JSON][json].
  static List<KeepKind> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <KeepKind>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = KeepKind.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }
}

/// Transformation class that can [encode] an instance of [KeepKind] to String,
/// and [decode] dynamic data back to [KeepKind].
class KeepKindTypeTransformer {
  factory KeepKindTypeTransformer() =>
      _instance ??= const KeepKindTypeTransformer._();

  const KeepKindTypeTransformer._();

  /// Encodes this enum as a value suitable for JSON.
  String encode(KeepKind data) => data._value;

  /// Returns the instance of [KeepKind] that was successfully decoded
  /// from the passed [data] value on success, null otherwise.
  ///
  /// If [allowNull] is true and the [dynamic value][data] cannot be decoded successfully,
  /// then null is returned. However, if [allowNull] is false and the [dynamic value][data]
  /// cannot be decoded successfully, then an [UnimplementedError] is thrown.
  ///
  /// The [allowNull] is very handy when an API changes and a new enum value is added or removed,
  /// and users are still using an old app with the old code.
  KeepKind? decode(dynamic data, {bool allowNull = true}) {
    if (data is KeepKind) {
      return data;
    }
    if (data != null) {
      switch (data) {
        case r'COMPLETED':
          return KeepKind.COMPLETED;
        case r'DROPPED':
          return KeepKind.DROPPED;
        default:
          if (!allowNull) {
            throw ArgumentError('Unknown enum value to decode: $data');
          }
      }
    }
    return null;
  }

  /// The singleton instance of this transformer.
  static KeepKindTypeTransformer? _instance;
}
