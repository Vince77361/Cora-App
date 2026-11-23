//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class NaverPlaceCandidateModel {
  /// Returns a new [NaverPlaceCandidateModel] instance.
  NaverPlaceCandidateModel({
    required this.address,
    required this.branchLabel,
    required this.category,
    required this.name,
    required this.neighborhood,
    required this.placeKey,
    required this.regionSido,
    required this.regionSigungu,
  });

  /// 도로명 주소(없으면 지번 주소).
  String address;

  /// 지점 이름(예: 성수점).
  String? branchLabel;

  String? category;

  String name;

  String? neighborhood;

  /// 같은 가게를 가리키는 키. 가게를 만들 때 그대로 돌려 보낸다.
  String placeKey;

  String? regionSido;

  String? regionSigungu;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is NaverPlaceCandidateModel &&
          other.address == address &&
          other.branchLabel == branchLabel &&
          other.category == category &&
          other.name == name &&
          other.neighborhood == neighborhood &&
          other.placeKey == placeKey &&
          other.regionSido == regionSido &&
          other.regionSigungu == regionSigungu;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (address.hashCode) +
      (branchLabel == null ? 0 : branchLabel!.hashCode) +
      (category == null ? 0 : category!.hashCode) +
      (name.hashCode) +
      (neighborhood == null ? 0 : neighborhood!.hashCode) +
      (placeKey.hashCode) +
      (regionSido == null ? 0 : regionSido!.hashCode) +
      (regionSigungu == null ? 0 : regionSigungu!.hashCode);

  @override
  String toString() =>
      'NaverPlaceCandidateModel[address=$address, branchLabel=$branchLabel, category=$category, name=$name, neighborhood=$neighborhood, placeKey=$placeKey, regionSido=$regionSido, regionSigungu=$regionSigungu]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'address'] = this.address;
    if (this.branchLabel != null) {
      json[r'branchLabel'] = this.branchLabel;
    } else {
      json[r'branchLabel'] = null;
    }
    if (this.category != null) {
      json[r'category'] = this.category;
    } else {
      json[r'category'] = null;
    }
    json[r'name'] = this.name;
    if (this.neighborhood != null) {
      json[r'neighborhood'] = this.neighborhood;
    } else {
      json[r'neighborhood'] = null;
    }
    json[r'placeKey'] = this.placeKey;
    if (this.regionSido != null) {
      json[r'regionSido'] = this.regionSido;
    } else {
      json[r'regionSido'] = null;
    }
    if (this.regionSigungu != null) {
      json[r'regionSigungu'] = this.regionSigungu;
    } else {
      json[r'regionSigungu'] = null;
    }
    return json;
  }

  /// Returns a new [NaverPlaceCandidateModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static NaverPlaceCandidateModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'address'),
            'Required key "NaverPlaceCandidateModel[address]" is missing from JSON.');
        assert(json[r'address'] != null,
            'Required key "NaverPlaceCandidateModel[address]" has a null value in JSON.');
        assert(json.containsKey(r'branchLabel'),
            'Required key "NaverPlaceCandidateModel[branchLabel]" is missing from JSON.');
        assert(json.containsKey(r'category'),
            'Required key "NaverPlaceCandidateModel[category]" is missing from JSON.');
        assert(json.containsKey(r'name'),
            'Required key "NaverPlaceCandidateModel[name]" is missing from JSON.');
        assert(json[r'name'] != null,
            'Required key "NaverPlaceCandidateModel[name]" has a null value in JSON.');
        assert(json.containsKey(r'neighborhood'),
            'Required key "NaverPlaceCandidateModel[neighborhood]" is missing from JSON.');
        assert(json.containsKey(r'placeKey'),
            'Required key "NaverPlaceCandidateModel[placeKey]" is missing from JSON.');
        assert(json[r'placeKey'] != null,
            'Required key "NaverPlaceCandidateModel[placeKey]" has a null value in JSON.');
        assert(json.containsKey(r'regionSido'),
            'Required key "NaverPlaceCandidateModel[regionSido]" is missing from JSON.');
        assert(json.containsKey(r'regionSigungu'),
            'Required key "NaverPlaceCandidateModel[regionSigungu]" is missing from JSON.');
        return true;
      }());

      return NaverPlaceCandidateModel(
        address: mapValueOfType<String>(json, r'address')!,
        branchLabel: mapValueOfType<String>(json, r'branchLabel'),
        category: mapValueOfType<String>(json, r'category'),
        name: mapValueOfType<String>(json, r'name')!,
        neighborhood: mapValueOfType<String>(json, r'neighborhood'),
        placeKey: mapValueOfType<String>(json, r'placeKey')!,
        regionSido: mapValueOfType<String>(json, r'regionSido'),
        regionSigungu: mapValueOfType<String>(json, r'regionSigungu'),
      );
    }
    return null;
  }

  static List<NaverPlaceCandidateModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <NaverPlaceCandidateModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = NaverPlaceCandidateModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, NaverPlaceCandidateModel> mapFromJson(dynamic json) {
    final map = <String, NaverPlaceCandidateModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = NaverPlaceCandidateModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of NaverPlaceCandidateModel-objects as value to a dart map
  static Map<String, List<NaverPlaceCandidateModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<NaverPlaceCandidateModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = NaverPlaceCandidateModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'address',
    'branchLabel',
    'category',
    'name',
    'neighborhood',
    'placeKey',
    'regionSido',
    'regionSigungu',
  };
}
