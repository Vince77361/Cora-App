//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class ReelsPageModel {
  /// Returns a new [ReelsPageModel] instance.
  ReelsPageModel({
    this.items = const [],
    required this.nextCursor,
  });

  List<ReelItemModel> items;

  /// 다음 10개를 읽는 커서. null이면 이 바퀴의 끝이라 앱이 커서 없이 다시 요청한다.
  String? nextCursor;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ReelsPageModel &&
          _deepEquality.equals(other.items, items) &&
          other.nextCursor == nextCursor;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (items.hashCode) + (nextCursor == null ? 0 : nextCursor!.hashCode);

  @override
  String toString() => 'ReelsPageModel[items=$items, nextCursor=$nextCursor]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'items'] = this.items;
    if (this.nextCursor != null) {
      json[r'nextCursor'] = this.nextCursor;
    } else {
      json[r'nextCursor'] = null;
    }
    return json;
  }

  /// Returns a new [ReelsPageModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static ReelsPageModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'items'),
            'Required key "ReelsPageModel[items]" is missing from JSON.');
        assert(json[r'items'] != null,
            'Required key "ReelsPageModel[items]" has a null value in JSON.');
        assert(json.containsKey(r'nextCursor'),
            'Required key "ReelsPageModel[nextCursor]" is missing from JSON.');
        return true;
      }());

      return ReelsPageModel(
        items: ReelItemModel.listFromJson(json[r'items']),
        nextCursor: mapValueOfType<String>(json, r'nextCursor'),
      );
    }
    return null;
  }

  static List<ReelsPageModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <ReelsPageModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = ReelsPageModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, ReelsPageModel> mapFromJson(dynamic json) {
    final map = <String, ReelsPageModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = ReelsPageModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of ReelsPageModel-objects as value to a dart map
  static Map<String, List<ReelsPageModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<ReelsPageModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = ReelsPageModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'items',
    'nextCursor',
  };
}
