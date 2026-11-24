//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class KeepNextActionModel {
  /// Returns a new [KeepNextActionModel] instance.
  KeepNextActionModel({
    required this.kind,
    required this.targetId,
  });

  /// SEND_OFFER: 사장님이 오퍼 보내기, LIKE_CREATOR: 브랜드가 관심 보내기, APPLY_STORE: 크리에이터가 가게에 지원하기, LIKE_CAMPAIGN: 크리에이터가 브랜드의 진행 중인 캠페인에 관심 보내기.
  KeepNextActionKind kind;

  /// SEND_OFFER·LIKE_CREATOR는 크리에이터, APPLY_STORE는 가게, LIKE_CAMPAIGN은 캠페인의 id.
  String targetId;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is KeepNextActionModel &&
          other.kind == kind &&
          other.targetId == targetId;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (kind.hashCode) + (targetId.hashCode);

  @override
  String toString() => 'KeepNextActionModel[kind=$kind, targetId=$targetId]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'kind'] = this.kind;
    json[r'targetId'] = this.targetId;
    return json;
  }

  /// Returns a new [KeepNextActionModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static KeepNextActionModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'kind'),
            'Required key "KeepNextActionModel[kind]" is missing from JSON.');
        assert(json[r'kind'] != null,
            'Required key "KeepNextActionModel[kind]" has a null value in JSON.');
        assert(json.containsKey(r'targetId'),
            'Required key "KeepNextActionModel[targetId]" is missing from JSON.');
        assert(json[r'targetId'] != null,
            'Required key "KeepNextActionModel[targetId]" has a null value in JSON.');
        return true;
      }());

      return KeepNextActionModel(
        kind: KeepNextActionKind.fromJson(json[r'kind'])!,
        targetId: mapValueOfType<String>(json, r'targetId')!,
      );
    }
    return null;
  }

  static List<KeepNextActionModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <KeepNextActionModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = KeepNextActionModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, KeepNextActionModel> mapFromJson(dynamic json) {
    final map = <String, KeepNextActionModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = KeepNextActionModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of KeepNextActionModel-objects as value to a dart map
  static Map<String, List<KeepNextActionModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<KeepNextActionModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = KeepNextActionModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'kind',
    'targetId',
  };
}
