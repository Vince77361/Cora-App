//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class BlogPhotoPickDto {
  /// Returns a new [BlogPhotoPickDto] instance.
  BlogPhotoPickDto({
    required this.imageUrl,
    required this.postLink,
  });

  /// 목록이 준 사진 주소.
  String imageUrl;

  /// 목록이 준 글 주소.
  String postLink;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is BlogPhotoPickDto &&
          other.imageUrl == imageUrl &&
          other.postLink == postLink;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (imageUrl.hashCode) + (postLink.hashCode);

  @override
  String toString() =>
      'BlogPhotoPickDto[imageUrl=$imageUrl, postLink=$postLink]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'imageUrl'] = this.imageUrl;
    json[r'postLink'] = this.postLink;
    return json;
  }

  /// Returns a new [BlogPhotoPickDto] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static BlogPhotoPickDto? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'imageUrl'),
            'Required key "BlogPhotoPickDto[imageUrl]" is missing from JSON.');
        assert(json[r'imageUrl'] != null,
            'Required key "BlogPhotoPickDto[imageUrl]" has a null value in JSON.');
        assert(json.containsKey(r'postLink'),
            'Required key "BlogPhotoPickDto[postLink]" is missing from JSON.');
        assert(json[r'postLink'] != null,
            'Required key "BlogPhotoPickDto[postLink]" has a null value in JSON.');
        return true;
      }());

      return BlogPhotoPickDto(
        imageUrl: mapValueOfType<String>(json, r'imageUrl')!,
        postLink: mapValueOfType<String>(json, r'postLink')!,
      );
    }
    return null;
  }

  static List<BlogPhotoPickDto> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <BlogPhotoPickDto>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = BlogPhotoPickDto.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, BlogPhotoPickDto> mapFromJson(dynamic json) {
    final map = <String, BlogPhotoPickDto>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = BlogPhotoPickDto.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of BlogPhotoPickDto-objects as value to a dart map
  static Map<String, List<BlogPhotoPickDto>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<BlogPhotoPickDto>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = BlogPhotoPickDto.listFromJson(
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
    'postLink',
  };
}
