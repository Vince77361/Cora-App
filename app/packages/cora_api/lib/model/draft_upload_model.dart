//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class DraftUploadModel {
  /// Returns a new [DraftUploadModel] instance.
  DraftUploadModel({
    required this.draftId,
    this.uploads = const [],
    required this.version,
  });

  String draftId;

  /// 파일마다 하나. 편 순서, 편 안의 순서대로다.
  List<DraftUploadTargetModel> uploads;

  /// 초안 판본 번호.
  int version;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is DraftUploadModel &&
          other.draftId == draftId &&
          _deepEquality.equals(other.uploads, uploads) &&
          other.version == version;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (draftId.hashCode) + (uploads.hashCode) + (version.hashCode);

  @override
  String toString() =>
      'DraftUploadModel[draftId=$draftId, uploads=$uploads, version=$version]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'draftId'] = this.draftId;
    json[r'uploads'] = this.uploads;
    json[r'version'] = this.version;
    return json;
  }

  /// Returns a new [DraftUploadModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static DraftUploadModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'draftId'),
            'Required key "DraftUploadModel[draftId]" is missing from JSON.');
        assert(json[r'draftId'] != null,
            'Required key "DraftUploadModel[draftId]" has a null value in JSON.');
        assert(json.containsKey(r'uploads'),
            'Required key "DraftUploadModel[uploads]" is missing from JSON.');
        assert(json[r'uploads'] != null,
            'Required key "DraftUploadModel[uploads]" has a null value in JSON.');
        assert(json.containsKey(r'version'),
            'Required key "DraftUploadModel[version]" is missing from JSON.');
        assert(json[r'version'] != null,
            'Required key "DraftUploadModel[version]" has a null value in JSON.');
        return true;
      }());

      return DraftUploadModel(
        draftId: mapValueOfType<String>(json, r'draftId')!,
        uploads: DraftUploadTargetModel.listFromJson(json[r'uploads']),
        version: mapValueOfType<int>(json, r'version')!,
      );
    }
    return null;
  }

  static List<DraftUploadModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <DraftUploadModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = DraftUploadModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, DraftUploadModel> mapFromJson(dynamic json) {
    final map = <String, DraftUploadModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = DraftUploadModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of DraftUploadModel-objects as value to a dart map
  static Map<String, List<DraftUploadModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<DraftUploadModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = DraftUploadModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'draftId',
    'uploads',
    'version',
  };
}
