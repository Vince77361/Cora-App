//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

/// consentRequired일 때의 까닭. FIRST는 동의 기록이 하나도 없는 첫 로그인(앱이 화면 없이 기록, 만 14세 확인만 화면), VERSION_CHANGED는 약관·방침 버전이 바뀐 경우(동의 화면). 아니면 null.
enum ConsentReason {
  FIRST._(r'FIRST'),
  VERSION_CHANGED._(r'VERSION_CHANGED'),
  ;

  /// Instantiate a new enum with the provided value.
  const ConsentReason._(this._value);

  /// The underlying value of this enum member.
  final String _value;

  @override
  String toString() => _value;

  /// Encodes this enum as a value suitable for JSON.
  String toJson() => _value;

  /// Returns the instance of [ConsentReason] that was successfully decoded
  /// from the passed [value] on success, null otherwise.
  static ConsentReason? fromJson(dynamic value) =>
      ConsentReasonTypeTransformer().decode(value);

  /// Returns a [List] containing instances of [ConsentReason]
  /// that were successfully decoded from the passed [JSON][json].
  static List<ConsentReason> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <ConsentReason>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = ConsentReason.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }
}

/// Transformation class that can [encode] an instance of [ConsentReason] to String,
/// and [decode] dynamic data back to [ConsentReason].
class ConsentReasonTypeTransformer {
  factory ConsentReasonTypeTransformer() =>
      _instance ??= const ConsentReasonTypeTransformer._();

  const ConsentReasonTypeTransformer._();

  /// Encodes this enum as a value suitable for JSON.
  String encode(ConsentReason data) => data._value;

  /// Returns the instance of [ConsentReason] that was successfully decoded
  /// from the passed [data] value on success, null otherwise.
  ///
  /// If [allowNull] is true and the [dynamic value][data] cannot be decoded successfully,
  /// then null is returned. However, if [allowNull] is false and the [dynamic value][data]
  /// cannot be decoded successfully, then an [UnimplementedError] is thrown.
  ///
  /// The [allowNull] is very handy when an API changes and a new enum value is added or removed,
  /// and users are still using an old app with the old code.
  ConsentReason? decode(dynamic data, {bool allowNull = true}) {
    if (data is ConsentReason) {
      return data;
    }
    if (data != null) {
      switch (data) {
        case r'FIRST':
          return ConsentReason.FIRST;
        case r'VERSION_CHANGED':
          return ConsentReason.VERSION_CHANGED;
        default:
          if (!allowNull) {
            throw ArgumentError('Unknown enum value to decode: $data');
          }
      }
    }
    return null;
  }

  /// The singleton instance of this transformer.
  static ConsentReasonTypeTransformer? _instance;
}
