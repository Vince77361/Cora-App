//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class DraftApprovalModel {
  /// Returns a new [DraftApprovalModel] instance.
  DraftApprovalModel({
    required this.approvedAt,
    this.approvedFileCodes = const [],
    required this.brandAdConfirmed,
    required this.creatorAdConfirmed,
  });

  DateTime? approvedAt;

  /// 게시 승인한 판본의 파일 번호(편 순서). 승인 전이면 빈 배열.
  List<String> approvedFileCodes;

  bool brandAdConfirmed;

  bool creatorAdConfirmed;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is DraftApprovalModel &&
          other.approvedAt == approvedAt &&
          _deepEquality.equals(other.approvedFileCodes, approvedFileCodes) &&
          other.brandAdConfirmed == brandAdConfirmed &&
          other.creatorAdConfirmed == creatorAdConfirmed;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (approvedAt == null ? 0 : approvedAt!.hashCode) +
      (approvedFileCodes.hashCode) +
      (brandAdConfirmed.hashCode) +
      (creatorAdConfirmed.hashCode);

  @override
  String toString() =>
      'DraftApprovalModel[approvedAt=$approvedAt, approvedFileCodes=$approvedFileCodes, brandAdConfirmed=$brandAdConfirmed, creatorAdConfirmed=$creatorAdConfirmed]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    if (this.approvedAt != null) {
      json[r'approvedAt'] = this.approvedAt!.toUtc().toIso8601String();
    } else {
      json[r'approvedAt'] = null;
    }
    json[r'approvedFileCodes'] = this.approvedFileCodes;
    json[r'brandAdConfirmed'] = this.brandAdConfirmed;
    json[r'creatorAdConfirmed'] = this.creatorAdConfirmed;
    return json;
  }

  /// Returns a new [DraftApprovalModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static DraftApprovalModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'approvedAt'),
            'Required key "DraftApprovalModel[approvedAt]" is missing from JSON.');
        assert(json.containsKey(r'approvedFileCodes'),
            'Required key "DraftApprovalModel[approvedFileCodes]" is missing from JSON.');
        assert(json[r'approvedFileCodes'] != null,
            'Required key "DraftApprovalModel[approvedFileCodes]" has a null value in JSON.');
        assert(json.containsKey(r'brandAdConfirmed'),
            'Required key "DraftApprovalModel[brandAdConfirmed]" is missing from JSON.');
        assert(json[r'brandAdConfirmed'] != null,
            'Required key "DraftApprovalModel[brandAdConfirmed]" has a null value in JSON.');
        assert(json.containsKey(r'creatorAdConfirmed'),
            'Required key "DraftApprovalModel[creatorAdConfirmed]" is missing from JSON.');
        assert(json[r'creatorAdConfirmed'] != null,
            'Required key "DraftApprovalModel[creatorAdConfirmed]" has a null value in JSON.');
        return true;
      }());

      return DraftApprovalModel(
        approvedAt: mapDateTime(json, r'approvedAt', r''),
        approvedFileCodes: json[r'approvedFileCodes'] is Iterable
            ? (json[r'approvedFileCodes'] as Iterable)
                .cast<String>()
                .toList(growable: false)
            : const [],
        brandAdConfirmed: mapValueOfType<bool>(json, r'brandAdConfirmed')!,
        creatorAdConfirmed: mapValueOfType<bool>(json, r'creatorAdConfirmed')!,
      );
    }
    return null;
  }

  static List<DraftApprovalModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <DraftApprovalModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = DraftApprovalModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, DraftApprovalModel> mapFromJson(dynamic json) {
    final map = <String, DraftApprovalModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = DraftApprovalModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of DraftApprovalModel-objects as value to a dart map
  static Map<String, List<DraftApprovalModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<DraftApprovalModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = DraftApprovalModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'approvedAt',
    'approvedFileCodes',
    'brandAdConfirmed',
    'creatorAdConfirmed',
  };
}
