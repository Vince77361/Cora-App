//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class BlogPostCandidateModel {
  /// Returns a new [BlogPostCandidateModel] instance.
  BlogPostCandidateModel({
    this.imageUrls = const [],
    required this.link,
    required this.publishedAt,
    required this.title,
  });

  /// 글 본문 속 사진 주소(네이버 블로그 사진 호스트만, 최대 10장). 미리 보기는 앱이 이 주소를 직접 연다. 사진이 없으면 빈 목록.
  List<String> imageUrls;

  /// 글 주소(`https://blog.naver.com/{아이디}/{글 번호}`). 가져오기 요청에 그대로 보낸다.
  String link;

  /// 발행 시각. RSS에 없거나 읽을 수 없으면 null.
  DateTime? publishedAt;

  /// 글 제목.
  String title;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is BlogPostCandidateModel &&
          _deepEquality.equals(other.imageUrls, imageUrls) &&
          other.link == link &&
          other.publishedAt == publishedAt &&
          other.title == title;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (imageUrls.hashCode) +
      (link.hashCode) +
      (publishedAt == null ? 0 : publishedAt!.hashCode) +
      (title.hashCode);

  @override
  String toString() =>
      'BlogPostCandidateModel[imageUrls=$imageUrls, link=$link, publishedAt=$publishedAt, title=$title]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'imageUrls'] = this.imageUrls;
    json[r'link'] = this.link;
    if (this.publishedAt != null) {
      json[r'publishedAt'] = this.publishedAt!.toUtc().toIso8601String();
    } else {
      json[r'publishedAt'] = null;
    }
    json[r'title'] = this.title;
    return json;
  }

  /// Returns a new [BlogPostCandidateModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static BlogPostCandidateModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'imageUrls'),
            'Required key "BlogPostCandidateModel[imageUrls]" is missing from JSON.');
        assert(json[r'imageUrls'] != null,
            'Required key "BlogPostCandidateModel[imageUrls]" has a null value in JSON.');
        assert(json.containsKey(r'link'),
            'Required key "BlogPostCandidateModel[link]" is missing from JSON.');
        assert(json[r'link'] != null,
            'Required key "BlogPostCandidateModel[link]" has a null value in JSON.');
        assert(json.containsKey(r'publishedAt'),
            'Required key "BlogPostCandidateModel[publishedAt]" is missing from JSON.');
        assert(json.containsKey(r'title'),
            'Required key "BlogPostCandidateModel[title]" is missing from JSON.');
        assert(json[r'title'] != null,
            'Required key "BlogPostCandidateModel[title]" has a null value in JSON.');
        return true;
      }());

      return BlogPostCandidateModel(
        imageUrls: json[r'imageUrls'] is Iterable
            ? (json[r'imageUrls'] as Iterable)
                .cast<String>()
                .toList(growable: false)
            : const [],
        link: mapValueOfType<String>(json, r'link')!,
        publishedAt: mapDateTime(json, r'publishedAt', r''),
        title: mapValueOfType<String>(json, r'title')!,
      );
    }
    return null;
  }

  static List<BlogPostCandidateModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <BlogPostCandidateModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = BlogPostCandidateModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, BlogPostCandidateModel> mapFromJson(dynamic json) {
    final map = <String, BlogPostCandidateModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = BlogPostCandidateModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of BlogPostCandidateModel-objects as value to a dart map
  static Map<String, List<BlogPostCandidateModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<BlogPostCandidateModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = BlogPostCandidateModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'imageUrls',
    'link',
    'publishedAt',
    'title',
  };
}
