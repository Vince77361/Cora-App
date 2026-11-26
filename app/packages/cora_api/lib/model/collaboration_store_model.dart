//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class CollaborationStoreModel {
  /// Returns a new [CollaborationStoreModel] instance.
  CollaborationStoreModel({
    required this.category,
    required this.coverPhotoUrl,
    required this.defaultTerms,
    required this.id,
    required this.industry,
    required this.name,
    required this.neighborhood,
    required this.regionSido,
    required this.regionSigungu,
    required this.reservationRequired,
  });

  String? category;

  String? coverPhotoUrl;

  OfferTermsModel defaultTerms;

  String id;

  IndustryCategory industry;

  String name;

  String? neighborhood;

  String? regionSido;

  String? regionSigungu;

  /// 예약이 필요한 가게다. A7의 \"방문하고 촬영하기\" 단계 아래에 예약 안내를 보여 준다(설계 7.2, R17).
  bool reservationRequired;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CollaborationStoreModel &&
          other.category == category &&
          other.coverPhotoUrl == coverPhotoUrl &&
          other.defaultTerms == defaultTerms &&
          other.id == id &&
          other.industry == industry &&
          other.name == name &&
          other.neighborhood == neighborhood &&
          other.regionSido == regionSido &&
          other.regionSigungu == regionSigungu &&
          other.reservationRequired == reservationRequired;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (category == null ? 0 : category!.hashCode) +
      (coverPhotoUrl == null ? 0 : coverPhotoUrl!.hashCode) +
      (defaultTerms.hashCode) +
      (id.hashCode) +
      (industry.hashCode) +
      (name.hashCode) +
      (neighborhood == null ? 0 : neighborhood!.hashCode) +
      (regionSido == null ? 0 : regionSido!.hashCode) +
      (regionSigungu == null ? 0 : regionSigungu!.hashCode) +
      (reservationRequired.hashCode);

  @override
  String toString() =>
      'CollaborationStoreModel[category=$category, coverPhotoUrl=$coverPhotoUrl, defaultTerms=$defaultTerms, id=$id, industry=$industry, name=$name, neighborhood=$neighborhood, regionSido=$regionSido, regionSigungu=$regionSigungu, reservationRequired=$reservationRequired]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    if (this.category != null) {
      json[r'category'] = this.category;
    } else {
      json[r'category'] = null;
    }
    if (this.coverPhotoUrl != null) {
      json[r'coverPhotoUrl'] = this.coverPhotoUrl;
    } else {
      json[r'coverPhotoUrl'] = null;
    }
    json[r'defaultTerms'] = this.defaultTerms;
    json[r'id'] = this.id;
    json[r'industry'] = this.industry;
    json[r'name'] = this.name;
    if (this.neighborhood != null) {
      json[r'neighborhood'] = this.neighborhood;
    } else {
      json[r'neighborhood'] = null;
    }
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
    json[r'reservationRequired'] = this.reservationRequired;
    return json;
  }

  /// Returns a new [CollaborationStoreModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static CollaborationStoreModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'category'),
            'Required key "CollaborationStoreModel[category]" is missing from JSON.');
        assert(json.containsKey(r'coverPhotoUrl'),
            'Required key "CollaborationStoreModel[coverPhotoUrl]" is missing from JSON.');
        assert(json.containsKey(r'defaultTerms'),
            'Required key "CollaborationStoreModel[defaultTerms]" is missing from JSON.');
        assert(json[r'defaultTerms'] != null,
            'Required key "CollaborationStoreModel[defaultTerms]" has a null value in JSON.');
        assert(json.containsKey(r'id'),
            'Required key "CollaborationStoreModel[id]" is missing from JSON.');
        assert(json[r'id'] != null,
            'Required key "CollaborationStoreModel[id]" has a null value in JSON.');
        assert(json.containsKey(r'industry'),
            'Required key "CollaborationStoreModel[industry]" is missing from JSON.');
        assert(json[r'industry'] != null,
            'Required key "CollaborationStoreModel[industry]" has a null value in JSON.');
        assert(json.containsKey(r'name'),
            'Required key "CollaborationStoreModel[name]" is missing from JSON.');
        assert(json[r'name'] != null,
            'Required key "CollaborationStoreModel[name]" has a null value in JSON.');
        assert(json.containsKey(r'neighborhood'),
            'Required key "CollaborationStoreModel[neighborhood]" is missing from JSON.');
        assert(json.containsKey(r'regionSido'),
            'Required key "CollaborationStoreModel[regionSido]" is missing from JSON.');
        assert(json.containsKey(r'regionSigungu'),
            'Required key "CollaborationStoreModel[regionSigungu]" is missing from JSON.');
        assert(json.containsKey(r'reservationRequired'),
            'Required key "CollaborationStoreModel[reservationRequired]" is missing from JSON.');
        assert(json[r'reservationRequired'] != null,
            'Required key "CollaborationStoreModel[reservationRequired]" has a null value in JSON.');
        return true;
      }());

      return CollaborationStoreModel(
        category: mapValueOfType<String>(json, r'category'),
        coverPhotoUrl: mapValueOfType<String>(json, r'coverPhotoUrl'),
        defaultTerms: OfferTermsModel.fromJson(json[r'defaultTerms'])!,
        id: mapValueOfType<String>(json, r'id')!,
        industry: IndustryCategory.fromJson(json[r'industry'])!,
        name: mapValueOfType<String>(json, r'name')!,
        neighborhood: mapValueOfType<String>(json, r'neighborhood'),
        regionSido: mapValueOfType<String>(json, r'regionSido'),
        regionSigungu: mapValueOfType<String>(json, r'regionSigungu'),
        reservationRequired:
            mapValueOfType<bool>(json, r'reservationRequired')!,
      );
    }
    return null;
  }

  static List<CollaborationStoreModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <CollaborationStoreModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = CollaborationStoreModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, CollaborationStoreModel> mapFromJson(dynamic json) {
    final map = <String, CollaborationStoreModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = CollaborationStoreModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of CollaborationStoreModel-objects as value to a dart map
  static Map<String, List<CollaborationStoreModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<CollaborationStoreModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = CollaborationStoreModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'category',
    'coverPhotoUrl',
    'defaultTerms',
    'id',
    'industry',
    'name',
    'neighborhood',
    'regionSido',
    'regionSigungu',
    'reservationRequired',
  };
}
