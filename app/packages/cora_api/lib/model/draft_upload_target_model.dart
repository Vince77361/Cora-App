//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class DraftUploadTargetModel {
  /// Returns a new [DraftUploadTargetModel] instance.
  DraftUploadTargetModel({
    required this.endpoint,
    required this.expiresAt,
    required this.fileId,
    required this.path,
    required this.token,
  });

  /// 이 파일의 이어 올리기(TUS) 생성 주소(서버가 완성한 값). 여기에 POST하고 토큰을 x-signature 헤더로 보낸다.
  String endpoint;

  DateTime expiresAt;

  String fileId;

  /// 비공개 버킷 drafts 안의 경로. 서버가 정한 값이다.
  String path;

  /// 업로드 서명 토큰. 2시간 유효.
  String token;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is DraftUploadTargetModel &&
          other.endpoint == endpoint &&
          other.expiresAt == expiresAt &&
          other.fileId == fileId &&
          other.path == path &&
          other.token == token;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (endpoint.hashCode) +
      (expiresAt.hashCode) +
      (fileId.hashCode) +
      (path.hashCode) +
      (token.hashCode);

  @override
  String toString() =>
      'DraftUploadTargetModel[endpoint=$endpoint, expiresAt=$expiresAt, fileId=$fileId, path=$path, token=$token]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'endpoint'] = this.endpoint;
    json[r'expiresAt'] = this.expiresAt.toUtc().toIso8601String();
    json[r'fileId'] = this.fileId;
    json[r'path'] = this.path;
    json[r'token'] = this.token;
    return json;
  }

  /// Returns a new [DraftUploadTargetModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static DraftUploadTargetModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'endpoint'),
            'Required key "DraftUploadTargetModel[endpoint]" is missing from JSON.');
        assert(json[r'endpoint'] != null,
            'Required key "DraftUploadTargetModel[endpoint]" has a null value in JSON.');
        assert(json.containsKey(r'expiresAt'),
            'Required key "DraftUploadTargetModel[expiresAt]" is missing from JSON.');
        assert(json[r'expiresAt'] != null,
            'Required key "DraftUploadTargetModel[expiresAt]" has a null value in JSON.');
        assert(json.containsKey(r'fileId'),
            'Required key "DraftUploadTargetModel[fileId]" is missing from JSON.');
        assert(json[r'fileId'] != null,
            'Required key "DraftUploadTargetModel[fileId]" has a null value in JSON.');
        assert(json.containsKey(r'path'),
            'Required key "DraftUploadTargetModel[path]" is missing from JSON.');
        assert(json[r'path'] != null,
            'Required key "DraftUploadTargetModel[path]" has a null value in JSON.');
        assert(json.containsKey(r'token'),
            'Required key "DraftUploadTargetModel[token]" is missing from JSON.');
        assert(json[r'token'] != null,
            'Required key "DraftUploadTargetModel[token]" has a null value in JSON.');
        return true;
      }());

      return DraftUploadTargetModel(
        endpoint: mapValueOfType<String>(json, r'endpoint')!,
        expiresAt: mapDateTime(json, r'expiresAt', r'')!,
        fileId: mapValueOfType<String>(json, r'fileId')!,
        path: mapValueOfType<String>(json, r'path')!,
        token: mapValueOfType<String>(json, r'token')!,
      );
    }
    return null;
  }

  static List<DraftUploadTargetModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <DraftUploadTargetModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = DraftUploadTargetModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, DraftUploadTargetModel> mapFromJson(dynamic json) {
    final map = <String, DraftUploadTargetModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = DraftUploadTargetModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of DraftUploadTargetModel-objects as value to a dart map
  static Map<String, List<DraftUploadTargetModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<DraftUploadTargetModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = DraftUploadTargetModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'endpoint',
    'expiresAt',
    'fileId',
    'path',
    'token',
  };
}
