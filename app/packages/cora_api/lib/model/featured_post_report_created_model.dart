//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class FeaturedPostReportCreatedModel {
  /// Returns a new [FeaturedPostReportCreatedModel] instance.
  FeaturedPostReportCreatedModel({
    required this.reportId,
  });

  String reportId;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is FeaturedPostReportCreatedModel && other.reportId == reportId;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (reportId.hashCode);

  @override
  String toString() => 'FeaturedPostReportCreatedModel[reportId=$reportId]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'reportId'] = this.reportId;
    return json;
  }

  /// Returns a new [FeaturedPostReportCreatedModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static FeaturedPostReportCreatedModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'reportId'),
            'Required key "FeaturedPostReportCreatedModel[reportId]" is missing from JSON.');
        assert(json[r'reportId'] != null,
            'Required key "FeaturedPostReportCreatedModel[reportId]" has a null value in JSON.');
        return true;
      }());

      return FeaturedPostReportCreatedModel(
        reportId: mapValueOfType<String>(json, r'reportId')!,
      );
    }
    return null;
  }

  static List<FeaturedPostReportCreatedModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <FeaturedPostReportCreatedModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = FeaturedPostReportCreatedModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, FeaturedPostReportCreatedModel> mapFromJson(dynamic json) {
    final map = <String, FeaturedPostReportCreatedModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = FeaturedPostReportCreatedModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of FeaturedPostReportCreatedModel-objects as value to a dart map
  static Map<String, List<FeaturedPostReportCreatedModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<FeaturedPostReportCreatedModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = FeaturedPostReportCreatedModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'reportId',
  };
}
