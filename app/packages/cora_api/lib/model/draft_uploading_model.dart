//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class DraftUploadingModel {
  /// Returns a new [DraftUploadingModel] instance.
  DraftUploadingModel({
    required this.createdAt,
    required this.draftId,
    required this.version,
  });

  DateTime createdAt;

  String draftId;

  int version;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is DraftUploadingModel &&
          other.createdAt == createdAt &&
          other.draftId == draftId &&
          other.version == version;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (createdAt.hashCode) + (draftId.hashCode) + (version.hashCode);

  @override
  String toString() =>
      'DraftUploadingModel[createdAt=$createdAt, draftId=$draftId, version=$version]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'createdAt'] = this.createdAt.toUtc().toIso8601String();
    json[r'draftId'] = this.draftId;
    json[r'version'] = this.version;
    return json;
  }

  /// Returns a new [DraftUploadingModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static DraftUploadingModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'createdAt'),
            'Required key "DraftUploadingModel[createdAt]" is missing from JSON.');
        assert(json[r'createdAt'] != null,
            'Required key "DraftUploadingModel[createdAt]" has a null value in JSON.');
        assert(json.containsKey(r'draftId'),
            'Required key "DraftUploadingModel[draftId]" is missing from JSON.');
        assert(json[r'draftId'] != null,
            'Required key "DraftUploadingModel[draftId]" has a null value in JSON.');
        assert(json.containsKey(r'version'),
            'Required key "DraftUploadingModel[version]" is missing from JSON.');
        assert(json[r'version'] != null,
            'Required key "DraftUploadingModel[version]" has a null value in JSON.');
        return true;
      }());

      return DraftUploadingModel(
        createdAt: mapDateTime(json, r'createdAt', r'')!,
        draftId: mapValueOfType<String>(json, r'draftId')!,
        version: mapValueOfType<int>(json, r'version')!,
      );
    }
    return null;
  }

  static List<DraftUploadingModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <DraftUploadingModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = DraftUploadingModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, DraftUploadingModel> mapFromJson(dynamic json) {
    final map = <String, DraftUploadingModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = DraftUploadingModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of DraftUploadingModel-objects as value to a dart map
  static Map<String, List<DraftUploadingModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<DraftUploadingModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = DraftUploadingModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'createdAt',
    'draftId',
    'version',
  };
}
