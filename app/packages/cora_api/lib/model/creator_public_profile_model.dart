//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class CreatorPublicProfileModel {
  /// Returns a new [CreatorPublicProfileModel] instance.
  CreatorPublicProfileModel({
    required this.bio,
    required this.blogUrl,
    required this.contentFocus,
    required this.creatorId,
    required this.displayName,
    required this.followers,
    required this.instagramHandle,
    required this.nationwide,
    required this.photoUrl,
    this.posts = const [],
    required this.regionSido,
    required this.regionSigungu,
    this.tags = const [],
  });

  String? bio;

  /// 네이버 블로그 바로가기. 서버가 블로그 아이디로 만든 https://m.blog.naver.com/{아이디}, 없으면 null.
  String? blogUrl;

  /// 콘텐츠 분야(크리에이터가 쓴 글).
  String? contentFocus;

  String creatorId;

  String displayName;

  /// 연결한 인스타그램 계정의 팔로워 수(카드와 같은 값). 없으면 null.
  int? followers;

  /// 인스타그램 아이디(카드와 같은 값).
  String? instagramHandle;

  /// 지역 상관없음. true면 시·도·구·군은 null.
  bool nationwide;

  /// 프로필 사진. 없으면 null.
  String? photoUrl;

  /// 대표 게시물(0~3개, 차례대로).
  List<FeaturedPostModel> posts;

  String? regionSido;

  String? regionSigungu;

  /// 협업 원칙의 꼬리표(카드와 같다). 협업 원칙이 없으면 빈 목록.
  List<String> tags;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CreatorPublicProfileModel &&
          other.bio == bio &&
          other.blogUrl == blogUrl &&
          other.contentFocus == contentFocus &&
          other.creatorId == creatorId &&
          other.displayName == displayName &&
          other.followers == followers &&
          other.instagramHandle == instagramHandle &&
          other.nationwide == nationwide &&
          other.photoUrl == photoUrl &&
          _deepEquality.equals(other.posts, posts) &&
          other.regionSido == regionSido &&
          other.regionSigungu == regionSigungu &&
          _deepEquality.equals(other.tags, tags);

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (bio == null ? 0 : bio!.hashCode) +
      (blogUrl == null ? 0 : blogUrl!.hashCode) +
      (contentFocus == null ? 0 : contentFocus!.hashCode) +
      (creatorId.hashCode) +
      (displayName.hashCode) +
      (followers == null ? 0 : followers!.hashCode) +
      (instagramHandle == null ? 0 : instagramHandle!.hashCode) +
      (nationwide.hashCode) +
      (photoUrl == null ? 0 : photoUrl!.hashCode) +
      (posts.hashCode) +
      (regionSido == null ? 0 : regionSido!.hashCode) +
      (regionSigungu == null ? 0 : regionSigungu!.hashCode) +
      (tags.hashCode);

  @override
  String toString() =>
      'CreatorPublicProfileModel[bio=$bio, blogUrl=$blogUrl, contentFocus=$contentFocus, creatorId=$creatorId, displayName=$displayName, followers=$followers, instagramHandle=$instagramHandle, nationwide=$nationwide, photoUrl=$photoUrl, posts=$posts, regionSido=$regionSido, regionSigungu=$regionSigungu, tags=$tags]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    if (this.bio != null) {
      json[r'bio'] = this.bio;
    } else {
      json[r'bio'] = null;
    }
    if (this.blogUrl != null) {
      json[r'blogUrl'] = this.blogUrl;
    } else {
      json[r'blogUrl'] = null;
    }
    if (this.contentFocus != null) {
      json[r'contentFocus'] = this.contentFocus;
    } else {
      json[r'contentFocus'] = null;
    }
    json[r'creatorId'] = this.creatorId;
    json[r'displayName'] = this.displayName;
    if (this.followers != null) {
      json[r'followers'] = this.followers;
    } else {
      json[r'followers'] = null;
    }
    if (this.instagramHandle != null) {
      json[r'instagramHandle'] = this.instagramHandle;
    } else {
      json[r'instagramHandle'] = null;
    }
    json[r'nationwide'] = this.nationwide;
    if (this.photoUrl != null) {
      json[r'photoUrl'] = this.photoUrl;
    } else {
      json[r'photoUrl'] = null;
    }
    json[r'posts'] = this.posts;
    if (this.regionSido != null) {
      json[r'regionSido'] = this.regionSido;
    } else {
      json[r'regionSido'] = null;
    }
    if (this.regionSigungu != null) {
      json[r'regionSigungu'] = this.regionSigungu;
    } else {
      json[r'regionSigungu'] = null;
    }
    json[r'tags'] = this.tags;
    return json;
  }

  /// Returns a new [CreatorPublicProfileModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static CreatorPublicProfileModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'bio'),
            'Required key "CreatorPublicProfileModel[bio]" is missing from JSON.');
        assert(json.containsKey(r'blogUrl'),
            'Required key "CreatorPublicProfileModel[blogUrl]" is missing from JSON.');
        assert(json.containsKey(r'contentFocus'),
            'Required key "CreatorPublicProfileModel[contentFocus]" is missing from JSON.');
        assert(json.containsKey(r'creatorId'),
            'Required key "CreatorPublicProfileModel[creatorId]" is missing from JSON.');
        assert(json[r'creatorId'] != null,
            'Required key "CreatorPublicProfileModel[creatorId]" has a null value in JSON.');
        assert(json.containsKey(r'displayName'),
            'Required key "CreatorPublicProfileModel[displayName]" is missing from JSON.');
        assert(json[r'displayName'] != null,
            'Required key "CreatorPublicProfileModel[displayName]" has a null value in JSON.');
        assert(json.containsKey(r'followers'),
            'Required key "CreatorPublicProfileModel[followers]" is missing from JSON.');
        assert(json.containsKey(r'instagramHandle'),
            'Required key "CreatorPublicProfileModel[instagramHandle]" is missing from JSON.');
        assert(json.containsKey(r'nationwide'),
            'Required key "CreatorPublicProfileModel[nationwide]" is missing from JSON.');
        assert(json[r'nationwide'] != null,
            'Required key "CreatorPublicProfileModel[nationwide]" has a null value in JSON.');
        assert(json.containsKey(r'photoUrl'),
            'Required key "CreatorPublicProfileModel[photoUrl]" is missing from JSON.');
        assert(json.containsKey(r'posts'),
            'Required key "CreatorPublicProfileModel[posts]" is missing from JSON.');
        assert(json[r'posts'] != null,
            'Required key "CreatorPublicProfileModel[posts]" has a null value in JSON.');
        assert(json.containsKey(r'regionSido'),
            'Required key "CreatorPublicProfileModel[regionSido]" is missing from JSON.');
        assert(json.containsKey(r'regionSigungu'),
            'Required key "CreatorPublicProfileModel[regionSigungu]" is missing from JSON.');
        assert(json.containsKey(r'tags'),
            'Required key "CreatorPublicProfileModel[tags]" is missing from JSON.');
        assert(json[r'tags'] != null,
            'Required key "CreatorPublicProfileModel[tags]" has a null value in JSON.');
        return true;
      }());

      return CreatorPublicProfileModel(
        bio: mapValueOfType<String>(json, r'bio'),
        blogUrl: mapValueOfType<String>(json, r'blogUrl'),
        contentFocus: mapValueOfType<String>(json, r'contentFocus'),
        creatorId: mapValueOfType<String>(json, r'creatorId')!,
        displayName: mapValueOfType<String>(json, r'displayName')!,
        followers: mapValueOfType<int>(json, r'followers'),
        instagramHandle: mapValueOfType<String>(json, r'instagramHandle'),
        nationwide: mapValueOfType<bool>(json, r'nationwide')!,
        photoUrl: mapValueOfType<String>(json, r'photoUrl'),
        posts: FeaturedPostModel.listFromJson(json[r'posts']),
        regionSido: mapValueOfType<String>(json, r'regionSido'),
        regionSigungu: mapValueOfType<String>(json, r'regionSigungu'),
        tags: json[r'tags'] is Iterable
            ? (json[r'tags'] as Iterable).cast<String>().toList(growable: false)
            : const [],
      );
    }
    return null;
  }

  static List<CreatorPublicProfileModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <CreatorPublicProfileModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = CreatorPublicProfileModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, CreatorPublicProfileModel> mapFromJson(dynamic json) {
    final map = <String, CreatorPublicProfileModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = CreatorPublicProfileModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of CreatorPublicProfileModel-objects as value to a dart map
  static Map<String, List<CreatorPublicProfileModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<CreatorPublicProfileModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = CreatorPublicProfileModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'bio',
    'blogUrl',
    'contentFocus',
    'creatorId',
    'displayName',
    'followers',
    'instagramHandle',
    'nationwide',
    'photoUrl',
    'posts',
    'regionSido',
    'regionSigungu',
    'tags',
  };
}
