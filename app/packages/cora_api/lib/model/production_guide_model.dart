//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class ProductionGuideModel {
  /// Returns a new [ProductionGuideModel] instance.
  ProductionGuideModel({
    this.brandDecides = const [],
    required this.canEdit,
    required this.canRequestRevision,
    required this.collaborationId,
    this.creatorDecides = const [],
    required this.draftSavedAt,
    required this.hasUnsharedChanges,
    required this.myRole,
    required this.revisionRequested,
    this.scenes = const [],
    required this.sharedAt,
    required this.termsVersion,
    required this.title,
  });

  /// \"브랜드가 정해요\" 열.
  List<String> brandDecides;

  /// 지금 나만 보는 초안 저장과 검토 요청을 할 수 있다.
  bool canEdit;

  /// 브랜드가 지금 방향 수정을 요청할 수 있다.
  bool canRequestRevision;

  String collaborationId;

  /// \"내가 정해요\" 열.
  List<String> creatorDecides;

  /// 나만 보는 초안을 마지막으로 저장한 시각. 브랜드에게는 늘 null.
  DateTime? draftSavedAt;

  /// 작업본이 브랜드에게 보낸 사본과 다르다(보낸 적이 없으면 장면이 있는 한 true). 브랜드에게는 늘 false.
  bool hasUnsharedChanges;

  /// 내 쪽. COMMISSIONER는 맡긴 쪽(브랜드), CREATOR는 크리에이터.
  CollaborationRole myRole;

  /// 브랜드가 방향 수정을 요청한 적이 있다.
  bool revisionRequested;

  /// 장면 흐름 제안. 크리에이터에게는 작업본, 브랜드에게는 검토 요청으로 보낸 사본(요청 전이면 빈 배열).
  List<String> scenes;

  /// 브랜드에 검토 요청한 시각. 요청 전이면 null.
  DateTime? sharedAt;

  /// 합의 버전. 계약에 묶인 조건 판본 번호라 계약 뒤에는 바뀌지 않는다.
  int termsVersion;

  /// 그 판본의 콘텐츠 제목.
  String title;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ProductionGuideModel &&
          _deepEquality.equals(other.brandDecides, brandDecides) &&
          other.canEdit == canEdit &&
          other.canRequestRevision == canRequestRevision &&
          other.collaborationId == collaborationId &&
          _deepEquality.equals(other.creatorDecides, creatorDecides) &&
          other.draftSavedAt == draftSavedAt &&
          other.hasUnsharedChanges == hasUnsharedChanges &&
          other.myRole == myRole &&
          other.revisionRequested == revisionRequested &&
          _deepEquality.equals(other.scenes, scenes) &&
          other.sharedAt == sharedAt &&
          other.termsVersion == termsVersion &&
          other.title == title;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (brandDecides.hashCode) +
      (canEdit.hashCode) +
      (canRequestRevision.hashCode) +
      (collaborationId.hashCode) +
      (creatorDecides.hashCode) +
      (draftSavedAt == null ? 0 : draftSavedAt!.hashCode) +
      (hasUnsharedChanges.hashCode) +
      (myRole.hashCode) +
      (revisionRequested.hashCode) +
      (scenes.hashCode) +
      (sharedAt == null ? 0 : sharedAt!.hashCode) +
      (termsVersion.hashCode) +
      (title.hashCode);

  @override
  String toString() =>
      'ProductionGuideModel[brandDecides=$brandDecides, canEdit=$canEdit, canRequestRevision=$canRequestRevision, collaborationId=$collaborationId, creatorDecides=$creatorDecides, draftSavedAt=$draftSavedAt, hasUnsharedChanges=$hasUnsharedChanges, myRole=$myRole, revisionRequested=$revisionRequested, scenes=$scenes, sharedAt=$sharedAt, termsVersion=$termsVersion, title=$title]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'brandDecides'] = this.brandDecides;
    json[r'canEdit'] = this.canEdit;
    json[r'canRequestRevision'] = this.canRequestRevision;
    json[r'collaborationId'] = this.collaborationId;
    json[r'creatorDecides'] = this.creatorDecides;
    if (this.draftSavedAt != null) {
      json[r'draftSavedAt'] = this.draftSavedAt!.toUtc().toIso8601String();
    } else {
      json[r'draftSavedAt'] = null;
    }
    json[r'hasUnsharedChanges'] = this.hasUnsharedChanges;
    json[r'myRole'] = this.myRole;
    json[r'revisionRequested'] = this.revisionRequested;
    json[r'scenes'] = this.scenes;
    if (this.sharedAt != null) {
      json[r'sharedAt'] = this.sharedAt!.toUtc().toIso8601String();
    } else {
      json[r'sharedAt'] = null;
    }
    json[r'termsVersion'] = this.termsVersion;
    json[r'title'] = this.title;
    return json;
  }

  /// Returns a new [ProductionGuideModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static ProductionGuideModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'brandDecides'),
            'Required key "ProductionGuideModel[brandDecides]" is missing from JSON.');
        assert(json[r'brandDecides'] != null,
            'Required key "ProductionGuideModel[brandDecides]" has a null value in JSON.');
        assert(json.containsKey(r'canEdit'),
            'Required key "ProductionGuideModel[canEdit]" is missing from JSON.');
        assert(json[r'canEdit'] != null,
            'Required key "ProductionGuideModel[canEdit]" has a null value in JSON.');
        assert(json.containsKey(r'canRequestRevision'),
            'Required key "ProductionGuideModel[canRequestRevision]" is missing from JSON.');
        assert(json[r'canRequestRevision'] != null,
            'Required key "ProductionGuideModel[canRequestRevision]" has a null value in JSON.');
        assert(json.containsKey(r'collaborationId'),
            'Required key "ProductionGuideModel[collaborationId]" is missing from JSON.');
        assert(json[r'collaborationId'] != null,
            'Required key "ProductionGuideModel[collaborationId]" has a null value in JSON.');
        assert(json.containsKey(r'creatorDecides'),
            'Required key "ProductionGuideModel[creatorDecides]" is missing from JSON.');
        assert(json[r'creatorDecides'] != null,
            'Required key "ProductionGuideModel[creatorDecides]" has a null value in JSON.');
        assert(json.containsKey(r'draftSavedAt'),
            'Required key "ProductionGuideModel[draftSavedAt]" is missing from JSON.');
        assert(json.containsKey(r'hasUnsharedChanges'),
            'Required key "ProductionGuideModel[hasUnsharedChanges]" is missing from JSON.');
        assert(json[r'hasUnsharedChanges'] != null,
            'Required key "ProductionGuideModel[hasUnsharedChanges]" has a null value in JSON.');
        assert(json.containsKey(r'myRole'),
            'Required key "ProductionGuideModel[myRole]" is missing from JSON.');
        assert(json[r'myRole'] != null,
            'Required key "ProductionGuideModel[myRole]" has a null value in JSON.');
        assert(json.containsKey(r'revisionRequested'),
            'Required key "ProductionGuideModel[revisionRequested]" is missing from JSON.');
        assert(json[r'revisionRequested'] != null,
            'Required key "ProductionGuideModel[revisionRequested]" has a null value in JSON.');
        assert(json.containsKey(r'scenes'),
            'Required key "ProductionGuideModel[scenes]" is missing from JSON.');
        assert(json[r'scenes'] != null,
            'Required key "ProductionGuideModel[scenes]" has a null value in JSON.');
        assert(json.containsKey(r'sharedAt'),
            'Required key "ProductionGuideModel[sharedAt]" is missing from JSON.');
        assert(json.containsKey(r'termsVersion'),
            'Required key "ProductionGuideModel[termsVersion]" is missing from JSON.');
        assert(json[r'termsVersion'] != null,
            'Required key "ProductionGuideModel[termsVersion]" has a null value in JSON.');
        assert(json.containsKey(r'title'),
            'Required key "ProductionGuideModel[title]" is missing from JSON.');
        assert(json[r'title'] != null,
            'Required key "ProductionGuideModel[title]" has a null value in JSON.');
        return true;
      }());

      return ProductionGuideModel(
        brandDecides: json[r'brandDecides'] is Iterable
            ? (json[r'brandDecides'] as Iterable)
                .cast<String>()
                .toList(growable: false)
            : const [],
        canEdit: mapValueOfType<bool>(json, r'canEdit')!,
        canRequestRevision: mapValueOfType<bool>(json, r'canRequestRevision')!,
        collaborationId: mapValueOfType<String>(json, r'collaborationId')!,
        creatorDecides: json[r'creatorDecides'] is Iterable
            ? (json[r'creatorDecides'] as Iterable)
                .cast<String>()
                .toList(growable: false)
            : const [],
        draftSavedAt: mapDateTime(json, r'draftSavedAt', r''),
        hasUnsharedChanges: mapValueOfType<bool>(json, r'hasUnsharedChanges')!,
        myRole: CollaborationRole.fromJson(json[r'myRole'])!,
        revisionRequested: mapValueOfType<bool>(json, r'revisionRequested')!,
        scenes: json[r'scenes'] is Iterable
            ? (json[r'scenes'] as Iterable)
                .cast<String>()
                .toList(growable: false)
            : const [],
        sharedAt: mapDateTime(json, r'sharedAt', r''),
        termsVersion: mapValueOfType<int>(json, r'termsVersion')!,
        title: mapValueOfType<String>(json, r'title')!,
      );
    }
    return null;
  }

  static List<ProductionGuideModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <ProductionGuideModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = ProductionGuideModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, ProductionGuideModel> mapFromJson(dynamic json) {
    final map = <String, ProductionGuideModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = ProductionGuideModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of ProductionGuideModel-objects as value to a dart map
  static Map<String, List<ProductionGuideModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<ProductionGuideModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = ProductionGuideModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'brandDecides',
    'canEdit',
    'canRequestRevision',
    'collaborationId',
    'creatorDecides',
    'draftSavedAt',
    'hasUnsharedChanges',
    'myRole',
    'revisionRequested',
    'scenes',
    'sharedAt',
    'termsVersion',
    'title',
  };
}
