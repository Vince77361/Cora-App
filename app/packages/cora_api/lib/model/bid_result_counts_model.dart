//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class BidResultCountsModel {
  /// Returns a new [BidResultCountsModel] instance.
  BidResultCountsModel({
    required this.accepted,
    required this.declined,
    required this.waiting,
  });

  /// 수락(결제한 것 포함).
  int accepted;

  /// 거절.
  int declined;

  /// 답을 기다리는 것(되돌리기 30초 안의 거절 포함).
  int waiting;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is BidResultCountsModel &&
          other.accepted == accepted &&
          other.declined == declined &&
          other.waiting == waiting;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (accepted.hashCode) + (declined.hashCode) + (waiting.hashCode);

  @override
  String toString() =>
      'BidResultCountsModel[accepted=$accepted, declined=$declined, waiting=$waiting]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'accepted'] = this.accepted;
    json[r'declined'] = this.declined;
    json[r'waiting'] = this.waiting;
    return json;
  }

  /// Returns a new [BidResultCountsModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static BidResultCountsModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'accepted'),
            'Required key "BidResultCountsModel[accepted]" is missing from JSON.');
        assert(json[r'accepted'] != null,
            'Required key "BidResultCountsModel[accepted]" has a null value in JSON.');
        assert(json.containsKey(r'declined'),
            'Required key "BidResultCountsModel[declined]" is missing from JSON.');
        assert(json[r'declined'] != null,
            'Required key "BidResultCountsModel[declined]" has a null value in JSON.');
        assert(json.containsKey(r'waiting'),
            'Required key "BidResultCountsModel[waiting]" is missing from JSON.');
        assert(json[r'waiting'] != null,
            'Required key "BidResultCountsModel[waiting]" has a null value in JSON.');
        return true;
      }());

      return BidResultCountsModel(
        accepted: mapValueOfType<int>(json, r'accepted')!,
        declined: mapValueOfType<int>(json, r'declined')!,
        waiting: mapValueOfType<int>(json, r'waiting')!,
      );
    }
    return null;
  }

  static List<BidResultCountsModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <BidResultCountsModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = BidResultCountsModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, BidResultCountsModel> mapFromJson(dynamic json) {
    final map = <String, BidResultCountsModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = BidResultCountsModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of BidResultCountsModel-objects as value to a dart map
  static Map<String, List<BidResultCountsModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<BidResultCountsModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = BidResultCountsModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'accepted',
    'declined',
    'waiting',
  };
}
