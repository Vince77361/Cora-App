//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class RetrospectiveModel {
  /// Returns a new [RetrospectiveModel] instance.
  RetrospectiveModel({
    this.changePoints = const [],
    required this.collaborationId,
    required this.counterpartName,
    this.goodPoints = const [],
    required this.newProposal,
    required this.nextAvailableFrom,
    required this.nextHopeFee,
    required this.updatedAt,
    required this.wantAgain,
  });

  List<RetroChip> changePoints;

  String collaborationId;

  /// 상대 이름: 크리에이터에게는 가게나 브랜드 이름, 맡긴 쪽에게는 크리에이터의 활동 이름.
  String counterpartName;

  List<RetroChip> goodPoints;

  /// \"새 제안 만들기\"가 열 곳. 보관함의 \"다음 걸음\"과 같은 규칙으로 정한다: 상대가 보이지 않거나(차단 등) 열린 오퍼·지원·끝나지 않은 협업이 있거나 진행 중인 캠페인이 없으면 null이다.
  NewProposalTargetModel? newProposal;

  DateTime? nextAvailableFrom;

  int? nextHopeFee;

  DateTime updatedAt;

  /// \"새 제안 만들기\"면 true, \"이번만 할래요\"면 false.
  bool wantAgain;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is RetrospectiveModel &&
          _deepEquality.equals(other.changePoints, changePoints) &&
          other.collaborationId == collaborationId &&
          other.counterpartName == counterpartName &&
          _deepEquality.equals(other.goodPoints, goodPoints) &&
          other.newProposal == newProposal &&
          other.nextAvailableFrom == nextAvailableFrom &&
          other.nextHopeFee == nextHopeFee &&
          other.updatedAt == updatedAt &&
          other.wantAgain == wantAgain;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (changePoints.hashCode) +
      (collaborationId.hashCode) +
      (counterpartName.hashCode) +
      (goodPoints.hashCode) +
      (newProposal == null ? 0 : newProposal!.hashCode) +
      (nextAvailableFrom == null ? 0 : nextAvailableFrom!.hashCode) +
      (nextHopeFee == null ? 0 : nextHopeFee!.hashCode) +
      (updatedAt.hashCode) +
      (wantAgain.hashCode);

  @override
  String toString() =>
      'RetrospectiveModel[changePoints=$changePoints, collaborationId=$collaborationId, counterpartName=$counterpartName, goodPoints=$goodPoints, newProposal=$newProposal, nextAvailableFrom=$nextAvailableFrom, nextHopeFee=$nextHopeFee, updatedAt=$updatedAt, wantAgain=$wantAgain]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'changePoints'] = this.changePoints;
    json[r'collaborationId'] = this.collaborationId;
    json[r'counterpartName'] = this.counterpartName;
    json[r'goodPoints'] = this.goodPoints;
    if (this.newProposal != null) {
      json[r'newProposal'] = this.newProposal;
    } else {
      json[r'newProposal'] = null;
    }
    if (this.nextAvailableFrom != null) {
      json[r'nextAvailableFrom'] =
          _dateFormatter.format(this.nextAvailableFrom!);
    } else {
      json[r'nextAvailableFrom'] = null;
    }
    if (this.nextHopeFee != null) {
      json[r'nextHopeFee'] = this.nextHopeFee;
    } else {
      json[r'nextHopeFee'] = null;
    }
    json[r'updatedAt'] = this.updatedAt.toUtc().toIso8601String();
    json[r'wantAgain'] = this.wantAgain;
    return json;
  }

  /// Returns a new [RetrospectiveModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static RetrospectiveModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'changePoints'),
            'Required key "RetrospectiveModel[changePoints]" is missing from JSON.');
        assert(json[r'changePoints'] != null,
            'Required key "RetrospectiveModel[changePoints]" has a null value in JSON.');
        assert(json.containsKey(r'collaborationId'),
            'Required key "RetrospectiveModel[collaborationId]" is missing from JSON.');
        assert(json[r'collaborationId'] != null,
            'Required key "RetrospectiveModel[collaborationId]" has a null value in JSON.');
        assert(json.containsKey(r'counterpartName'),
            'Required key "RetrospectiveModel[counterpartName]" is missing from JSON.');
        assert(json[r'counterpartName'] != null,
            'Required key "RetrospectiveModel[counterpartName]" has a null value in JSON.');
        assert(json.containsKey(r'goodPoints'),
            'Required key "RetrospectiveModel[goodPoints]" is missing from JSON.');
        assert(json[r'goodPoints'] != null,
            'Required key "RetrospectiveModel[goodPoints]" has a null value in JSON.');
        assert(json.containsKey(r'newProposal'),
            'Required key "RetrospectiveModel[newProposal]" is missing from JSON.');
        assert(json.containsKey(r'nextAvailableFrom'),
            'Required key "RetrospectiveModel[nextAvailableFrom]" is missing from JSON.');
        assert(json.containsKey(r'nextHopeFee'),
            'Required key "RetrospectiveModel[nextHopeFee]" is missing from JSON.');
        assert(json.containsKey(r'updatedAt'),
            'Required key "RetrospectiveModel[updatedAt]" is missing from JSON.');
        assert(json[r'updatedAt'] != null,
            'Required key "RetrospectiveModel[updatedAt]" has a null value in JSON.');
        assert(json.containsKey(r'wantAgain'),
            'Required key "RetrospectiveModel[wantAgain]" is missing from JSON.');
        assert(json[r'wantAgain'] != null,
            'Required key "RetrospectiveModel[wantAgain]" has a null value in JSON.');
        return true;
      }());

      return RetrospectiveModel(
        changePoints: RetroChip.listFromJson(json[r'changePoints']),
        collaborationId: mapValueOfType<String>(json, r'collaborationId')!,
        counterpartName: mapValueOfType<String>(json, r'counterpartName')!,
        goodPoints: RetroChip.listFromJson(json[r'goodPoints']),
        newProposal: NewProposalTargetModel.fromJson(json[r'newProposal']),
        nextAvailableFrom: mapDateTime(json, r'nextAvailableFrom', r''),
        nextHopeFee: mapValueOfType<int>(json, r'nextHopeFee'),
        updatedAt: mapDateTime(json, r'updatedAt', r'')!,
        wantAgain: mapValueOfType<bool>(json, r'wantAgain')!,
      );
    }
    return null;
  }

  static List<RetrospectiveModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <RetrospectiveModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = RetrospectiveModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, RetrospectiveModel> mapFromJson(dynamic json) {
    final map = <String, RetrospectiveModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = RetrospectiveModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of RetrospectiveModel-objects as value to a dart map
  static Map<String, List<RetrospectiveModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<RetrospectiveModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = RetrospectiveModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'changePoints',
    'collaborationId',
    'counterpartName',
    'goodPoints',
    'newProposal',
    'nextAvailableFrom',
    'nextHopeFee',
    'updatedAt',
    'wantAgain',
  };
}
