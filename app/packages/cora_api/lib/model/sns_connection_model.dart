//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class SnsConnectionModel {
  /// Returns a new [SnsConnectionModel] instance.
  SnsConnectionModel({
    required this.connectedAt,
    required this.handle,
    required this.platform,
    required this.status,
  });

  /// 연결한 시각(ISO 8601).
  DateTime connectedAt;

  /// 연결된 계정 아이디(@ 없이).
  String handle;

  SnsConnectPlatform platform;

  /// NEEDS_RECONNECT면 사용자가 다시 연결해야 한다.
  SnsConnectionState status;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is SnsConnectionModel &&
          other.connectedAt == connectedAt &&
          other.handle == handle &&
          other.platform == platform &&
          other.status == status;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (connectedAt.hashCode) +
      (handle.hashCode) +
      (platform.hashCode) +
      (status.hashCode);

  @override
  String toString() =>
      'SnsConnectionModel[connectedAt=$connectedAt, handle=$handle, platform=$platform, status=$status]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'connectedAt'] = this.connectedAt.toUtc().toIso8601String();
    json[r'handle'] = this.handle;
    json[r'platform'] = this.platform;
    json[r'status'] = this.status;
    return json;
  }

  /// Returns a new [SnsConnectionModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static SnsConnectionModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'connectedAt'),
            'Required key "SnsConnectionModel[connectedAt]" is missing from JSON.');
        assert(json[r'connectedAt'] != null,
            'Required key "SnsConnectionModel[connectedAt]" has a null value in JSON.');
        assert(json.containsKey(r'handle'),
            'Required key "SnsConnectionModel[handle]" is missing from JSON.');
        assert(json[r'handle'] != null,
            'Required key "SnsConnectionModel[handle]" has a null value in JSON.');
        assert(json.containsKey(r'platform'),
            'Required key "SnsConnectionModel[platform]" is missing from JSON.');
        assert(json[r'platform'] != null,
            'Required key "SnsConnectionModel[platform]" has a null value in JSON.');
        assert(json.containsKey(r'status'),
            'Required key "SnsConnectionModel[status]" is missing from JSON.');
        assert(json[r'status'] != null,
            'Required key "SnsConnectionModel[status]" has a null value in JSON.');
        return true;
      }());

      return SnsConnectionModel(
        connectedAt: mapDateTime(json, r'connectedAt', r'')!,
        handle: mapValueOfType<String>(json, r'handle')!,
        platform: SnsConnectPlatform.fromJson(json[r'platform'])!,
        status: SnsConnectionState.fromJson(json[r'status'])!,
      );
    }
    return null;
  }

  static List<SnsConnectionModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <SnsConnectionModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = SnsConnectionModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, SnsConnectionModel> mapFromJson(dynamic json) {
    final map = <String, SnsConnectionModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = SnsConnectionModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of SnsConnectionModel-objects as value to a dart map
  static Map<String, List<SnsConnectionModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<SnsConnectionModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = SnsConnectionModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'connectedAt',
    'handle',
    'platform',
    'status',
  };
}
