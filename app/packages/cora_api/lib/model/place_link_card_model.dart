//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class PlaceLinkCardModel {
  /// Returns a new [PlaceLinkCardModel] instance.
  PlaceLinkCardModel({
    required this.id,
    required this.postUrl,
    required this.refAddress,
    required this.refName,
    required this.status,
    required this.storeName,
  });

  String id;

  /// 이 줄을 만든 게시글 주소(글 보기). 근거 글이 없으면 빈 문자열.
  String postUrl;

  /// 글이 가리키는 장소 주소. 없으면 null(화면은 \"주소 없음\").
  String? refAddress;

  /// 글이 가리키는 장소 이름.
  String? refName;

  PlaceLinkCardStatus status;

  /// 내 가게 이름.
  String storeName;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is PlaceLinkCardModel &&
          other.id == id &&
          other.postUrl == postUrl &&
          other.refAddress == refAddress &&
          other.refName == refName &&
          other.status == status &&
          other.storeName == storeName;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (id.hashCode) +
      (postUrl.hashCode) +
      (refAddress == null ? 0 : refAddress!.hashCode) +
      (refName == null ? 0 : refName!.hashCode) +
      (status.hashCode) +
      (storeName.hashCode);

  @override
  String toString() =>
      'PlaceLinkCardModel[id=$id, postUrl=$postUrl, refAddress=$refAddress, refName=$refName, status=$status, storeName=$storeName]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'id'] = this.id;
    json[r'postUrl'] = this.postUrl;
    if (this.refAddress != null) {
      json[r'refAddress'] = this.refAddress;
    } else {
      json[r'refAddress'] = null;
    }
    if (this.refName != null) {
      json[r'refName'] = this.refName;
    } else {
      json[r'refName'] = null;
    }
    json[r'status'] = this.status;
    json[r'storeName'] = this.storeName;
    return json;
  }

  /// Returns a new [PlaceLinkCardModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static PlaceLinkCardModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'id'),
            'Required key "PlaceLinkCardModel[id]" is missing from JSON.');
        assert(json[r'id'] != null,
            'Required key "PlaceLinkCardModel[id]" has a null value in JSON.');
        assert(json.containsKey(r'postUrl'),
            'Required key "PlaceLinkCardModel[postUrl]" is missing from JSON.');
        assert(json[r'postUrl'] != null,
            'Required key "PlaceLinkCardModel[postUrl]" has a null value in JSON.');
        assert(json.containsKey(r'refAddress'),
            'Required key "PlaceLinkCardModel[refAddress]" is missing from JSON.');
        assert(json.containsKey(r'refName'),
            'Required key "PlaceLinkCardModel[refName]" is missing from JSON.');
        assert(json.containsKey(r'status'),
            'Required key "PlaceLinkCardModel[status]" is missing from JSON.');
        assert(json[r'status'] != null,
            'Required key "PlaceLinkCardModel[status]" has a null value in JSON.');
        assert(json.containsKey(r'storeName'),
            'Required key "PlaceLinkCardModel[storeName]" is missing from JSON.');
        assert(json[r'storeName'] != null,
            'Required key "PlaceLinkCardModel[storeName]" has a null value in JSON.');
        return true;
      }());

      return PlaceLinkCardModel(
        id: mapValueOfType<String>(json, r'id')!,
        postUrl: mapValueOfType<String>(json, r'postUrl')!,
        refAddress: mapValueOfType<String>(json, r'refAddress'),
        refName: mapValueOfType<String>(json, r'refName'),
        status: PlaceLinkCardStatus.fromJson(json[r'status'])!,
        storeName: mapValueOfType<String>(json, r'storeName')!,
      );
    }
    return null;
  }

  static List<PlaceLinkCardModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <PlaceLinkCardModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = PlaceLinkCardModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, PlaceLinkCardModel> mapFromJson(dynamic json) {
    final map = <String, PlaceLinkCardModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = PlaceLinkCardModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of PlaceLinkCardModel-objects as value to a dart map
  static Map<String, List<PlaceLinkCardModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<PlaceLinkCardModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = PlaceLinkCardModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'id',
    'postUrl',
    'refAddress',
    'refName',
    'status',
    'storeName',
  };
}
