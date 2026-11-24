//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

/// 무산 사유. 그만둔 본인의 줄에만 고른 사유가 있고 상대의 줄은 ENDED_BY_OTHER다. 완료한 협업이면 null.
enum KeepDropReason {
  SCHEDULE._(r'SCHEDULE'),
  BUDGET._(r'BUDGET'),
  DIRECTION._(r'DIRECTION'),
  OTHER._(r'OTHER'),
  ENDED_BY_OTHER._(r'ENDED_BY_OTHER'),
  CANCELLED_IN_PROGRESS._(r'CANCELLED_IN_PROGRESS'),
  MISSED_DEADLINE._(r'MISSED_DEADLINE'),
  HALTED_REFUND._(r'HALTED_REFUND'),
  ;

  /// Instantiate a new enum with the provided value.
  const KeepDropReason._(this._value);

  /// The underlying value of this enum member.
  final String _value;

  @override
  String toString() => _value;

  /// Encodes this enum as a value suitable for JSON.
  String toJson() => _value;

  /// Returns the instance of [KeepDropReason] that was successfully decoded
  /// from the passed [value] on success, null otherwise.
  static KeepDropReason? fromJson(dynamic value) =>
      KeepDropReasonTypeTransformer().decode(value);

  /// Returns a [List] containing instances of [KeepDropReason]
  /// that were successfully decoded from the passed [JSON][json].
  static List<KeepDropReason> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <KeepDropReason>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = KeepDropReason.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }
}

/// Transformation class that can [encode] an instance of [KeepDropReason] to String,
/// and [decode] dynamic data back to [KeepDropReason].
class KeepDropReasonTypeTransformer {
  factory KeepDropReasonTypeTransformer() =>
      _instance ??= const KeepDropReasonTypeTransformer._();

  const KeepDropReasonTypeTransformer._();

  /// Encodes this enum as a value suitable for JSON.
  String encode(KeepDropReason data) => data._value;

  /// Returns the instance of [KeepDropReason] that was successfully decoded
  /// from the passed [data] value on success, null otherwise.
  ///
  /// If [allowNull] is true and the [dynamic value][data] cannot be decoded successfully,
  /// then null is returned. However, if [allowNull] is false and the [dynamic value][data]
  /// cannot be decoded successfully, then an [UnimplementedError] is thrown.
  ///
  /// The [allowNull] is very handy when an API changes and a new enum value is added or removed,
  /// and users are still using an old app with the old code.
  KeepDropReason? decode(dynamic data, {bool allowNull = true}) {
    if (data is KeepDropReason) {
      return data;
    }
    if (data != null) {
      switch (data) {
        case r'SCHEDULE':
          return KeepDropReason.SCHEDULE;
        case r'BUDGET':
          return KeepDropReason.BUDGET;
        case r'DIRECTION':
          return KeepDropReason.DIRECTION;
        case r'OTHER':
          return KeepDropReason.OTHER;
        case r'ENDED_BY_OTHER':
          return KeepDropReason.ENDED_BY_OTHER;
        case r'CANCELLED_IN_PROGRESS':
          return KeepDropReason.CANCELLED_IN_PROGRESS;
        case r'MISSED_DEADLINE':
          return KeepDropReason.MISSED_DEADLINE;
        case r'HALTED_REFUND':
          return KeepDropReason.HALTED_REFUND;
        default:
          if (!allowNull) {
            throw ArgumentError('Unknown enum value to decode: $data');
          }
      }
    }
    return null;
  }

  /// The singleton instance of this transformer.
  static KeepDropReasonTypeTransformer? _instance;
}
