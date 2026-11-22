//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class DraftCommentModel {
  /// Returns a new [DraftCommentModel] instance.
  DraftCommentModel({
    required this.authorName,
    required this.authorRole,
    required this.createdAt,
    required this.id,
    required this.mine,
    required this.pieceIndex,
    required this.position,
    required this.positionKind,
    required this.text,
  });

  String authorName;

  CollaborationRole authorRole;

  DateTime createdAt;

  String id;

  /// 내가 쓴 댓글이다.
  bool mine;

  /// Minimum value: 1
  /// Maximum value: 3
  int pieceIndex;

  /// SECOND면 초, IMAGE면 장 번호. BODY면 null.
  int? position;

  /// 댓글이 가리키는 곳의 종류. 영상은 SECOND, 사진은 IMAGE, 블로그 본문은 BODY.
  CommentPositionKind positionKind;

  String text;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is DraftCommentModel &&
          other.authorName == authorName &&
          other.authorRole == authorRole &&
          other.createdAt == createdAt &&
          other.id == id &&
          other.mine == mine &&
          other.pieceIndex == pieceIndex &&
          other.position == position &&
          other.positionKind == positionKind &&
          other.text == text;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (authorName.hashCode) +
      (authorRole.hashCode) +
      (createdAt.hashCode) +
      (id.hashCode) +
      (mine.hashCode) +
      (pieceIndex.hashCode) +
      (position == null ? 0 : position!.hashCode) +
      (positionKind.hashCode) +
      (text.hashCode);

  @override
  String toString() =>
      'DraftCommentModel[authorName=$authorName, authorRole=$authorRole, createdAt=$createdAt, id=$id, mine=$mine, pieceIndex=$pieceIndex, position=$position, positionKind=$positionKind, text=$text]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'authorName'] = this.authorName;
    json[r'authorRole'] = this.authorRole;
    json[r'createdAt'] = this.createdAt.toUtc().toIso8601String();
    json[r'id'] = this.id;
    json[r'mine'] = this.mine;
    json[r'pieceIndex'] = this.pieceIndex;
    if (this.position != null) {
      json[r'position'] = this.position;
    } else {
      json[r'position'] = null;
    }
    json[r'positionKind'] = this.positionKind;
    json[r'text'] = this.text;
    return json;
  }

  /// Returns a new [DraftCommentModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static DraftCommentModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'authorName'),
            'Required key "DraftCommentModel[authorName]" is missing from JSON.');
        assert(json[r'authorName'] != null,
            'Required key "DraftCommentModel[authorName]" has a null value in JSON.');
        assert(json.containsKey(r'authorRole'),
            'Required key "DraftCommentModel[authorRole]" is missing from JSON.');
        assert(json[r'authorRole'] != null,
            'Required key "DraftCommentModel[authorRole]" has a null value in JSON.');
        assert(json.containsKey(r'createdAt'),
            'Required key "DraftCommentModel[createdAt]" is missing from JSON.');
        assert(json[r'createdAt'] != null,
            'Required key "DraftCommentModel[createdAt]" has a null value in JSON.');
        assert(json.containsKey(r'id'),
            'Required key "DraftCommentModel[id]" is missing from JSON.');
        assert(json[r'id'] != null,
            'Required key "DraftCommentModel[id]" has a null value in JSON.');
        assert(json.containsKey(r'mine'),
            'Required key "DraftCommentModel[mine]" is missing from JSON.');
        assert(json[r'mine'] != null,
            'Required key "DraftCommentModel[mine]" has a null value in JSON.');
        assert(json.containsKey(r'pieceIndex'),
            'Required key "DraftCommentModel[pieceIndex]" is missing from JSON.');
        assert(json[r'pieceIndex'] != null,
            'Required key "DraftCommentModel[pieceIndex]" has a null value in JSON.');
        assert(json.containsKey(r'position'),
            'Required key "DraftCommentModel[position]" is missing from JSON.');
        assert(json.containsKey(r'positionKind'),
            'Required key "DraftCommentModel[positionKind]" is missing from JSON.');
        assert(json[r'positionKind'] != null,
            'Required key "DraftCommentModel[positionKind]" has a null value in JSON.');
        assert(json.containsKey(r'text'),
            'Required key "DraftCommentModel[text]" is missing from JSON.');
        assert(json[r'text'] != null,
            'Required key "DraftCommentModel[text]" has a null value in JSON.');
        return true;
      }());

      return DraftCommentModel(
        authorName: mapValueOfType<String>(json, r'authorName')!,
        authorRole: CollaborationRole.fromJson(json[r'authorRole'])!,
        createdAt: mapDateTime(json, r'createdAt', r'')!,
        id: mapValueOfType<String>(json, r'id')!,
        mine: mapValueOfType<bool>(json, r'mine')!,
        pieceIndex: mapValueOfType<int>(json, r'pieceIndex')!,
        position: mapValueOfType<int>(json, r'position'),
        positionKind: CommentPositionKind.fromJson(json[r'positionKind'])!,
        text: mapValueOfType<String>(json, r'text')!,
      );
    }
    return null;
  }

  static List<DraftCommentModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <DraftCommentModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = DraftCommentModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, DraftCommentModel> mapFromJson(dynamic json) {
    final map = <String, DraftCommentModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = DraftCommentModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of DraftCommentModel-objects as value to a dart map
  static Map<String, List<DraftCommentModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<DraftCommentModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = DraftCommentModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'authorName',
    'authorRole',
    'createdAt',
    'id',
    'mine',
    'pieceIndex',
    'position',
    'positionKind',
    'text',
  };
}
