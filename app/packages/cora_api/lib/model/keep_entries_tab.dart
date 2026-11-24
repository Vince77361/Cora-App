//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

enum KeepEntriesTab {
  all._(r'all'),
  completed._(r'completed'),
  dropped._(r'dropped'),
  ;

  /// Instantiate a new enum with the provided value.
  const KeepEntriesTab._(this._value);

  /// The underlying value of this enum member.
  final String _value;

  @override
  String toString() => _value;

  /// Encodes this enum as a value suitable for JSON.
  String toJson() => _value;

  /// Returns the instance of [KeepEntriesTab] that was successfully decoded
  /// from the passed [value] on success, null otherwise.
  static KeepEntriesTab? fromJson(dynamic value) =>
      KeepEntriesTabTypeTransformer().decode(value);

  /// Returns a [List] containing instances of [KeepEntriesTab]
  /// that were successfully decoded from the passed [JSON][json].
  static List<KeepEntriesTab> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <KeepEntriesTab>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = KeepEntriesTab.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }
}

/// Transformation class that can [encode] an instance of [KeepEntriesTab] to String,
/// and [decode] dynamic data back to [KeepEntriesTab].
class KeepEntriesTabTypeTransformer {
  factory KeepEntriesTabTypeTransformer() =>
      _instance ??= const KeepEntriesTabTypeTransformer._();

  const KeepEntriesTabTypeTransformer._();

  /// Encodes this enum as a value suitable for JSON.
  String encode(KeepEntriesTab data) => data._value;

  /// Returns the instance of [KeepEntriesTab] that was successfully decoded
  /// from the passed [data] value on success, null otherwise.
  ///
  /// If [allowNull] is true and the [dynamic value][data] cannot be decoded successfully,
  /// then null is returned. However, if [allowNull] is false and the [dynamic value][data]
  /// cannot be decoded successfully, then an [UnimplementedError] is thrown.
  ///
  /// The [allowNull] is very handy when an API changes and a new enum value is added or removed,
  /// and users are still using an old app with the old code.
  KeepEntriesTab? decode(dynamic data, {bool allowNull = true}) {
    if (data is KeepEntriesTab) {
      return data;
    }
    if (data != null) {
      switch (data) {
        case r'all':
          return KeepEntriesTab.all;
        case r'completed':
          return KeepEntriesTab.completed;
        case r'dropped':
          return KeepEntriesTab.dropped;
        default:
          if (!allowNull) {
            throw ArgumentError('Unknown enum value to decode: $data');
          }
      }
    }
    return null;
  }

  /// The singleton instance of this transformer.
  static KeepEntriesTabTypeTransformer? _instance;
}
