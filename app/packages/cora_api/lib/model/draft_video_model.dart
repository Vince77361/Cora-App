//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class DraftVideoModel {
  /// Returns a new [DraftVideoModel] instance.
  DraftVideoModel({
    required this.durationSec,
    required this.url,
  });

  /// 영상 길이(초).
  int durationSec;

  /// 1시간짜리 읽기 주소. 파일이 정리됐으면 null.
  String? url;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is DraftVideoModel &&
          other.durationSec == durationSec &&
          other.url == url;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (durationSec.hashCode) + (url == null ? 0 : url!.hashCode);

  @override
  String toString() => 'DraftVideoModel[durationSec=$durationSec, url=$url]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'durationSec'] = this.durationSec;
    if (this.url != null) {
      json[r'url'] = this.url;
    } else {
      json[r'url'] = null;
    }
    return json;
  }

  /// Returns a new [DraftVideoModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static DraftVideoModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'durationSec'),
            'Required key "DraftVideoModel[durationSec]" is missing from JSON.');
        assert(json[r'durationSec'] != null,
            'Required key "DraftVideoModel[durationSec]" has a null value in JSON.');
        assert(json.containsKey(r'url'),
            'Required key "DraftVideoModel[url]" is missing from JSON.');
        return true;
      }());

      return DraftVideoModel(
        durationSec: mapValueOfType<int>(json, r'durationSec')!,
        url: mapValueOfType<String>(json, r'url'),
      );
    }
    return null;
  }

  static List<DraftVideoModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <DraftVideoModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = DraftVideoModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, DraftVideoModel> mapFromJson(dynamic json) {
    final map = <String, DraftVideoModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = DraftVideoModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of DraftVideoModel-objects as value to a dart map
  static Map<String, List<DraftVideoModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<DraftVideoModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = DraftVideoModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'durationSec',
    'url',
  };
}
