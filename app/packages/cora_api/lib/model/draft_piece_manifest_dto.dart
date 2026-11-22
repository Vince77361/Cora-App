//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class DraftPieceManifestDto {
  /// Returns a new [DraftPieceManifestDto] instance.
  DraftPieceManifestDto({
    this.bodyText,
    this.durationSec,
    this.files = const [],
    required this.pieceIndex,
  });

  /// 블로그 글의 본문(5,000자까지).
  ///
  /// Please note: This property should have been non-nullable! Since the specification file
  /// does not include a default value (using the "default:" property), however, the generated
  /// source code must fall back to having a nullable type.
  /// Consider adding a "default:" property in the specification file to hide this note.
  ///
  String? bodyText;

  /// 영상 길이(초). 앱이 읽은 값이다.
  ///
  /// Please note: This property should have been non-nullable! Since the specification file
  /// does not include a default value (using the "default:" property), however, the generated
  /// source code must fall back to having a nullable type.
  /// Consider adding a "default:" property in the specification file to hide this note.
  ///
  int? durationSec;

  List<DraftFileManifestDto> files;

  /// Minimum value: 1
  /// Maximum value: 3
  int pieceIndex;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is DraftPieceManifestDto &&
          other.bodyText == bodyText &&
          other.durationSec == durationSec &&
          _deepEquality.equals(other.files, files) &&
          other.pieceIndex == pieceIndex;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (bodyText == null ? 0 : bodyText!.hashCode) +
      (durationSec == null ? 0 : durationSec!.hashCode) +
      (files.hashCode) +
      (pieceIndex.hashCode);

  @override
  String toString() =>
      'DraftPieceManifestDto[bodyText=$bodyText, durationSec=$durationSec, files=$files, pieceIndex=$pieceIndex]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    if (this.bodyText != null) {
      json[r'bodyText'] = this.bodyText;
    } else {
      json[r'bodyText'] = null;
    }
    if (this.durationSec != null) {
      json[r'durationSec'] = this.durationSec;
    } else {
      json[r'durationSec'] = null;
    }
    json[r'files'] = this.files;
    json[r'pieceIndex'] = this.pieceIndex;
    return json;
  }

  /// Returns a new [DraftPieceManifestDto] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static DraftPieceManifestDto? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'files'),
            'Required key "DraftPieceManifestDto[files]" is missing from JSON.');
        assert(json[r'files'] != null,
            'Required key "DraftPieceManifestDto[files]" has a null value in JSON.');
        assert(json.containsKey(r'pieceIndex'),
            'Required key "DraftPieceManifestDto[pieceIndex]" is missing from JSON.');
        assert(json[r'pieceIndex'] != null,
            'Required key "DraftPieceManifestDto[pieceIndex]" has a null value in JSON.');
        return true;
      }());

      return DraftPieceManifestDto(
        bodyText: mapValueOfType<String>(json, r'bodyText'),
        durationSec: mapValueOfType<int>(json, r'durationSec'),
        files: DraftFileManifestDto.listFromJson(json[r'files']),
        pieceIndex: mapValueOfType<int>(json, r'pieceIndex')!,
      );
    }
    return null;
  }

  static List<DraftPieceManifestDto> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <DraftPieceManifestDto>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = DraftPieceManifestDto.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, DraftPieceManifestDto> mapFromJson(dynamic json) {
    final map = <String, DraftPieceManifestDto>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = DraftPieceManifestDto.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of DraftPieceManifestDto-objects as value to a dart map
  static Map<String, List<DraftPieceManifestDto>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<DraftPieceManifestDto>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = DraftPieceManifestDto.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'files',
    'pieceIndex',
  };
}
