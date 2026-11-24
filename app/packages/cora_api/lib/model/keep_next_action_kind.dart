//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

/// SEND_OFFER: 사장님이 오퍼 보내기, LIKE_CREATOR: 브랜드가 관심 보내기, APPLY_STORE: 크리에이터가 가게에 지원하기, LIKE_CAMPAIGN: 크리에이터가 브랜드의 진행 중인 캠페인에 관심 보내기.
enum KeepNextActionKind {
  SEND_OFFER._(r'SEND_OFFER'),
  LIKE_CREATOR._(r'LIKE_CREATOR'),
  APPLY_STORE._(r'APPLY_STORE'),
  LIKE_CAMPAIGN._(r'LIKE_CAMPAIGN'),
  ;

  /// Instantiate a new enum with the provided value.
  const KeepNextActionKind._(this._value);

  /// The underlying value of this enum member.
  final String _value;

  @override
  String toString() => _value;

  /// Encodes this enum as a value suitable for JSON.
  String toJson() => _value;

  /// Returns the instance of [KeepNextActionKind] that was successfully decoded
  /// from the passed [value] on success, null otherwise.
  static KeepNextActionKind? fromJson(dynamic value) =>
      KeepNextActionKindTypeTransformer().decode(value);

  /// Returns a [List] containing instances of [KeepNextActionKind]
  /// that were successfully decoded from the passed [JSON][json].
  static List<KeepNextActionKind> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <KeepNextActionKind>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = KeepNextActionKind.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }
}

/// Transformation class that can [encode] an instance of [KeepNextActionKind] to String,
/// and [decode] dynamic data back to [KeepNextActionKind].
class KeepNextActionKindTypeTransformer {
  factory KeepNextActionKindTypeTransformer() =>
      _instance ??= const KeepNextActionKindTypeTransformer._();

  const KeepNextActionKindTypeTransformer._();

  /// Encodes this enum as a value suitable for JSON.
  String encode(KeepNextActionKind data) => data._value;

  /// Returns the instance of [KeepNextActionKind] that was successfully decoded
  /// from the passed [data] value on success, null otherwise.
  ///
  /// If [allowNull] is true and the [dynamic value][data] cannot be decoded successfully,
  /// then null is returned. However, if [allowNull] is false and the [dynamic value][data]
  /// cannot be decoded successfully, then an [UnimplementedError] is thrown.
  ///
  /// The [allowNull] is very handy when an API changes and a new enum value is added or removed,
  /// and users are still using an old app with the old code.
  KeepNextActionKind? decode(dynamic data, {bool allowNull = true}) {
    if (data is KeepNextActionKind) {
      return data;
    }
    if (data != null) {
      switch (data) {
        case r'SEND_OFFER':
          return KeepNextActionKind.SEND_OFFER;
        case r'LIKE_CREATOR':
          return KeepNextActionKind.LIKE_CREATOR;
        case r'APPLY_STORE':
          return KeepNextActionKind.APPLY_STORE;
        case r'LIKE_CAMPAIGN':
          return KeepNextActionKind.LIKE_CAMPAIGN;
        default:
          if (!allowNull) {
            throw ArgumentError('Unknown enum value to decode: $data');
          }
      }
    }
    return null;
  }

  /// The singleton instance of this transformer.
  static KeepNextActionKindTypeTransformer? _instance;
}
