//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

/// F1: 제안 만들기, F6: 가게에 내 방식으로 제안, KEEP: 보관함에서 관심 보내기(크리에이터가 브랜드에게).
enum NewProposalScreen {
  F1._(r'F1'),
  F6._(r'F6'),
  KEEP._(r'KEEP'),
  ;

  /// Instantiate a new enum with the provided value.
  const NewProposalScreen._(this._value);

  /// The underlying value of this enum member.
  final String _value;

  @override
  String toString() => _value;

  /// Encodes this enum as a value suitable for JSON.
  String toJson() => _value;

  /// Returns the instance of [NewProposalScreen] that was successfully decoded
  /// from the passed [value] on success, null otherwise.
  static NewProposalScreen? fromJson(dynamic value) =>
      NewProposalScreenTypeTransformer().decode(value);

  /// Returns a [List] containing instances of [NewProposalScreen]
  /// that were successfully decoded from the passed [JSON][json].
  static List<NewProposalScreen> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <NewProposalScreen>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = NewProposalScreen.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }
}

/// Transformation class that can [encode] an instance of [NewProposalScreen] to String,
/// and [decode] dynamic data back to [NewProposalScreen].
class NewProposalScreenTypeTransformer {
  factory NewProposalScreenTypeTransformer() =>
      _instance ??= const NewProposalScreenTypeTransformer._();

  const NewProposalScreenTypeTransformer._();

  /// Encodes this enum as a value suitable for JSON.
  String encode(NewProposalScreen data) => data._value;

  /// Returns the instance of [NewProposalScreen] that was successfully decoded
  /// from the passed [data] value on success, null otherwise.
  ///
  /// If [allowNull] is true and the [dynamic value][data] cannot be decoded successfully,
  /// then null is returned. However, if [allowNull] is false and the [dynamic value][data]
  /// cannot be decoded successfully, then an [UnimplementedError] is thrown.
  ///
  /// The [allowNull] is very handy when an API changes and a new enum value is added or removed,
  /// and users are still using an old app with the old code.
  NewProposalScreen? decode(dynamic data, {bool allowNull = true}) {
    if (data is NewProposalScreen) {
      return data;
    }
    if (data != null) {
      switch (data) {
        case r'F1':
          return NewProposalScreen.F1;
        case r'F6':
          return NewProposalScreen.F6;
        case r'KEEP':
          return NewProposalScreen.KEEP;
        default:
          if (!allowNull) {
            throw ArgumentError('Unknown enum value to decode: $data');
          }
      }
    }
    return null;
  }

  /// The singleton instance of this transformer.
  static NewProposalScreenTypeTransformer? _instance;
}
