//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

/// COPYRIGHT 다른 사람의 콘텐츠예요, INAPPROPRIATE_CONTENT 부적절한 콘텐츠예요, SPAM 광고·스팸이에요, OTHER 기타.
enum FeaturedPostReportReason {
  COPYRIGHT._(r'COPYRIGHT'),
  INAPPROPRIATE_CONTENT._(r'INAPPROPRIATE_CONTENT'),
  SPAM._(r'SPAM'),
  OTHER._(r'OTHER'),
  ;

  /// Instantiate a new enum with the provided value.
  const FeaturedPostReportReason._(this._value);

  /// The underlying value of this enum member.
  final String _value;

  @override
  String toString() => _value;

  /// Encodes this enum as a value suitable for JSON.
  String toJson() => _value;

  /// Returns the instance of [FeaturedPostReportReason] that was successfully decoded
  /// from the passed [value] on success, null otherwise.
  static FeaturedPostReportReason? fromJson(dynamic value) =>
      FeaturedPostReportReasonTypeTransformer().decode(value);

  /// Returns a [List] containing instances of [FeaturedPostReportReason]
  /// that were successfully decoded from the passed [JSON][json].
  static List<FeaturedPostReportReason> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <FeaturedPostReportReason>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = FeaturedPostReportReason.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }
}

/// Transformation class that can [encode] an instance of [FeaturedPostReportReason] to String,
/// and [decode] dynamic data back to [FeaturedPostReportReason].
class FeaturedPostReportReasonTypeTransformer {
  factory FeaturedPostReportReasonTypeTransformer() =>
      _instance ??= const FeaturedPostReportReasonTypeTransformer._();

  const FeaturedPostReportReasonTypeTransformer._();

  /// Encodes this enum as a value suitable for JSON.
  String encode(FeaturedPostReportReason data) => data._value;

  /// Returns the instance of [FeaturedPostReportReason] that was successfully decoded
  /// from the passed [data] value on success, null otherwise.
  ///
  /// If [allowNull] is true and the [dynamic value][data] cannot be decoded successfully,
  /// then null is returned. However, if [allowNull] is false and the [dynamic value][data]
  /// cannot be decoded successfully, then an [UnimplementedError] is thrown.
  ///
  /// The [allowNull] is very handy when an API changes and a new enum value is added or removed,
  /// and users are still using an old app with the old code.
  FeaturedPostReportReason? decode(dynamic data, {bool allowNull = true}) {
    if (data is FeaturedPostReportReason) {
      return data;
    }
    if (data != null) {
      switch (data) {
        case r'COPYRIGHT':
          return FeaturedPostReportReason.COPYRIGHT;
        case r'INAPPROPRIATE_CONTENT':
          return FeaturedPostReportReason.INAPPROPRIATE_CONTENT;
        case r'SPAM':
          return FeaturedPostReportReason.SPAM;
        case r'OTHER':
          return FeaturedPostReportReason.OTHER;
        default:
          if (!allowNull) {
            throw ArgumentError('Unknown enum value to decode: $data');
          }
      }
    }
    return null;
  }

  /// The singleton instance of this transformer.
  static FeaturedPostReportReasonTypeTransformer? _instance;
}
