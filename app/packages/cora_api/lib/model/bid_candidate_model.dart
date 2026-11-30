//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class BidCandidateModel {
  /// Returns a new [BidCandidateModel] instance.
  BidCandidateModel({
    required this.contentFocus,
    required this.coverKind,
    required this.coverUrl,
    required this.creatorId,
    required this.displayName,
    required this.expectedViews,
    required this.field,
    required this.followers,
    required this.otherSido,
  });

  String? contentFocus;

  FeaturedPostKind coverKind;

  /// 대표 게시물 1번의 그림 주소.
  String coverUrl;

  String creatorId;

  String displayName;

  ExpectedViewsModel? expectedViews;

  /// 협업 원칙의 받고 싶은 분야 첫째. 없으면 null이고 앱은 contentFocus로 대신한다.
  IndustryCategory? field;

  /// 연결한 인스타그램 계정의 팔로워 수. 모르면 null.
  int? followers;

  /// 크리에이터가 전국이 아니고 시·도가 광고주와 다르면 그 시·도. 아니면 null.
  String? otherSido;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is BidCandidateModel &&
          other.contentFocus == contentFocus &&
          other.coverKind == coverKind &&
          other.coverUrl == coverUrl &&
          other.creatorId == creatorId &&
          other.displayName == displayName &&
          other.expectedViews == expectedViews &&
          other.field == field &&
          other.followers == followers &&
          other.otherSido == otherSido;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (contentFocus == null ? 0 : contentFocus!.hashCode) +
      (coverKind.hashCode) +
      (coverUrl.hashCode) +
      (creatorId.hashCode) +
      (displayName.hashCode) +
      (expectedViews == null ? 0 : expectedViews!.hashCode) +
      (field == null ? 0 : field!.hashCode) +
      (followers == null ? 0 : followers!.hashCode) +
      (otherSido == null ? 0 : otherSido!.hashCode);

  @override
  String toString() =>
      'BidCandidateModel[contentFocus=$contentFocus, coverKind=$coverKind, coverUrl=$coverUrl, creatorId=$creatorId, displayName=$displayName, expectedViews=$expectedViews, field=$field, followers=$followers, otherSido=$otherSido]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    if (this.contentFocus != null) {
      json[r'contentFocus'] = this.contentFocus;
    } else {
      json[r'contentFocus'] = null;
    }
    json[r'coverKind'] = this.coverKind;
    json[r'coverUrl'] = this.coverUrl;
    json[r'creatorId'] = this.creatorId;
    json[r'displayName'] = this.displayName;
    if (this.expectedViews != null) {
      json[r'expectedViews'] = this.expectedViews;
    } else {
      json[r'expectedViews'] = null;
    }
    if (this.field != null) {
      json[r'field'] = this.field;
    } else {
      json[r'field'] = null;
    }
    if (this.followers != null) {
      json[r'followers'] = this.followers;
    } else {
      json[r'followers'] = null;
    }
    if (this.otherSido != null) {
      json[r'otherSido'] = this.otherSido;
    } else {
      json[r'otherSido'] = null;
    }
    return json;
  }

  /// Returns a new [BidCandidateModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static BidCandidateModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'contentFocus'),
            'Required key "BidCandidateModel[contentFocus]" is missing from JSON.');
        assert(json.containsKey(r'coverKind'),
            'Required key "BidCandidateModel[coverKind]" is missing from JSON.');
        assert(json[r'coverKind'] != null,
            'Required key "BidCandidateModel[coverKind]" has a null value in JSON.');
        assert(json.containsKey(r'coverUrl'),
            'Required key "BidCandidateModel[coverUrl]" is missing from JSON.');
        assert(json[r'coverUrl'] != null,
            'Required key "BidCandidateModel[coverUrl]" has a null value in JSON.');
        assert(json.containsKey(r'creatorId'),
            'Required key "BidCandidateModel[creatorId]" is missing from JSON.');
        assert(json[r'creatorId'] != null,
            'Required key "BidCandidateModel[creatorId]" has a null value in JSON.');
        assert(json.containsKey(r'displayName'),
            'Required key "BidCandidateModel[displayName]" is missing from JSON.');
        assert(json[r'displayName'] != null,
            'Required key "BidCandidateModel[displayName]" has a null value in JSON.');
        assert(json.containsKey(r'expectedViews'),
            'Required key "BidCandidateModel[expectedViews]" is missing from JSON.');
        assert(json.containsKey(r'field'),
            'Required key "BidCandidateModel[field]" is missing from JSON.');
        assert(json.containsKey(r'followers'),
            'Required key "BidCandidateModel[followers]" is missing from JSON.');
        assert(json.containsKey(r'otherSido'),
            'Required key "BidCandidateModel[otherSido]" is missing from JSON.');
        return true;
      }());

      return BidCandidateModel(
        contentFocus: mapValueOfType<String>(json, r'contentFocus'),
        coverKind: FeaturedPostKind.fromJson(json[r'coverKind'])!,
        coverUrl: mapValueOfType<String>(json, r'coverUrl')!,
        creatorId: mapValueOfType<String>(json, r'creatorId')!,
        displayName: mapValueOfType<String>(json, r'displayName')!,
        expectedViews: ExpectedViewsModel.fromJson(json[r'expectedViews']),
        field: IndustryCategory.fromJson(json[r'field']),
        followers: mapValueOfType<int>(json, r'followers'),
        otherSido: mapValueOfType<String>(json, r'otherSido'),
      );
    }
    return null;
  }

  static List<BidCandidateModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <BidCandidateModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = BidCandidateModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, BidCandidateModel> mapFromJson(dynamic json) {
    final map = <String, BidCandidateModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = BidCandidateModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of BidCandidateModel-objects as value to a dart map
  static Map<String, List<BidCandidateModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<BidCandidateModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = BidCandidateModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'contentFocus',
    'coverKind',
    'coverUrl',
    'creatorId',
    'displayName',
    'expectedViews',
    'field',
    'followers',
    'otherSido',
  };
}
