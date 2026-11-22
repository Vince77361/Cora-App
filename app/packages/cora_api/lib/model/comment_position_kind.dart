//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

/// 댓글이 가리키는 곳의 종류. 영상은 SECOND, 사진은 IMAGE, 블로그 본문은 BODY.
enum CommentPositionKind {
  SECOND._(r'SECOND'),
  IMAGE._(r'IMAGE'),
  BODY._(r'BODY'),
  ;

  /// Instantiate a new enum with the provided value.
  const CommentPositionKind._(this._value);

  /// The underlying value of this enum member.
  final String _value;

  @override
  String toString() => _value;

  /// Encodes this enum as a value suitable for JSON.
  String toJson() => _value;

  /// Returns the instance of [CommentPositionKind] that was successfully decoded
  /// from the passed [value] on success, null otherwise.
  static CommentPositionKind? fromJson(dynamic value) =>
      CommentPositionKindTypeTransformer().decode(value);

  /// Returns a [List] containing instances of [CommentPositionKind]
  /// that were successfully decoded from the passed [JSON][json].
  static List<CommentPositionKind> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <CommentPositionKind>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = CommentPositionKind.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }
}

/// Transformation class that can [encode] an instance of [CommentPositionKind] to String,
/// and [decode] dynamic data back to [CommentPositionKind].
class CommentPositionKindTypeTransformer {
  factory CommentPositionKindTypeTransformer() =>
      _instance ??= const CommentPositionKindTypeTransformer._();

  const CommentPositionKindTypeTransformer._();

  /// Encodes this enum as a value suitable for JSON.
  String encode(CommentPositionKind data) => data._value;

  /// Returns the instance of [CommentPositionKind] that was successfully decoded
  /// from the passed [data] value on success, null otherwise.
  ///
  /// If [allowNull] is true and the [dynamic value][data] cannot be decoded successfully,
  /// then null is returned. However, if [allowNull] is false and the [dynamic value][data]
  /// cannot be decoded successfully, then an [UnimplementedError] is thrown.
  ///
  /// The [allowNull] is very handy when an API changes and a new enum value is added or removed,
  /// and users are still using an old app with the old code.
  CommentPositionKind? decode(dynamic data, {bool allowNull = true}) {
    if (data is CommentPositionKind) {
      return data;
    }
    if (data != null) {
      switch (data) {
        case r'SECOND':
          return CommentPositionKind.SECOND;
        case r'IMAGE':
          return CommentPositionKind.IMAGE;
        case r'BODY':
          return CommentPositionKind.BODY;
        default:
          if (!allowNull) {
            throw ArgumentError('Unknown enum value to decode: $data');
          }
      }
    }
    return null;
  }

  /// The singleton instance of this transformer.
  static CommentPositionKindTypeTransformer? _instance;
}
