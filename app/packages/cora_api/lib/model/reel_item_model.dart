//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class ReelItemModel {
  /// Returns a new [ReelItemModel] instance.
  ReelItemModel({
    required this.caption,
    required this.creator,
    required this.durationSec,
    required this.kind,
    required this.postId,
    required this.posterUrl,
    required this.videoUrl,
  });

  String? caption;

  ReelCreatorModel creator;

  /// 영상 길이(초). PHOTO면 null.
  int? durationSec;

  /// VIDEO는 videoUrl이 있는 영상. 영상 파일이 없는 옛 인스타그램 영상은 PHOTO(첫 화면 그림 한 장)로 내려간다.
  FeaturedPostKind kind;

  /// 대표 게시물 ID. 본 기록(POST /feed/reels/views)에 그대로 보낸다.
  String postId;

  /// 사진이거나 영상의 첫 화면 그림 주소.
  String posterUrl;

  /// 영상 파일 주소(portfolio 버킷). PHOTO면 null.
  String? videoUrl;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ReelItemModel &&
          other.caption == caption &&
          other.creator == creator &&
          other.durationSec == durationSec &&
          other.kind == kind &&
          other.postId == postId &&
          other.posterUrl == posterUrl &&
          other.videoUrl == videoUrl;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (caption == null ? 0 : caption!.hashCode) +
      (creator.hashCode) +
      (durationSec == null ? 0 : durationSec!.hashCode) +
      (kind.hashCode) +
      (postId.hashCode) +
      (posterUrl.hashCode) +
      (videoUrl == null ? 0 : videoUrl!.hashCode);

  @override
  String toString() =>
      'ReelItemModel[caption=$caption, creator=$creator, durationSec=$durationSec, kind=$kind, postId=$postId, posterUrl=$posterUrl, videoUrl=$videoUrl]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    if (this.caption != null) {
      json[r'caption'] = this.caption;
    } else {
      json[r'caption'] = null;
    }
    json[r'creator'] = this.creator;
    if (this.durationSec != null) {
      json[r'durationSec'] = this.durationSec;
    } else {
      json[r'durationSec'] = null;
    }
    json[r'kind'] = this.kind;
    json[r'postId'] = this.postId;
    json[r'posterUrl'] = this.posterUrl;
    if (this.videoUrl != null) {
      json[r'videoUrl'] = this.videoUrl;
    } else {
      json[r'videoUrl'] = null;
    }
    return json;
  }

  /// Returns a new [ReelItemModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static ReelItemModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'caption'),
            'Required key "ReelItemModel[caption]" is missing from JSON.');
        assert(json.containsKey(r'creator'),
            'Required key "ReelItemModel[creator]" is missing from JSON.');
        assert(json[r'creator'] != null,
            'Required key "ReelItemModel[creator]" has a null value in JSON.');
        assert(json.containsKey(r'durationSec'),
            'Required key "ReelItemModel[durationSec]" is missing from JSON.');
        assert(json.containsKey(r'kind'),
            'Required key "ReelItemModel[kind]" is missing from JSON.');
        assert(json[r'kind'] != null,
            'Required key "ReelItemModel[kind]" has a null value in JSON.');
        assert(json.containsKey(r'postId'),
            'Required key "ReelItemModel[postId]" is missing from JSON.');
        assert(json[r'postId'] != null,
            'Required key "ReelItemModel[postId]" has a null value in JSON.');
        assert(json.containsKey(r'posterUrl'),
            'Required key "ReelItemModel[posterUrl]" is missing from JSON.');
        assert(json[r'posterUrl'] != null,
            'Required key "ReelItemModel[posterUrl]" has a null value in JSON.');
        assert(json.containsKey(r'videoUrl'),
            'Required key "ReelItemModel[videoUrl]" is missing from JSON.');
        return true;
      }());

      return ReelItemModel(
        caption: mapValueOfType<String>(json, r'caption'),
        creator: ReelCreatorModel.fromJson(json[r'creator'])!,
        durationSec: mapValueOfType<int>(json, r'durationSec'),
        kind: FeaturedPostKind.fromJson(json[r'kind'])!,
        postId: mapValueOfType<String>(json, r'postId')!,
        posterUrl: mapValueOfType<String>(json, r'posterUrl')!,
        videoUrl: mapValueOfType<String>(json, r'videoUrl'),
      );
    }
    return null;
  }

  static List<ReelItemModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <ReelItemModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = ReelItemModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, ReelItemModel> mapFromJson(dynamic json) {
    final map = <String, ReelItemModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = ReelItemModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of ReelItemModel-objects as value to a dart map
  static Map<String, List<ReelItemModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<ReelItemModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = ReelItemModel.listFromJson(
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
    'creator',
    'durationSec',
    'kind',
    'postId',
    'posterUrl',
    'videoUrl',
  };
}
