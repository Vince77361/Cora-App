//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class BlogPhotoImportModel {
  /// Returns a new [BlogPhotoImportModel] instance.
  BlogPhotoImportModel({
    this.drafts = const [],
    this.failed = const [],
  });

  /// 복사한 사진의 대표 게시물 초안(source NAVER_BLOG). 저장은 PUT /creators/me/featured-posts.
  List<FeaturedPostDraftModel> drafts;

  List<BlogPhotoImportFailureModel> failed;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is BlogPhotoImportModel &&
          _deepEquality.equals(other.drafts, drafts) &&
          _deepEquality.equals(other.failed, failed);

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (drafts.hashCode) + (failed.hashCode);

  @override
  String toString() => 'BlogPhotoImportModel[drafts=$drafts, failed=$failed]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'drafts'] = this.drafts;
    json[r'failed'] = this.failed;
    return json;
  }

  /// Returns a new [BlogPhotoImportModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static BlogPhotoImportModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'drafts'),
            'Required key "BlogPhotoImportModel[drafts]" is missing from JSON.');
        assert(json[r'drafts'] != null,
            'Required key "BlogPhotoImportModel[drafts]" has a null value in JSON.');
        assert(json.containsKey(r'failed'),
            'Required key "BlogPhotoImportModel[failed]" is missing from JSON.');
        assert(json[r'failed'] != null,
            'Required key "BlogPhotoImportModel[failed]" has a null value in JSON.');
        return true;
      }());

      return BlogPhotoImportModel(
        drafts: FeaturedPostDraftModel.listFromJson(json[r'drafts']),
        failed: BlogPhotoImportFailureModel.listFromJson(json[r'failed']),
      );
    }
    return null;
  }

  static List<BlogPhotoImportModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <BlogPhotoImportModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = BlogPhotoImportModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, BlogPhotoImportModel> mapFromJson(dynamic json) {
    final map = <String, BlogPhotoImportModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = BlogPhotoImportModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of BlogPhotoImportModel-objects as value to a dart map
  static Map<String, List<BlogPhotoImportModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<BlogPhotoImportModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = BlogPhotoImportModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'drafts',
    'failed',
  };
}
