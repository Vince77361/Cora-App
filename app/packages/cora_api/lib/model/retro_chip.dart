//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

enum RetroChip {
  FREEDOM._(r'FREEDOM'),
  FAST_FEEDBACK._(r'FAST_FEEDBACK'),
  ACCURATE_INFO._(r'ACCURATE_INFO'),
  PAYMENT_PROMISE._(r'PAYMENT_PROMISE'),
  DELIVERY._(r'DELIVERY'),
  TRIAL_PERIOD._(r'TRIAL_PERIOD'),
  REVISION_COUNT._(r'REVISION_COUNT'),
  CREATOR_RESPONSE_SPEED._(r'CREATOR_RESPONSE_SPEED'),
  QUALITY._(r'QUALITY'),
  ON_SCHEDULE._(r'ON_SCHEDULE'),
  COMMUNICATION._(r'COMMUNICATION'),
  UNDERSTANDING._(r'UNDERSTANDING'),
  SCHEDULE._(r'SCHEDULE'),
  REVISION_PROCESS._(r'REVISION_PROCESS'),
  COMMISSIONER_RESPONSE_SPEED._(r'COMMISSIONER_RESPONSE_SPEED'),
  TERMS._(r'TERMS'),
  ;

  /// Instantiate a new enum with the provided value.
  const RetroChip._(this._value);

  /// The underlying value of this enum member.
  final String _value;

  @override
  String toString() => _value;

  /// Encodes this enum as a value suitable for JSON.
  String toJson() => _value;

  /// Returns the instance of [RetroChip] that was successfully decoded
  /// from the passed [value] on success, null otherwise.
  static RetroChip? fromJson(dynamic value) =>
      RetroChipTypeTransformer().decode(value);

  /// Returns a [List] containing instances of [RetroChip]
  /// that were successfully decoded from the passed [JSON][json].
  static List<RetroChip> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <RetroChip>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = RetroChip.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }
}

/// Transformation class that can [encode] an instance of [RetroChip] to String,
/// and [decode] dynamic data back to [RetroChip].
class RetroChipTypeTransformer {
  factory RetroChipTypeTransformer() =>
      _instance ??= const RetroChipTypeTransformer._();

  const RetroChipTypeTransformer._();

  /// Encodes this enum as a value suitable for JSON.
  String encode(RetroChip data) => data._value;

  /// Returns the instance of [RetroChip] that was successfully decoded
  /// from the passed [data] value on success, null otherwise.
  ///
  /// If [allowNull] is true and the [dynamic value][data] cannot be decoded successfully,
  /// then null is returned. However, if [allowNull] is false and the [dynamic value][data]
  /// cannot be decoded successfully, then an [UnimplementedError] is thrown.
  ///
  /// The [allowNull] is very handy when an API changes and a new enum value is added or removed,
  /// and users are still using an old app with the old code.
  RetroChip? decode(dynamic data, {bool allowNull = true}) {
    if (data is RetroChip) {
      return data;
    }
    if (data != null) {
      switch (data) {
        case r'FREEDOM':
          return RetroChip.FREEDOM;
        case r'FAST_FEEDBACK':
          return RetroChip.FAST_FEEDBACK;
        case r'ACCURATE_INFO':
          return RetroChip.ACCURATE_INFO;
        case r'PAYMENT_PROMISE':
          return RetroChip.PAYMENT_PROMISE;
        case r'DELIVERY':
          return RetroChip.DELIVERY;
        case r'TRIAL_PERIOD':
          return RetroChip.TRIAL_PERIOD;
        case r'REVISION_COUNT':
          return RetroChip.REVISION_COUNT;
        case r'CREATOR_RESPONSE_SPEED':
          return RetroChip.CREATOR_RESPONSE_SPEED;
        case r'QUALITY':
          return RetroChip.QUALITY;
        case r'ON_SCHEDULE':
          return RetroChip.ON_SCHEDULE;
        case r'COMMUNICATION':
          return RetroChip.COMMUNICATION;
        case r'UNDERSTANDING':
          return RetroChip.UNDERSTANDING;
        case r'SCHEDULE':
          return RetroChip.SCHEDULE;
        case r'REVISION_PROCESS':
          return RetroChip.REVISION_PROCESS;
        case r'COMMISSIONER_RESPONSE_SPEED':
          return RetroChip.COMMISSIONER_RESPONSE_SPEED;
        case r'TERMS':
          return RetroChip.TERMS;
        default:
          if (!allowNull) {
            throw ArgumentError('Unknown enum value to decode: $data');
          }
      }
    }
    return null;
  }

  /// The singleton instance of this transformer.
  static RetroChipTypeTransformer? _instance;
}
