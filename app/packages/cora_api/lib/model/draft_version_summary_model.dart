//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class DraftVersionSummaryModel {
  /// Returns a new [DraftVersionSummaryModel] instance.
  DraftVersionSummaryModel({
    required this.approvedAt,
    this.fileCodes = const [],
    required this.id,
    required this.submittedAt,
    required this.version,
  });

  /// 게시 승인 시각. 승인 전이면 null.
  DateTime? approvedAt;

  /// 편 순서대로 파일 번호(예: A12).
  List<String> fileCodes;

  String id;

  DateTime submittedAt;

  int version;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is DraftVersionSummaryModel &&
          other.approvedAt == approvedAt &&
          _deepEquality.equals(other.fileCodes, fileCodes) &&
          other.id == id &&
          other.submittedAt == submittedAt &&
          other.version == version;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (approvedAt == null ? 0 : approvedAt!.hashCode) +
      (fileCodes.hashCode) +
      (id.hashCode) +
      (submittedAt.hashCode) +
      (version.hashCode);

  @override
  String toString() =>
      'DraftVersionSummaryModel[approvedAt=$approvedAt, fileCodes=$fileCodes, id=$id, submittedAt=$submittedAt, version=$version]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    if (this.approvedAt != null) {
      json[r'approvedAt'] = this.approvedAt!.toUtc().toIso8601String();
    } else {
      json[r'approvedAt'] = null;
    }
    json[r'fileCodes'] = this.fileCodes;
    json[r'id'] = this.id;
    json[r'submittedAt'] = this.submittedAt.toUtc().toIso8601String();
    json[r'version'] = this.version;
    return json;
  }

  /// Returns a new [DraftVersionSummaryModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static DraftVersionSummaryModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'approvedAt'),
            'Required key "DraftVersionSummaryModel[approvedAt]" is missing from JSON.');
        assert(json.containsKey(r'fileCodes'),
            'Required key "DraftVersionSummaryModel[fileCodes]" is missing from JSON.');
        assert(json[r'fileCodes'] != null,
            'Required key "DraftVersionSummaryModel[fileCodes]" has a null value in JSON.');
        assert(json.containsKey(r'id'),
            'Required key "DraftVersionSummaryModel[id]" is missing from JSON.');
        assert(json[r'id'] != null,
            'Required key "DraftVersionSummaryModel[id]" has a null value in JSON.');
        assert(json.containsKey(r'submittedAt'),
            'Required key "DraftVersionSummaryModel[submittedAt]" is missing from JSON.');
        assert(json[r'submittedAt'] != null,
            'Required key "DraftVersionSummaryModel[submittedAt]" has a null value in JSON.');
        assert(json.containsKey(r'version'),
            'Required key "DraftVersionSummaryModel[version]" is missing from JSON.');
        assert(json[r'version'] != null,
            'Required key "DraftVersionSummaryModel[version]" has a null value in JSON.');
        return true;
      }());

      return DraftVersionSummaryModel(
        approvedAt: mapDateTime(json, r'approvedAt', r''),
        fileCodes: json[r'fileCodes'] is Iterable
            ? (json[r'fileCodes'] as Iterable)
                .cast<String>()
                .toList(growable: false)
            : const [],
        id: mapValueOfType<String>(json, r'id')!,
        submittedAt: mapDateTime(json, r'submittedAt', r'')!,
        version: mapValueOfType<int>(json, r'version')!,
      );
    }
    return null;
  }

  static List<DraftVersionSummaryModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <DraftVersionSummaryModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = DraftVersionSummaryModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, DraftVersionSummaryModel> mapFromJson(dynamic json) {
    final map = <String, DraftVersionSummaryModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = DraftVersionSummaryModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of DraftVersionSummaryModel-objects as value to a dart map
  static Map<String, List<DraftVersionSummaryModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<DraftVersionSummaryModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = DraftVersionSummaryModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'approvedAt',
    'fileCodes',
    'id',
    'submittedAt',
    'version',
  };
}
