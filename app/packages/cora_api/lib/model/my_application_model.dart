//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class MyApplicationModel {
  /// Returns a new [MyApplicationModel] instance.
  MyApplicationModel({
    required this.applicationId,
    required this.appliedAt,
    required this.photoUrl,
    required this.status,
    required this.storeId,
    required this.storeName,
  });

  String applicationId;

  /// 지원한 시각(ISO 8601).
  DateTime appliedAt;

  /// 가게 대표 사진의 URL. 없으면 null.
  String? photoUrl;

  /// APPLIED: 지원 중. OFFERED: 이 지원에 오퍼가 나감.
  ApplicationStatus status;

  String storeId;

  String storeName;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is MyApplicationModel &&
          other.applicationId == applicationId &&
          other.appliedAt == appliedAt &&
          other.photoUrl == photoUrl &&
          other.status == status &&
          other.storeId == storeId &&
          other.storeName == storeName;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (applicationId.hashCode) +
      (appliedAt.hashCode) +
      (photoUrl == null ? 0 : photoUrl!.hashCode) +
      (status.hashCode) +
      (storeId.hashCode) +
      (storeName.hashCode);

  @override
  String toString() =>
      'MyApplicationModel[applicationId=$applicationId, appliedAt=$appliedAt, photoUrl=$photoUrl, status=$status, storeId=$storeId, storeName=$storeName]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'applicationId'] = this.applicationId;
    json[r'appliedAt'] = this.appliedAt.toUtc().toIso8601String();
    if (this.photoUrl != null) {
      json[r'photoUrl'] = this.photoUrl;
    } else {
      json[r'photoUrl'] = null;
    }
    json[r'status'] = this.status;
    json[r'storeId'] = this.storeId;
    json[r'storeName'] = this.storeName;
    return json;
  }

  /// Returns a new [MyApplicationModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static MyApplicationModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'applicationId'),
            'Required key "MyApplicationModel[applicationId]" is missing from JSON.');
        assert(json[r'applicationId'] != null,
            'Required key "MyApplicationModel[applicationId]" has a null value in JSON.');
        assert(json.containsKey(r'appliedAt'),
            'Required key "MyApplicationModel[appliedAt]" is missing from JSON.');
        assert(json[r'appliedAt'] != null,
            'Required key "MyApplicationModel[appliedAt]" has a null value in JSON.');
        assert(json.containsKey(r'photoUrl'),
            'Required key "MyApplicationModel[photoUrl]" is missing from JSON.');
        assert(json.containsKey(r'status'),
            'Required key "MyApplicationModel[status]" is missing from JSON.');
        assert(json[r'status'] != null,
            'Required key "MyApplicationModel[status]" has a null value in JSON.');
        assert(json.containsKey(r'storeId'),
            'Required key "MyApplicationModel[storeId]" is missing from JSON.');
        assert(json[r'storeId'] != null,
            'Required key "MyApplicationModel[storeId]" has a null value in JSON.');
        assert(json.containsKey(r'storeName'),
            'Required key "MyApplicationModel[storeName]" is missing from JSON.');
        assert(json[r'storeName'] != null,
            'Required key "MyApplicationModel[storeName]" has a null value in JSON.');
        return true;
      }());

      return MyApplicationModel(
        applicationId: mapValueOfType<String>(json, r'applicationId')!,
        appliedAt: mapDateTime(json, r'appliedAt', r'')!,
        photoUrl: mapValueOfType<String>(json, r'photoUrl'),
        status: ApplicationStatus.fromJson(json[r'status'])!,
        storeId: mapValueOfType<String>(json, r'storeId')!,
        storeName: mapValueOfType<String>(json, r'storeName')!,
      );
    }
    return null;
  }

  static List<MyApplicationModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <MyApplicationModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = MyApplicationModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, MyApplicationModel> mapFromJson(dynamic json) {
    final map = <String, MyApplicationModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = MyApplicationModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of MyApplicationModel-objects as value to a dart map
  static Map<String, List<MyApplicationModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<MyApplicationModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = MyApplicationModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'applicationId',
    'appliedAt',
    'photoUrl',
    'status',
    'storeId',
    'storeName',
  };
}
