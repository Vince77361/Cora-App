//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class KeepEntryModel {
  /// Returns a new [KeepEntryModel] instance.
  KeepEntryModel({
    required this.availableFrom,
    required this.canMakeGreeting,
    required this.collaborationId,
    required this.contextLabel,
    required this.conversationId,
    required this.counterpart,
    required this.dropReason,
    required this.endedAt,
    required this.hasContract,
    required this.hasRetrospective,
    required this.hopeFee,
    required this.id,
    required this.kind,
    required this.nextAction,
    required this.wantAgain,
  });

  /// 다음에 가능한 날(YYYY-MM-DD).
  DateTime? availableFrom;

  /// 재협업 메시지를 만들 수 있다. 대화방이 닫혔으면(차단 등) false.
  bool canMakeGreeting;

  String collaborationId;

  /// 어떤 협업이었는지 한 줄(캠페인 한 줄, 가게 협업은 가게 이름). 상태 문구에는 쓰지 않는다.
  String contextLabel;

  /// 그 협업의 대화방.
  String conversationId;

  KeepCounterpartModel counterpart;

  /// 무산 사유. 그만둔 본인의 줄에만 고른 사유가 있고 상대의 줄은 ENDED_BY_OTHER다. 완료한 협업이면 null.
  KeepDropReason? dropReason;

  DateTime endedAt;

  /// 체결된 계약이 있어 \"계약 보기\"를 열 수 있다.
  bool hasContract;

  /// 내가 이 협업에 회고를 남겼다.
  bool hasRetrospective;

  /// 희망 제작비(원). 1만 원 단위.
  int? hopeFee;

  String id;

  /// COMPLETED: 완료한 협업, DROPPED: 무산된 상대.
  KeepKind kind;

  /// 줄에서 바로 할 수 있는 다음 걸음. 상대가 보이지 않거나(차단 등) 열린 오퍼·지원·끝나지 않은 협업이 있거나 진행 중인 캠페인이 없으면 null.
  KeepNextActionModel? nextAction;

  /// 회고에서 고른 답. \"새 제안 만들기\"면 true, \"이번만 할래요\"면 false, 회고가 없으면 null.
  bool? wantAgain;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is KeepEntryModel &&
          other.availableFrom == availableFrom &&
          other.canMakeGreeting == canMakeGreeting &&
          other.collaborationId == collaborationId &&
          other.contextLabel == contextLabel &&
          other.conversationId == conversationId &&
          other.counterpart == counterpart &&
          other.dropReason == dropReason &&
          other.endedAt == endedAt &&
          other.hasContract == hasContract &&
          other.hasRetrospective == hasRetrospective &&
          other.hopeFee == hopeFee &&
          other.id == id &&
          other.kind == kind &&
          other.nextAction == nextAction &&
          other.wantAgain == wantAgain;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (availableFrom == null ? 0 : availableFrom!.hashCode) +
      (canMakeGreeting.hashCode) +
      (collaborationId.hashCode) +
      (contextLabel.hashCode) +
      (conversationId.hashCode) +
      (counterpart.hashCode) +
      (dropReason == null ? 0 : dropReason!.hashCode) +
      (endedAt.hashCode) +
      (hasContract.hashCode) +
      (hasRetrospective.hashCode) +
      (hopeFee == null ? 0 : hopeFee!.hashCode) +
      (id.hashCode) +
      (kind.hashCode) +
      (nextAction == null ? 0 : nextAction!.hashCode) +
      (wantAgain == null ? 0 : wantAgain!.hashCode);

  @override
  String toString() =>
      'KeepEntryModel[availableFrom=$availableFrom, canMakeGreeting=$canMakeGreeting, collaborationId=$collaborationId, contextLabel=$contextLabel, conversationId=$conversationId, counterpart=$counterpart, dropReason=$dropReason, endedAt=$endedAt, hasContract=$hasContract, hasRetrospective=$hasRetrospective, hopeFee=$hopeFee, id=$id, kind=$kind, nextAction=$nextAction, wantAgain=$wantAgain]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    if (this.availableFrom != null) {
      json[r'availableFrom'] = _dateFormatter.format(this.availableFrom!);
    } else {
      json[r'availableFrom'] = null;
    }
    json[r'canMakeGreeting'] = this.canMakeGreeting;
    json[r'collaborationId'] = this.collaborationId;
    json[r'contextLabel'] = this.contextLabel;
    json[r'conversationId'] = this.conversationId;
    json[r'counterpart'] = this.counterpart;
    if (this.dropReason != null) {
      json[r'dropReason'] = this.dropReason;
    } else {
      json[r'dropReason'] = null;
    }
    json[r'endedAt'] = this.endedAt.toUtc().toIso8601String();
    json[r'hasContract'] = this.hasContract;
    json[r'hasRetrospective'] = this.hasRetrospective;
    if (this.hopeFee != null) {
      json[r'hopeFee'] = this.hopeFee;
    } else {
      json[r'hopeFee'] = null;
    }
    json[r'id'] = this.id;
    json[r'kind'] = this.kind;
    if (this.nextAction != null) {
      json[r'nextAction'] = this.nextAction;
    } else {
      json[r'nextAction'] = null;
    }
    if (this.wantAgain != null) {
      json[r'wantAgain'] = this.wantAgain;
    } else {
      json[r'wantAgain'] = null;
    }
    return json;
  }

  /// Returns a new [KeepEntryModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static KeepEntryModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'availableFrom'),
            'Required key "KeepEntryModel[availableFrom]" is missing from JSON.');
        assert(json.containsKey(r'canMakeGreeting'),
            'Required key "KeepEntryModel[canMakeGreeting]" is missing from JSON.');
        assert(json[r'canMakeGreeting'] != null,
            'Required key "KeepEntryModel[canMakeGreeting]" has a null value in JSON.');
        assert(json.containsKey(r'collaborationId'),
            'Required key "KeepEntryModel[collaborationId]" is missing from JSON.');
        assert(json[r'collaborationId'] != null,
            'Required key "KeepEntryModel[collaborationId]" has a null value in JSON.');
        assert(json.containsKey(r'contextLabel'),
            'Required key "KeepEntryModel[contextLabel]" is missing from JSON.');
        assert(json[r'contextLabel'] != null,
            'Required key "KeepEntryModel[contextLabel]" has a null value in JSON.');
        assert(json.containsKey(r'conversationId'),
            'Required key "KeepEntryModel[conversationId]" is missing from JSON.');
        assert(json[r'conversationId'] != null,
            'Required key "KeepEntryModel[conversationId]" has a null value in JSON.');
        assert(json.containsKey(r'counterpart'),
            'Required key "KeepEntryModel[counterpart]" is missing from JSON.');
        assert(json[r'counterpart'] != null,
            'Required key "KeepEntryModel[counterpart]" has a null value in JSON.');
        assert(json.containsKey(r'dropReason'),
            'Required key "KeepEntryModel[dropReason]" is missing from JSON.');
        assert(json.containsKey(r'endedAt'),
            'Required key "KeepEntryModel[endedAt]" is missing from JSON.');
        assert(json[r'endedAt'] != null,
            'Required key "KeepEntryModel[endedAt]" has a null value in JSON.');
        assert(json.containsKey(r'hasContract'),
            'Required key "KeepEntryModel[hasContract]" is missing from JSON.');
        assert(json[r'hasContract'] != null,
            'Required key "KeepEntryModel[hasContract]" has a null value in JSON.');
        assert(json.containsKey(r'hasRetrospective'),
            'Required key "KeepEntryModel[hasRetrospective]" is missing from JSON.');
        assert(json[r'hasRetrospective'] != null,
            'Required key "KeepEntryModel[hasRetrospective]" has a null value in JSON.');
        assert(json.containsKey(r'hopeFee'),
            'Required key "KeepEntryModel[hopeFee]" is missing from JSON.');
        assert(json.containsKey(r'id'),
            'Required key "KeepEntryModel[id]" is missing from JSON.');
        assert(json[r'id'] != null,
            'Required key "KeepEntryModel[id]" has a null value in JSON.');
        assert(json.containsKey(r'kind'),
            'Required key "KeepEntryModel[kind]" is missing from JSON.');
        assert(json[r'kind'] != null,
            'Required key "KeepEntryModel[kind]" has a null value in JSON.');
        assert(json.containsKey(r'nextAction'),
            'Required key "KeepEntryModel[nextAction]" is missing from JSON.');
        assert(json.containsKey(r'wantAgain'),
            'Required key "KeepEntryModel[wantAgain]" is missing from JSON.');
        return true;
      }());

      return KeepEntryModel(
        availableFrom: mapDateTime(json, r'availableFrom', r''),
        canMakeGreeting: mapValueOfType<bool>(json, r'canMakeGreeting')!,
        collaborationId: mapValueOfType<String>(json, r'collaborationId')!,
        contextLabel: mapValueOfType<String>(json, r'contextLabel')!,
        conversationId: mapValueOfType<String>(json, r'conversationId')!,
        counterpart: KeepCounterpartModel.fromJson(json[r'counterpart'])!,
        dropReason: KeepDropReason.fromJson(json[r'dropReason']),
        endedAt: mapDateTime(json, r'endedAt', r'')!,
        hasContract: mapValueOfType<bool>(json, r'hasContract')!,
        hasRetrospective: mapValueOfType<bool>(json, r'hasRetrospective')!,
        hopeFee: mapValueOfType<int>(json, r'hopeFee'),
        id: mapValueOfType<String>(json, r'id')!,
        kind: KeepKind.fromJson(json[r'kind'])!,
        nextAction: KeepNextActionModel.fromJson(json[r'nextAction']),
        wantAgain: mapValueOfType<bool>(json, r'wantAgain'),
      );
    }
    return null;
  }

  static List<KeepEntryModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <KeepEntryModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = KeepEntryModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, KeepEntryModel> mapFromJson(dynamic json) {
    final map = <String, KeepEntryModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = KeepEntryModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of KeepEntryModel-objects as value to a dart map
  static Map<String, List<KeepEntryModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<KeepEntryModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = KeepEntryModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'availableFrom',
    'canMakeGreeting',
    'collaborationId',
    'contextLabel',
    'conversationId',
    'counterpart',
    'dropReason',
    'endedAt',
    'hasContract',
    'hasRetrospective',
    'hopeFee',
    'id',
    'kind',
    'nextAction',
    'wantAgain',
  };
}
