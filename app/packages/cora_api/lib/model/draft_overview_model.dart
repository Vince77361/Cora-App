//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class DraftOverviewModel {
  /// Returns a new [DraftOverviewModel] instance.
  DraftOverviewModel({
    required this.canAllowExtra,
    required this.canUpload,
    required this.exhausted,
    required this.format,
    required this.maxVersions,
    required this.pieces,
    required this.uploading,
    required this.usedVersions,
    this.versions = const [],
  });

  /// 브랜드가 지금 \"수정 한 번 더 허용\"을 할 수 있다.
  bool canAllowExtra;

  /// 크리에이터가 지금 새 판본을 올릴 수 있다(기획 방향 검토 요청 뒤, 승인 전, 방향 수정 요청이 걸려 있지 않고, 허용 수가 남았을 때).
  bool canUpload;

  /// 허용한 판본 수를 다 썼다.
  bool exhausted;

  ContentFormat format;

  /// 올릴 수 있는 판본 수(수정 범위 + 브랜드가 더 허용한 횟수).
  int maxVersions;

  /// 계약한 편 수.
  int pieces;

  /// 올리는 중인 판본. 크리에이터에게만 있고 브랜드에게는 null.
  DraftUploadingModel? uploading;

  /// 제출을 마친 판본 수.
  int usedVersions;

  /// 제출을 마친 판본. 최신이 먼저.
  List<DraftVersionSummaryModel> versions;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is DraftOverviewModel &&
          other.canAllowExtra == canAllowExtra &&
          other.canUpload == canUpload &&
          other.exhausted == exhausted &&
          other.format == format &&
          other.maxVersions == maxVersions &&
          other.pieces == pieces &&
          other.uploading == uploading &&
          other.usedVersions == usedVersions &&
          _deepEquality.equals(other.versions, versions);

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (canAllowExtra.hashCode) +
      (canUpload.hashCode) +
      (exhausted.hashCode) +
      (format.hashCode) +
      (maxVersions.hashCode) +
      (pieces.hashCode) +
      (uploading == null ? 0 : uploading!.hashCode) +
      (usedVersions.hashCode) +
      (versions.hashCode);

  @override
  String toString() =>
      'DraftOverviewModel[canAllowExtra=$canAllowExtra, canUpload=$canUpload, exhausted=$exhausted, format=$format, maxVersions=$maxVersions, pieces=$pieces, uploading=$uploading, usedVersions=$usedVersions, versions=$versions]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'canAllowExtra'] = this.canAllowExtra;
    json[r'canUpload'] = this.canUpload;
    json[r'exhausted'] = this.exhausted;
    json[r'format'] = this.format;
    json[r'maxVersions'] = this.maxVersions;
    json[r'pieces'] = this.pieces;
    if (this.uploading != null) {
      json[r'uploading'] = this.uploading;
    } else {
      json[r'uploading'] = null;
    }
    json[r'usedVersions'] = this.usedVersions;
    json[r'versions'] = this.versions;
    return json;
  }

  /// Returns a new [DraftOverviewModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static DraftOverviewModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'canAllowExtra'),
            'Required key "DraftOverviewModel[canAllowExtra]" is missing from JSON.');
        assert(json[r'canAllowExtra'] != null,
            'Required key "DraftOverviewModel[canAllowExtra]" has a null value in JSON.');
        assert(json.containsKey(r'canUpload'),
            'Required key "DraftOverviewModel[canUpload]" is missing from JSON.');
        assert(json[r'canUpload'] != null,
            'Required key "DraftOverviewModel[canUpload]" has a null value in JSON.');
        assert(json.containsKey(r'exhausted'),
            'Required key "DraftOverviewModel[exhausted]" is missing from JSON.');
        assert(json[r'exhausted'] != null,
            'Required key "DraftOverviewModel[exhausted]" has a null value in JSON.');
        assert(json.containsKey(r'format'),
            'Required key "DraftOverviewModel[format]" is missing from JSON.');
        assert(json[r'format'] != null,
            'Required key "DraftOverviewModel[format]" has a null value in JSON.');
        assert(json.containsKey(r'maxVersions'),
            'Required key "DraftOverviewModel[maxVersions]" is missing from JSON.');
        assert(json[r'maxVersions'] != null,
            'Required key "DraftOverviewModel[maxVersions]" has a null value in JSON.');
        assert(json.containsKey(r'pieces'),
            'Required key "DraftOverviewModel[pieces]" is missing from JSON.');
        assert(json[r'pieces'] != null,
            'Required key "DraftOverviewModel[pieces]" has a null value in JSON.');
        assert(json.containsKey(r'uploading'),
            'Required key "DraftOverviewModel[uploading]" is missing from JSON.');
        assert(json.containsKey(r'usedVersions'),
            'Required key "DraftOverviewModel[usedVersions]" is missing from JSON.');
        assert(json[r'usedVersions'] != null,
            'Required key "DraftOverviewModel[usedVersions]" has a null value in JSON.');
        assert(json.containsKey(r'versions'),
            'Required key "DraftOverviewModel[versions]" is missing from JSON.');
        assert(json[r'versions'] != null,
            'Required key "DraftOverviewModel[versions]" has a null value in JSON.');
        return true;
      }());

      return DraftOverviewModel(
        canAllowExtra: mapValueOfType<bool>(json, r'canAllowExtra')!,
        canUpload: mapValueOfType<bool>(json, r'canUpload')!,
        exhausted: mapValueOfType<bool>(json, r'exhausted')!,
        format: ContentFormat.fromJson(json[r'format'])!,
        maxVersions: mapValueOfType<int>(json, r'maxVersions')!,
        pieces: mapValueOfType<int>(json, r'pieces')!,
        uploading: DraftUploadingModel.fromJson(json[r'uploading']),
        usedVersions: mapValueOfType<int>(json, r'usedVersions')!,
        versions: DraftVersionSummaryModel.listFromJson(json[r'versions']),
      );
    }
    return null;
  }

  static List<DraftOverviewModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <DraftOverviewModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = DraftOverviewModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, DraftOverviewModel> mapFromJson(dynamic json) {
    final map = <String, DraftOverviewModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = DraftOverviewModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of DraftOverviewModel-objects as value to a dart map
  static Map<String, List<DraftOverviewModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<DraftOverviewModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = DraftOverviewModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'canAllowExtra',
    'canUpload',
    'exhausted',
    'format',
    'maxVersions',
    'pieces',
    'uploading',
    'usedVersions',
    'versions',
  };
}
