//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class BlogPhotoImportFailureModel {
  /// Returns a new [BlogPhotoImportFailureModel] instance.
  BlogPhotoImportFailureModel({
    required this.imageUrl,
  });

  /// 받지 못한 사진 주소(요청에 보낸 값 그대로).
  String imageUrl;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is BlogPhotoImportFailureModel && other.imageUrl == imageUrl;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (imageUrl.hashCode);

  @override
  String toString() => 'BlogPhotoImportFailureModel[imageUrl=$imageUrl]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'imageUrl'] = this.imageUrl;
    return json;
  }

  /// Returns a new [BlogPhotoImportFailureModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static BlogPhotoImportFailureModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'imageUrl'),
            'Required key "BlogPhotoImportFailureModel[imageUrl]" is missing from JSON.');
        assert(json[r'imageUrl'] != null,
            'Required key "BlogPhotoImportFailureModel[imageUrl]" has a null value in JSON.');
        return true;
      }());

      return BlogPhotoImportFailureModel(
        imageUrl: mapValueOfType<String>(json, r'imageUrl')!,
      );
    }
    return null;
  }

  static List<BlogPhotoImportFailureModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <BlogPhotoImportFailureModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = BlogPhotoImportFailureModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, BlogPhotoImportFailureModel> mapFromJson(dynamic json) {
    final map = <String, BlogPhotoImportFailureModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = BlogPhotoImportFailureModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of BlogPhotoImportFailureModel-objects as value to a dart map
  static Map<String, List<BlogPhotoImportFailureModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<BlogPhotoImportFailureModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = BlogPhotoImportFailureModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'imageUrl',
  };
}
