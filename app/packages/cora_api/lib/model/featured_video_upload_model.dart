//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class FeaturedVideoUploadModel {
  /// Returns a new [FeaturedVideoUploadModel] instance.
  FeaturedVideoUploadModel({
    required this.endpoint,
    required this.expiresAt,
    required this.path,
    required this.token,
  });

  /// 이 파일의 이어 올리기(TUS) 생성 주소(서버가 완성한 값). 여기에 POST하고 토큰을 x-signature 헤더로 보낸다.
  String endpoint;

  DateTime expiresAt;

  /// 공개 버킷 portfolio 안의 경로(featured-videos/<내 ID>/<uuid>.mp4). 서버가 정한 값이다. 올린 뒤 대표 게시물 저장 요청의 videoPath에 담는다.
  String path;

  /// 업로드 서명 토큰. 2시간 유효.
  String token;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is FeaturedVideoUploadModel &&
          other.endpoint == endpoint &&
          other.expiresAt == expiresAt &&
          other.path == path &&
          other.token == token;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (endpoint.hashCode) +
      (expiresAt.hashCode) +
      (path.hashCode) +
      (token.hashCode);

  @override
  String toString() =>
      'FeaturedVideoUploadModel[endpoint=$endpoint, expiresAt=$expiresAt, path=$path, token=$token]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'endpoint'] = this.endpoint;
    json[r'expiresAt'] = this.expiresAt.toUtc().toIso8601String();
    json[r'path'] = this.path;
    json[r'token'] = this.token;
    return json;
  }

  /// Returns a new [FeaturedVideoUploadModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static FeaturedVideoUploadModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'endpoint'),
            'Required key "FeaturedVideoUploadModel[endpoint]" is missing from JSON.');
        assert(json[r'endpoint'] != null,
            'Required key "FeaturedVideoUploadModel[endpoint]" has a null value in JSON.');
        assert(json.containsKey(r'expiresAt'),
            'Required key "FeaturedVideoUploadModel[expiresAt]" is missing from JSON.');
        assert(json[r'expiresAt'] != null,
            'Required key "FeaturedVideoUploadModel[expiresAt]" has a null value in JSON.');
        assert(json.containsKey(r'path'),
            'Required key "FeaturedVideoUploadModel[path]" is missing from JSON.');
        assert(json[r'path'] != null,
            'Required key "FeaturedVideoUploadModel[path]" has a null value in JSON.');
        assert(json.containsKey(r'token'),
            'Required key "FeaturedVideoUploadModel[token]" is missing from JSON.');
        assert(json[r'token'] != null,
            'Required key "FeaturedVideoUploadModel[token]" has a null value in JSON.');
        return true;
      }());

      return FeaturedVideoUploadModel(
        endpoint: mapValueOfType<String>(json, r'endpoint')!,
        expiresAt: mapDateTime(json, r'expiresAt', r'')!,
        path: mapValueOfType<String>(json, r'path')!,
        token: mapValueOfType<String>(json, r'token')!,
      );
    }
    return null;
  }

  static List<FeaturedVideoUploadModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <FeaturedVideoUploadModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = FeaturedVideoUploadModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, FeaturedVideoUploadModel> mapFromJson(dynamic json) {
    final map = <String, FeaturedVideoUploadModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = FeaturedVideoUploadModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of FeaturedVideoUploadModel-objects as value to a dart map
  static Map<String, List<FeaturedVideoUploadModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<FeaturedVideoUploadModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = FeaturedVideoUploadModel.listFromJson(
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
    'path',
    'token',
  };
}
