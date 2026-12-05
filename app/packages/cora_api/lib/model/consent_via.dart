//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

/// SIGN_IN_NOTICE(로그인 안내를 첫 동의로 기록) 또는 CONSENT_SCREEN(동의 화면에서 직접 체크).
enum ConsentVia {
  SIGN_IN_NOTICE._(r'SIGN_IN_NOTICE'),
  CONSENT_SCREEN._(r'CONSENT_SCREEN'),
  ;

  /// Instantiate a new enum with the provided value.
  const ConsentVia._(this._value);

  /// The underlying value of this enum member.
  final String _value;

  @override
  String toString() => _value;

  /// Encodes this enum as a value suitable for JSON.
  String toJson() => _value;

  /// Returns the instance of [ConsentVia] that was successfully decoded
  /// from the passed [value] on success, null otherwise.
  static ConsentVia? fromJson(dynamic value) =>
      ConsentViaTypeTransformer().decode(value);

  /// Returns a [List] containing instances of [ConsentVia]
  /// that were successfully decoded from the passed [JSON][json].
  static List<ConsentVia> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <ConsentVia>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = ConsentVia.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }
}

/// Transformation class that can [encode] an instance of [ConsentVia] to String,
/// and [decode] dynamic data back to [ConsentVia].
class ConsentViaTypeTransformer {
  factory ConsentViaTypeTransformer() =>
      _instance ??= const ConsentViaTypeTransformer._();

  const ConsentViaTypeTransformer._();

  /// Encodes this enum as a value suitable for JSON.
  String encode(ConsentVia data) => data._value;

  /// Returns the instance of [ConsentVia] that was successfully decoded
  /// from the passed [data] value on success, null otherwise.
  ///
  /// If [allowNull] is true and the [dynamic value][data] cannot be decoded successfully,
  /// then null is returned. However, if [allowNull] is false and the [dynamic value][data]
  /// cannot be decoded successfully, then an [UnimplementedError] is thrown.
  ///
  /// The [allowNull] is very handy when an API changes and a new enum value is added or removed,
  /// and users are still using an old app with the old code.
  ConsentVia? decode(dynamic data, {bool allowNull = true}) {
    if (data is ConsentVia) {
      return data;
    }
    if (data != null) {
      switch (data) {
        case r'SIGN_IN_NOTICE':
          return ConsentVia.SIGN_IN_NOTICE;
        case r'CONSENT_SCREEN':
          return ConsentVia.CONSENT_SCREEN;
        default:
          if (!allowNull) {
            throw ArgumentError('Unknown enum value to decode: $data');
          }
      }
    }
    return null;
  }

  /// The singleton instance of this transformer.
  static ConsentViaTypeTransformer? _instance;
}
