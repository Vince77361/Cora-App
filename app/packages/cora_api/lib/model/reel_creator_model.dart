//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class ReelCreatorModel {
  /// Returns a new [ReelCreatorModel] instance.
  ReelCreatorModel({
    required this.creatorId,
    required this.displayName,
    required this.followers,
    required this.photoUrl,
  });

  String creatorId;

  String displayName;

  /// 연결된 인스타그램 계정의 팔로워 수. 연결이 없으면 null.
  int? followers;

  String? photoUrl;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ReelCreatorModel &&
          other.creatorId == creatorId &&
          other.displayName == displayName &&
          other.followers == followers &&
          other.photoUrl == photoUrl;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (creatorId.hashCode) +
      (displayName.hashCode) +
      (followers == null ? 0 : followers!.hashCode) +
      (photoUrl == null ? 0 : photoUrl!.hashCode);

  @override
  String toString() =>
      'ReelCreatorModel[creatorId=$creatorId, displayName=$displayName, followers=$followers, photoUrl=$photoUrl]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'creatorId'] = this.creatorId;
    json[r'displayName'] = this.displayName;
    if (this.followers != null) {
      json[r'followers'] = this.followers;
    } else {
      json[r'followers'] = null;
    }
    if (this.photoUrl != null) {
      json[r'photoUrl'] = this.photoUrl;
    } else {
      json[r'photoUrl'] = null;
    }
    return json;
  }

  /// Returns a new [ReelCreatorModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static ReelCreatorModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'creatorId'),
            'Required key "ReelCreatorModel[creatorId]" is missing from JSON.');
        assert(json[r'creatorId'] != null,
            'Required key "ReelCreatorModel[creatorId]" has a null value in JSON.');
        assert(json.containsKey(r'displayName'),
            'Required key "ReelCreatorModel[displayName]" is missing from JSON.');
        assert(json[r'displayName'] != null,
            'Required key "ReelCreatorModel[displayName]" has a null value in JSON.');
        assert(json.containsKey(r'followers'),
            'Required key "ReelCreatorModel[followers]" is missing from JSON.');
        assert(json.containsKey(r'photoUrl'),
            'Required key "ReelCreatorModel[photoUrl]" is missing from JSON.');
        return true;
      }());

      return ReelCreatorModel(
        creatorId: mapValueOfType<String>(json, r'creatorId')!,
        displayName: mapValueOfType<String>(json, r'displayName')!,
        followers: mapValueOfType<int>(json, r'followers'),
        photoUrl: mapValueOfType<String>(json, r'photoUrl'),
      );
    }
    return null;
  }

  static List<ReelCreatorModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <ReelCreatorModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = ReelCreatorModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, ReelCreatorModel> mapFromJson(dynamic json) {
    final map = <String, ReelCreatorModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = ReelCreatorModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of ReelCreatorModel-objects as value to a dart map
  static Map<String, List<ReelCreatorModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<ReelCreatorModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = ReelCreatorModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'creatorId',
    'displayName',
    'followers',
    'photoUrl',
  };
}
