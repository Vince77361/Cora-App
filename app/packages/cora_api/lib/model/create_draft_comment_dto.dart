//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class CreateDraftCommentDto {
  /// Returns a new [CreateDraftCommentDto] instance.
  CreateDraftCommentDto({
    required this.pieceIndex,
    this.position,
    required this.positionKind,
    required this.text,
  });

  /// Minimum value: 1
  /// Maximum value: 3
  int pieceIndex;

  /// SECOND면 초(0부터), IMAGE면 장 번호(1부터). BODY면 보내지 않는다.
  int? position;

  /// 영상은 SECOND(초), 카드뉴스는 IMAGE(장 번호), 블로그는 BODY(본문 전체) 또는 IMAGE(사진 번호).
  CommentPositionKind positionKind;

  String text;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CreateDraftCommentDto &&
          other.pieceIndex == pieceIndex &&
          other.position == position &&
          other.positionKind == positionKind &&
          other.text == text;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (pieceIndex.hashCode) +
      (position == null ? 0 : position!.hashCode) +
      (positionKind.hashCode) +
      (text.hashCode);

  @override
  String toString() =>
      'CreateDraftCommentDto[pieceIndex=$pieceIndex, position=$position, positionKind=$positionKind, text=$text]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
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

  /// Returns a new [CreateDraftCommentDto] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static CreateDraftCommentDto? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'pieceIndex'),
            'Required key "CreateDraftCommentDto[pieceIndex]" is missing from JSON.');
        assert(json[r'pieceIndex'] != null,
            'Required key "CreateDraftCommentDto[pieceIndex]" has a null value in JSON.');
        assert(json.containsKey(r'positionKind'),
            'Required key "CreateDraftCommentDto[positionKind]" is missing from JSON.');
        assert(json[r'positionKind'] != null,
            'Required key "CreateDraftCommentDto[positionKind]" has a null value in JSON.');
        assert(json.containsKey(r'text'),
            'Required key "CreateDraftCommentDto[text]" is missing from JSON.');
        assert(json[r'text'] != null,
            'Required key "CreateDraftCommentDto[text]" has a null value in JSON.');
        return true;
      }());

      return CreateDraftCommentDto(
        pieceIndex: mapValueOfType<int>(json, r'pieceIndex')!,
        position: mapValueOfType<int>(json, r'position'),
        positionKind: CommentPositionKind.fromJson(json[r'positionKind'])!,
        text: mapValueOfType<String>(json, r'text')!,
      );
    }
    return null;
  }

  static List<CreateDraftCommentDto> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <CreateDraftCommentDto>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = CreateDraftCommentDto.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, CreateDraftCommentDto> mapFromJson(dynamic json) {
    final map = <String, CreateDraftCommentDto>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = CreateDraftCommentDto.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of CreateDraftCommentDto-objects as value to a dart map
  static Map<String, List<CreateDraftCommentDto>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<CreateDraftCommentDto>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = CreateDraftCommentDto.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'pieceIndex',
    'positionKind',
    'text',
  };
}
