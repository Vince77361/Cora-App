//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class BidBudgetModel {
  /// Returns a new [BidBudgetModel] instance.
  BidBudgetModel({
    required this.amount,
    required this.remaining,
    required this.sentCount,
    required this.used,
    required this.weekStart,
  });

  /// 이번 주 예산(원). 아직 정하지 않았으면 null.
  int? amount;

  /// 남은 예산(원). 예산이 없으면 null.
  int? remaining;

  /// 이번 주에 보낸 입찰의 수(상태와 상관없이).
  int sentCount;

  /// 이번 주에 보낸 입찰 가운데 아직 돈이 나갈 수 있는 것의 금액 합(원). 수수료는 세지 않는다.
  int used;

  /// 이번 주가 시작하는 한국 날짜(월요일), YYYY-MM-DD.
  DateTime weekStart;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is BidBudgetModel &&
          other.amount == amount &&
          other.remaining == remaining &&
          other.sentCount == sentCount &&
          other.used == used &&
          other.weekStart == weekStart;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (amount == null ? 0 : amount!.hashCode) +
      (remaining == null ? 0 : remaining!.hashCode) +
      (sentCount.hashCode) +
      (used.hashCode) +
      (weekStart.hashCode);

  @override
  String toString() =>
      'BidBudgetModel[amount=$amount, remaining=$remaining, sentCount=$sentCount, used=$used, weekStart=$weekStart]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    if (this.amount != null) {
      json[r'amount'] = this.amount;
    } else {
      json[r'amount'] = null;
    }
    if (this.remaining != null) {
      json[r'remaining'] = this.remaining;
    } else {
      json[r'remaining'] = null;
    }
    json[r'sentCount'] = this.sentCount;
    json[r'used'] = this.used;
    json[r'weekStart'] = _dateFormatter.format(this.weekStart);
    return json;
  }

  /// Returns a new [BidBudgetModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static BidBudgetModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'amount'),
            'Required key "BidBudgetModel[amount]" is missing from JSON.');
        assert(json.containsKey(r'remaining'),
            'Required key "BidBudgetModel[remaining]" is missing from JSON.');
        assert(json.containsKey(r'sentCount'),
            'Required key "BidBudgetModel[sentCount]" is missing from JSON.');
        assert(json[r'sentCount'] != null,
            'Required key "BidBudgetModel[sentCount]" has a null value in JSON.');
        assert(json.containsKey(r'used'),
            'Required key "BidBudgetModel[used]" is missing from JSON.');
        assert(json[r'used'] != null,
            'Required key "BidBudgetModel[used]" has a null value in JSON.');
        assert(json.containsKey(r'weekStart'),
            'Required key "BidBudgetModel[weekStart]" is missing from JSON.');
        assert(json[r'weekStart'] != null,
            'Required key "BidBudgetModel[weekStart]" has a null value in JSON.');
        return true;
      }());

      return BidBudgetModel(
        amount: mapValueOfType<int>(json, r'amount'),
        remaining: mapValueOfType<int>(json, r'remaining'),
        sentCount: mapValueOfType<int>(json, r'sentCount')!,
        used: mapValueOfType<int>(json, r'used')!,
        weekStart: mapDateTime(json, r'weekStart', r'')!,
      );
    }
    return null;
  }

  static List<BidBudgetModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <BidBudgetModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = BidBudgetModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, BidBudgetModel> mapFromJson(dynamic json) {
    final map = <String, BidBudgetModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = BidBudgetModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of BidBudgetModel-objects as value to a dart map
  static Map<String, List<BidBudgetModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<BidBudgetModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = BidBudgetModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'amount',
    'remaining',
    'sentCount',
    'used',
    'weekStart',
  };
}
