//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class NoticesModel {
  /// Returns a new [NoticesModel] instance.
  NoticesModel({
    required this.collaborationDisclaimer,
  });

  /// 협업 면책 한 줄. F2 보내기 전 검토, 제안 상세의 수락 버튼 위, A8 결제 버튼 위에 작은 글씨로 둔다. 비지 않는다.
  String collaborationDisclaimer;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is NoticesModel &&
          other.collaborationDisclaimer == collaborationDisclaimer;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (collaborationDisclaimer.hashCode);

  @override
  String toString() =>
      'NoticesModel[collaborationDisclaimer=$collaborationDisclaimer]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'collaborationDisclaimer'] = this.collaborationDisclaimer;
    return json;
  }

  /// Returns a new [NoticesModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static NoticesModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'collaborationDisclaimer'),
            'Required key "NoticesModel[collaborationDisclaimer]" is missing from JSON.');
        assert(json[r'collaborationDisclaimer'] != null,
            'Required key "NoticesModel[collaborationDisclaimer]" has a null value in JSON.');
        return true;
      }());

      return NoticesModel(
        collaborationDisclaimer:
            mapValueOfType<String>(json, r'collaborationDisclaimer')!,
      );
    }
    return null;
  }

  static List<NoticesModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <NoticesModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = NoticesModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, NoticesModel> mapFromJson(dynamic json) {
    final map = <String, NoticesModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = NoticesModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of NoticesModel-objects as value to a dart map
  static Map<String, List<NoticesModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<NoticesModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = NoticesModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'collaborationDisclaimer',
  };
}
