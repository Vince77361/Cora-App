//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class CollaborationDeliveryModel {
  /// Returns a new [CollaborationDeliveryModel] instance.
  CollaborationDeliveryModel({
    required this.confirmDueAt,
    required this.confirmedAt,
    required this.confirmedBy,
    required this.status,
  });

  /// 확인 기한(링크 제출 + 48시간). 이 시각까지 확인하지 않으면 자동으로 확인된다.
  DateTime confirmDueAt;

  /// 확인된 시각. 확인 전이거나 이의 중이면 null.
  DateTime? confirmedAt;

  /// 확인한 쪽. COMMISSIONER: 사장님, AUTO: 기한이 지나 자동 확인, OPERATOR: 운영팀. 확인 전이면 null.
  DeliveryConfirmedBy? confirmedBy;

  /// PENDING: 사장님 확인을 기다림, CONFIRMED: 확인됨, DISPUTED: 사장님이 문제가 있다고 알려 운영팀이 확인 중.
  DeliveryStatus status;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CollaborationDeliveryModel &&
          other.confirmDueAt == confirmDueAt &&
          other.confirmedAt == confirmedAt &&
          other.confirmedBy == confirmedBy &&
          other.status == status;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (confirmDueAt.hashCode) +
      (confirmedAt == null ? 0 : confirmedAt!.hashCode) +
      (confirmedBy == null ? 0 : confirmedBy!.hashCode) +
      (status.hashCode);

  @override
  String toString() =>
      'CollaborationDeliveryModel[confirmDueAt=$confirmDueAt, confirmedAt=$confirmedAt, confirmedBy=$confirmedBy, status=$status]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'confirmDueAt'] = this.confirmDueAt.toUtc().toIso8601String();
    if (this.confirmedAt != null) {
      json[r'confirmedAt'] = this.confirmedAt!.toUtc().toIso8601String();
    } else {
      json[r'confirmedAt'] = null;
    }
    if (this.confirmedBy != null) {
      json[r'confirmedBy'] = this.confirmedBy;
    } else {
      json[r'confirmedBy'] = null;
    }
    json[r'status'] = this.status;
    return json;
  }

  /// Returns a new [CollaborationDeliveryModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static CollaborationDeliveryModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'confirmDueAt'),
            'Required key "CollaborationDeliveryModel[confirmDueAt]" is missing from JSON.');
        assert(json[r'confirmDueAt'] != null,
            'Required key "CollaborationDeliveryModel[confirmDueAt]" has a null value in JSON.');
        assert(json.containsKey(r'confirmedAt'),
            'Required key "CollaborationDeliveryModel[confirmedAt]" is missing from JSON.');
        assert(json.containsKey(r'confirmedBy'),
            'Required key "CollaborationDeliveryModel[confirmedBy]" is missing from JSON.');
        assert(json.containsKey(r'status'),
            'Required key "CollaborationDeliveryModel[status]" is missing from JSON.');
        assert(json[r'status'] != null,
            'Required key "CollaborationDeliveryModel[status]" has a null value in JSON.');
        return true;
      }());

      return CollaborationDeliveryModel(
        confirmDueAt: mapDateTime(json, r'confirmDueAt', r'')!,
        confirmedAt: mapDateTime(json, r'confirmedAt', r''),
        confirmedBy: DeliveryConfirmedBy.fromJson(json[r'confirmedBy']),
        status: DeliveryStatus.fromJson(json[r'status'])!,
      );
    }
    return null;
  }

  static List<CollaborationDeliveryModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <CollaborationDeliveryModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = CollaborationDeliveryModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, CollaborationDeliveryModel> mapFromJson(dynamic json) {
    final map = <String, CollaborationDeliveryModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = CollaborationDeliveryModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of CollaborationDeliveryModel-objects as value to a dart map
  static Map<String, List<CollaborationDeliveryModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<CollaborationDeliveryModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = CollaborationDeliveryModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'confirmDueAt',
    'confirmedAt',
    'confirmedBy',
    'status',
  };
}
