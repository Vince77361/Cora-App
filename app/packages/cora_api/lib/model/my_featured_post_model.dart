//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class MyFeaturedPostModel {
  /// Returns a new [MyFeaturedPostModel] instance.
  MyFeaturedPostModel({
    required this.caption,
    required this.hidden,
    required this.id,
    required this.instagramMediaId,
    required this.kind,
    required this.mediaUrl,
    required this.photoUrl,
    required this.position,
    required this.source_,
    required this.sourceUrl,
  });

  String? caption;

  /// 대표 게시물 한도(3개)를 넘는 옛 게시물이면 true. 본인 목록에서만 true가 될 수 있고, 남에게는 보이지 않는다.
  bool hidden;

  String id;

  /// 인스타그램에서 가져왔으면 원본 게시물 ID.
  String? instagramMediaId;

  FeaturedPostKind kind;

  /// 사진이나 영상 파일의 주소.
  String mediaUrl;

  /// 카드에 보이는 그림. 썸네일이 있으면 썸네일, 없으면 사진.
  String photoUrl;

  /// Minimum value: 1
  int position;

  FeaturedPostSource source_;

  /// 블로그에서 가져왔으면 원본 글 주소. 다른 출처는 null.
  String? sourceUrl;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is MyFeaturedPostModel &&
          other.caption == caption &&
          other.hidden == hidden &&
          other.id == id &&
          other.instagramMediaId == instagramMediaId &&
          other.kind == kind &&
          other.mediaUrl == mediaUrl &&
          other.photoUrl == photoUrl &&
          other.position == position &&
          other.source_ == source_ &&
          other.sourceUrl == sourceUrl;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (caption == null ? 0 : caption!.hashCode) +
      (hidden.hashCode) +
      (id.hashCode) +
      (instagramMediaId == null ? 0 : instagramMediaId!.hashCode) +
      (kind.hashCode) +
      (mediaUrl.hashCode) +
      (photoUrl.hashCode) +
      (position.hashCode) +
      (source_.hashCode) +
      (sourceUrl == null ? 0 : sourceUrl!.hashCode);

  @override
  String toString() =>
      'MyFeaturedPostModel[caption=$caption, hidden=$hidden, id=$id, instagramMediaId=$instagramMediaId, kind=$kind, mediaUrl=$mediaUrl, photoUrl=$photoUrl, position=$position, source_=$source_, sourceUrl=$sourceUrl]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    if (this.caption != null) {
      json[r'caption'] = this.caption;
    } else {
      json[r'caption'] = null;
    }
    json[r'hidden'] = this.hidden;
    json[r'id'] = this.id;
    if (this.instagramMediaId != null) {
      json[r'instagramMediaId'] = this.instagramMediaId;
    } else {
      json[r'instagramMediaId'] = null;
    }
    json[r'kind'] = this.kind;
    json[r'mediaUrl'] = this.mediaUrl;
    json[r'photoUrl'] = this.photoUrl;
    json[r'position'] = this.position;
    json[r'source'] = this.source_;
    if (this.sourceUrl != null) {
      json[r'sourceUrl'] = this.sourceUrl;
    } else {
      json[r'sourceUrl'] = null;
    }
    return json;
  }

  /// Returns a new [MyFeaturedPostModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static MyFeaturedPostModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'caption'),
            'Required key "MyFeaturedPostModel[caption]" is missing from JSON.');
        assert(json.containsKey(r'hidden'),
            'Required key "MyFeaturedPostModel[hidden]" is missing from JSON.');
        assert(json[r'hidden'] != null,
            'Required key "MyFeaturedPostModel[hidden]" has a null value in JSON.');
        assert(json.containsKey(r'id'),
            'Required key "MyFeaturedPostModel[id]" is missing from JSON.');
        assert(json[r'id'] != null,
            'Required key "MyFeaturedPostModel[id]" has a null value in JSON.');
        assert(json.containsKey(r'instagramMediaId'),
            'Required key "MyFeaturedPostModel[instagramMediaId]" is missing from JSON.');
        assert(json.containsKey(r'kind'),
            'Required key "MyFeaturedPostModel[kind]" is missing from JSON.');
        assert(json[r'kind'] != null,
            'Required key "MyFeaturedPostModel[kind]" has a null value in JSON.');
        assert(json.containsKey(r'mediaUrl'),
            'Required key "MyFeaturedPostModel[mediaUrl]" is missing from JSON.');
        assert(json[r'mediaUrl'] != null,
            'Required key "MyFeaturedPostModel[mediaUrl]" has a null value in JSON.');
        assert(json.containsKey(r'photoUrl'),
            'Required key "MyFeaturedPostModel[photoUrl]" is missing from JSON.');
        assert(json[r'photoUrl'] != null,
            'Required key "MyFeaturedPostModel[photoUrl]" has a null value in JSON.');
        assert(json.containsKey(r'position'),
            'Required key "MyFeaturedPostModel[position]" is missing from JSON.');
        assert(json[r'position'] != null,
            'Required key "MyFeaturedPostModel[position]" has a null value in JSON.');
        assert(json.containsKey(r'source'),
            'Required key "MyFeaturedPostModel[source]" is missing from JSON.');
        assert(json[r'source'] != null,
            'Required key "MyFeaturedPostModel[source]" has a null value in JSON.');
        assert(json.containsKey(r'sourceUrl'),
            'Required key "MyFeaturedPostModel[sourceUrl]" is missing from JSON.');
        return true;
      }());

      return MyFeaturedPostModel(
        caption: mapValueOfType<String>(json, r'caption'),
        hidden: mapValueOfType<bool>(json, r'hidden')!,
        id: mapValueOfType<String>(json, r'id')!,
        instagramMediaId: mapValueOfType<String>(json, r'instagramMediaId'),
        kind: FeaturedPostKind.fromJson(json[r'kind'])!,
        mediaUrl: mapValueOfType<String>(json, r'mediaUrl')!,
        photoUrl: mapValueOfType<String>(json, r'photoUrl')!,
        position: mapValueOfType<int>(json, r'position')!,
        source_: FeaturedPostSource.fromJson(json[r'source'])!,
        sourceUrl: mapValueOfType<String>(json, r'sourceUrl'),
      );
    }
    return null;
  }

  static List<MyFeaturedPostModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <MyFeaturedPostModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = MyFeaturedPostModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, MyFeaturedPostModel> mapFromJson(dynamic json) {
    final map = <String, MyFeaturedPostModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = MyFeaturedPostModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of MyFeaturedPostModel-objects as value to a dart map
  static Map<String, List<MyFeaturedPostModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<MyFeaturedPostModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = MyFeaturedPostModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'caption',
    'hidden',
    'id',
    'instagramMediaId',
    'kind',
    'mediaUrl',
    'photoUrl',
    'position',
    'source',
    'sourceUrl',
  };
}
