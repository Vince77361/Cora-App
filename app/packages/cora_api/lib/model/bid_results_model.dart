//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class BidResultsModel {
  /// Returns a new [BidResultsModel] instance.
  BidResultsModel({
    this.bids = const [],
    required this.budget,
    required this.counts,
    required this.used,
    required this.weekStart,
  });

  /// 이번 주에 보낸 입찰, 최근에 보낸 순.
  List<BidResultModel> bids;

  /// 이번 주 예산(원). 아직 정하지 않았으면 null.
  int? budget;

  BidResultCountsModel counts;

  /// 이번 주에 보낸 입찰 가운데 아직 돈이 나갈 수 있는 것의 금액 합(원). GET /bids/budget의 used와 같다.
  int used;

  /// 이번 주가 시작하는 한국 날짜(월요일), YYYY-MM-DD.
  DateTime weekStart;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is BidResultsModel &&
          _deepEquality.equals(other.bids, bids) &&
          other.budget == budget &&
          other.counts == counts &&
          other.used == used &&
          other.weekStart == weekStart;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (bids.hashCode) +
      (budget == null ? 0 : budget!.hashCode) +
      (counts.hashCode) +
      (used.hashCode) +
      (weekStart.hashCode);

  @override
  String toString() =>
      'BidResultsModel[bids=$bids, budget=$budget, counts=$counts, used=$used, weekStart=$weekStart]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'bids'] = this.bids;
    if (this.budget != null) {
      json[r'budget'] = this.budget;
    } else {
      json[r'budget'] = null;
    }
    json[r'counts'] = this.counts;
    json[r'used'] = this.used;
    json[r'weekStart'] = _dateFormatter.format(this.weekStart);
    return json;
  }

  /// Returns a new [BidResultsModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static BidResultsModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'bids'),
            'Required key "BidResultsModel[bids]" is missing from JSON.');
        assert(json[r'bids'] != null,
            'Required key "BidResultsModel[bids]" has a null value in JSON.');
        assert(json.containsKey(r'budget'),
            'Required key "BidResultsModel[budget]" is missing from JSON.');
        assert(json.containsKey(r'counts'),
            'Required key "BidResultsModel[counts]" is missing from JSON.');
        assert(json[r'counts'] != null,
            'Required key "BidResultsModel[counts]" has a null value in JSON.');
        assert(json.containsKey(r'used'),
            'Required key "BidResultsModel[used]" is missing from JSON.');
        assert(json[r'used'] != null,
            'Required key "BidResultsModel[used]" has a null value in JSON.');
        assert(json.containsKey(r'weekStart'),
            'Required key "BidResultsModel[weekStart]" is missing from JSON.');
        assert(json[r'weekStart'] != null,
            'Required key "BidResultsModel[weekStart]" has a null value in JSON.');
        return true;
      }());

      return BidResultsModel(
        bids: BidResultModel.listFromJson(json[r'bids']),
        budget: mapValueOfType<int>(json, r'budget'),
        counts: BidResultCountsModel.fromJson(json[r'counts'])!,
        used: mapValueOfType<int>(json, r'used')!,
        weekStart: mapDateTime(json, r'weekStart', r'')!,
      );
    }
    return null;
  }

  static List<BidResultsModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <BidResultsModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = BidResultsModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, BidResultsModel> mapFromJson(dynamic json) {
    final map = <String, BidResultsModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = BidResultsModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of BidResultsModel-objects as value to a dart map
  static Map<String, List<BidResultsModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<BidResultsModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = BidResultsModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'bids',
    'budget',
    'counts',
    'used',
    'weekStart',
  };
}
