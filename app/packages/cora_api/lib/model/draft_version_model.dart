//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class DraftVersionModel {
  /// Returns a new [DraftVersionModel] instance.
  DraftVersionModel({
    required this.approval,
    required this.canApprove,
    required this.canComment,
    required this.canConfirmAd,
    required this.collaborationId,
    this.comments = const [],
    required this.filesPurged,
    required this.id,
    required this.isLatest,
    this.pieces = const [],
    required this.submittedAt,
    required this.urlsExpireAt,
    required this.version,
  });

  DraftApprovalModel approval;

  /// 브랜드가 지금 이 판본의 게시를 승인할 수 있다.
  bool canApprove;

  /// 지금 댓글을 남길 수 있다.
  bool canComment;

  /// 지금 내 광고 표시 확인을 바꿀 수 있다.
  bool canConfirmAd;

  /// 이 판본이 속한 협업. 알림으로 판본을 바로 열었을 때 앱이 협업 현황(단계, 허용 횟수)을 읽는 데 쓴다.
  String collaborationId;

  List<DraftCommentModel> comments;

  /// 협업이 끝난 뒤 정리 작업이 파일을 지웠다. 파일 번호와 댓글은 남는다.
  bool filesPurged;

  String id;

  /// 협업의 가장 최근 제출 판본이다.
  bool isLatest;

  List<DraftPieceModel> pieces;

  DateTime submittedAt;

  /// 읽기 주소가 만료되는 시각. 주소를 만들지 않았으면 null.
  DateTime? urlsExpireAt;

  int version;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is DraftVersionModel &&
          other.approval == approval &&
          other.canApprove == canApprove &&
          other.canComment == canComment &&
          other.canConfirmAd == canConfirmAd &&
          other.collaborationId == collaborationId &&
          _deepEquality.equals(other.comments, comments) &&
          other.filesPurged == filesPurged &&
          other.id == id &&
          other.isLatest == isLatest &&
          _deepEquality.equals(other.pieces, pieces) &&
          other.submittedAt == submittedAt &&
          other.urlsExpireAt == urlsExpireAt &&
          other.version == version;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (approval.hashCode) +
      (canApprove.hashCode) +
      (canComment.hashCode) +
      (canConfirmAd.hashCode) +
      (collaborationId.hashCode) +
      (comments.hashCode) +
      (filesPurged.hashCode) +
      (id.hashCode) +
      (isLatest.hashCode) +
      (pieces.hashCode) +
      (submittedAt.hashCode) +
      (urlsExpireAt == null ? 0 : urlsExpireAt!.hashCode) +
      (version.hashCode);

  @override
  String toString() =>
      'DraftVersionModel[approval=$approval, canApprove=$canApprove, canComment=$canComment, canConfirmAd=$canConfirmAd, collaborationId=$collaborationId, comments=$comments, filesPurged=$filesPurged, id=$id, isLatest=$isLatest, pieces=$pieces, submittedAt=$submittedAt, urlsExpireAt=$urlsExpireAt, version=$version]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'approval'] = this.approval;
    json[r'canApprove'] = this.canApprove;
    json[r'canComment'] = this.canComment;
    json[r'canConfirmAd'] = this.canConfirmAd;
    json[r'collaborationId'] = this.collaborationId;
    json[r'comments'] = this.comments;
    json[r'filesPurged'] = this.filesPurged;
    json[r'id'] = this.id;
    json[r'isLatest'] = this.isLatest;
    json[r'pieces'] = this.pieces;
    json[r'submittedAt'] = this.submittedAt.toUtc().toIso8601String();
    if (this.urlsExpireAt != null) {
      json[r'urlsExpireAt'] = this.urlsExpireAt!.toUtc().toIso8601String();
    } else {
      json[r'urlsExpireAt'] = null;
    }
    json[r'version'] = this.version;
    return json;
  }

  /// Returns a new [DraftVersionModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static DraftVersionModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'approval'),
            'Required key "DraftVersionModel[approval]" is missing from JSON.');
        assert(json[r'approval'] != null,
            'Required key "DraftVersionModel[approval]" has a null value in JSON.');
        assert(json.containsKey(r'canApprove'),
            'Required key "DraftVersionModel[canApprove]" is missing from JSON.');
        assert(json[r'canApprove'] != null,
            'Required key "DraftVersionModel[canApprove]" has a null value in JSON.');
        assert(json.containsKey(r'canComment'),
            'Required key "DraftVersionModel[canComment]" is missing from JSON.');
        assert(json[r'canComment'] != null,
            'Required key "DraftVersionModel[canComment]" has a null value in JSON.');
        assert(json.containsKey(r'canConfirmAd'),
            'Required key "DraftVersionModel[canConfirmAd]" is missing from JSON.');
        assert(json[r'canConfirmAd'] != null,
            'Required key "DraftVersionModel[canConfirmAd]" has a null value in JSON.');
        assert(json.containsKey(r'collaborationId'),
            'Required key "DraftVersionModel[collaborationId]" is missing from JSON.');
        assert(json[r'collaborationId'] != null,
            'Required key "DraftVersionModel[collaborationId]" has a null value in JSON.');
        assert(json.containsKey(r'comments'),
            'Required key "DraftVersionModel[comments]" is missing from JSON.');
        assert(json[r'comments'] != null,
            'Required key "DraftVersionModel[comments]" has a null value in JSON.');
        assert(json.containsKey(r'filesPurged'),
            'Required key "DraftVersionModel[filesPurged]" is missing from JSON.');
        assert(json[r'filesPurged'] != null,
            'Required key "DraftVersionModel[filesPurged]" has a null value in JSON.');
        assert(json.containsKey(r'id'),
            'Required key "DraftVersionModel[id]" is missing from JSON.');
        assert(json[r'id'] != null,
            'Required key "DraftVersionModel[id]" has a null value in JSON.');
        assert(json.containsKey(r'isLatest'),
            'Required key "DraftVersionModel[isLatest]" is missing from JSON.');
        assert(json[r'isLatest'] != null,
            'Required key "DraftVersionModel[isLatest]" has a null value in JSON.');
        assert(json.containsKey(r'pieces'),
            'Required key "DraftVersionModel[pieces]" is missing from JSON.');
        assert(json[r'pieces'] != null,
            'Required key "DraftVersionModel[pieces]" has a null value in JSON.');
        assert(json.containsKey(r'submittedAt'),
            'Required key "DraftVersionModel[submittedAt]" is missing from JSON.');
        assert(json[r'submittedAt'] != null,
            'Required key "DraftVersionModel[submittedAt]" has a null value in JSON.');
        assert(json.containsKey(r'urlsExpireAt'),
            'Required key "DraftVersionModel[urlsExpireAt]" is missing from JSON.');
        assert(json.containsKey(r'version'),
            'Required key "DraftVersionModel[version]" is missing from JSON.');
        assert(json[r'version'] != null,
            'Required key "DraftVersionModel[version]" has a null value in JSON.');
        return true;
      }());

      return DraftVersionModel(
        approval: DraftApprovalModel.fromJson(json[r'approval'])!,
        canApprove: mapValueOfType<bool>(json, r'canApprove')!,
        canComment: mapValueOfType<bool>(json, r'canComment')!,
        canConfirmAd: mapValueOfType<bool>(json, r'canConfirmAd')!,
        collaborationId: mapValueOfType<String>(json, r'collaborationId')!,
        comments: DraftCommentModel.listFromJson(json[r'comments']),
        filesPurged: mapValueOfType<bool>(json, r'filesPurged')!,
        id: mapValueOfType<String>(json, r'id')!,
        isLatest: mapValueOfType<bool>(json, r'isLatest')!,
        pieces: DraftPieceModel.listFromJson(json[r'pieces']),
        submittedAt: mapDateTime(json, r'submittedAt', r'')!,
        urlsExpireAt: mapDateTime(json, r'urlsExpireAt', r''),
        version: mapValueOfType<int>(json, r'version')!,
      );
    }
    return null;
  }

  static List<DraftVersionModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <DraftVersionModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = DraftVersionModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, DraftVersionModel> mapFromJson(dynamic json) {
    final map = <String, DraftVersionModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = DraftVersionModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of DraftVersionModel-objects as value to a dart map
  static Map<String, List<DraftVersionModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<DraftVersionModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = DraftVersionModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'approval',
    'canApprove',
    'canComment',
    'canConfirmAd',
    'collaborationId',
    'comments',
    'filesPurged',
    'id',
    'isLatest',
    'pieces',
    'submittedAt',
    'urlsExpireAt',
    'version',
  };
}
