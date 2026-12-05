//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class ReceivedOfferModel {
  /// Returns a new [ReceivedOfferModel] instance.
  ReceivedOfferModel({
    required this.bestShootingTime,
    required this.canUndoDecline,
    required this.collaborationId,
    required this.deliveryDueDate,
    required this.id,
    required this.kind,
    required this.myTurn,
    required this.needsInstagram,
    required this.receivedAt,
    required this.requiredConnection,
    required this.respondDueAt,
    required this.store,
    required this.storeIntro,
    required this.terms,
    required this.version,
    required this.view,
  });

  String? bestShootingTime;

  /// 방금 거절해 30초 안에 되돌릴 수 있으면 true.
  bool canUndoDecline;

  /// 수락돼 만들어진 협업의 id. 수락 전이면 null.
  String? collaborationId;

  /// 최신 판본의 합의 납품일(한국 날짜, YYYY-MM-DD). 비어 있으면 결제 후 14일이라 null이다.
  String? deliveryDueDate;

  String id;

  /// 오퍼의 종류. STANDARD: 보통 오퍼. BID: 빠른 입찰(응답 기한 2일, 조건을 바꿀 수 없어 수락·거절만 한다).
  OfferKind kind;

  /// 크리에이터가 응답할 차례이면 true. 답을 기다리는 오퍼에만 해당한다.
  bool myTurn;

  /// 릴스·카드뉴스의 조회수 보상을 받으려면 인스타그램 연동이 필요한데 아직 연동하지 않았으면 true. true인 오퍼는 수락할 수 없다. 기다리는 중(WAITING)이 아닌 오퍼는 항상 false.
  bool needsInstagram;

  /// 도착한 시각(ISO 8601).
  DateTime receivedAt;

  /// 이 오퍼를 수락하려면 연결해야 하는 계정. 기다리는 중(WAITING)이 아니면 null.
  RequiredConnection? requiredConnection;

  /// 가장 새 판본의 응답 기한(ISO 8601). 이 시각이 지나면 만료된다. 입찰은 받은 때부터 2일, 보통 오퍼는 7일이다.
  DateTime respondDueAt;

  StoreSummaryModel store;

  String? storeIntro;

  OfferTermsModel terms;

  /// 최신 판본의 번호. 수락은 이 번호와 함께 보낸다.
  int version;

  /// 크리에이터에게 보이는 상태. 거절은 바로 DECLINED로 보인다.
  OfferView view;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ReceivedOfferModel &&
          other.bestShootingTime == bestShootingTime &&
          other.canUndoDecline == canUndoDecline &&
          other.collaborationId == collaborationId &&
          other.deliveryDueDate == deliveryDueDate &&
          other.id == id &&
          other.kind == kind &&
          other.myTurn == myTurn &&
          other.needsInstagram == needsInstagram &&
          other.receivedAt == receivedAt &&
          other.requiredConnection == requiredConnection &&
          other.respondDueAt == respondDueAt &&
          other.store == store &&
          other.storeIntro == storeIntro &&
          other.terms == terms &&
          other.version == version &&
          other.view == view;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (bestShootingTime == null ? 0 : bestShootingTime!.hashCode) +
      (canUndoDecline.hashCode) +
      (collaborationId == null ? 0 : collaborationId!.hashCode) +
      (deliveryDueDate == null ? 0 : deliveryDueDate!.hashCode) +
      (id.hashCode) +
      (kind.hashCode) +
      (myTurn.hashCode) +
      (needsInstagram.hashCode) +
      (receivedAt.hashCode) +
      (requiredConnection == null ? 0 : requiredConnection!.hashCode) +
      (respondDueAt.hashCode) +
      (store.hashCode) +
      (storeIntro == null ? 0 : storeIntro!.hashCode) +
      (terms.hashCode) +
      (version.hashCode) +
      (view.hashCode);

  @override
  String toString() =>
      'ReceivedOfferModel[bestShootingTime=$bestShootingTime, canUndoDecline=$canUndoDecline, collaborationId=$collaborationId, deliveryDueDate=$deliveryDueDate, id=$id, kind=$kind, myTurn=$myTurn, needsInstagram=$needsInstagram, receivedAt=$receivedAt, requiredConnection=$requiredConnection, respondDueAt=$respondDueAt, store=$store, storeIntro=$storeIntro, terms=$terms, version=$version, view=$view]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    if (this.bestShootingTime != null) {
      json[r'bestShootingTime'] = this.bestShootingTime;
    } else {
      json[r'bestShootingTime'] = null;
    }
    json[r'canUndoDecline'] = this.canUndoDecline;
    if (this.collaborationId != null) {
      json[r'collaborationId'] = this.collaborationId;
    } else {
      json[r'collaborationId'] = null;
    }
    if (this.deliveryDueDate != null) {
      json[r'deliveryDueDate'] = this.deliveryDueDate;
    } else {
      json[r'deliveryDueDate'] = null;
    }
    json[r'id'] = this.id;
    json[r'kind'] = this.kind;
    json[r'myTurn'] = this.myTurn;
    json[r'needsInstagram'] = this.needsInstagram;
    json[r'receivedAt'] = this.receivedAt.toUtc().toIso8601String();
    if (this.requiredConnection != null) {
      json[r'requiredConnection'] = this.requiredConnection;
    } else {
      json[r'requiredConnection'] = null;
    }
    json[r'respondDueAt'] = this.respondDueAt.toUtc().toIso8601String();
    json[r'store'] = this.store;
    if (this.storeIntro != null) {
      json[r'storeIntro'] = this.storeIntro;
    } else {
      json[r'storeIntro'] = null;
    }
    json[r'terms'] = this.terms;
    json[r'version'] = this.version;
    json[r'view'] = this.view;
    return json;
  }

  /// Returns a new [ReceivedOfferModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static ReceivedOfferModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'bestShootingTime'),
            'Required key "ReceivedOfferModel[bestShootingTime]" is missing from JSON.');
        assert(json.containsKey(r'canUndoDecline'),
            'Required key "ReceivedOfferModel[canUndoDecline]" is missing from JSON.');
        assert(json[r'canUndoDecline'] != null,
            'Required key "ReceivedOfferModel[canUndoDecline]" has a null value in JSON.');
        assert(json.containsKey(r'collaborationId'),
            'Required key "ReceivedOfferModel[collaborationId]" is missing from JSON.');
        assert(json.containsKey(r'deliveryDueDate'),
            'Required key "ReceivedOfferModel[deliveryDueDate]" is missing from JSON.');
        assert(json.containsKey(r'id'),
            'Required key "ReceivedOfferModel[id]" is missing from JSON.');
        assert(json[r'id'] != null,
            'Required key "ReceivedOfferModel[id]" has a null value in JSON.');
        assert(json.containsKey(r'kind'),
            'Required key "ReceivedOfferModel[kind]" is missing from JSON.');
        assert(json[r'kind'] != null,
            'Required key "ReceivedOfferModel[kind]" has a null value in JSON.');
        assert(json.containsKey(r'myTurn'),
            'Required key "ReceivedOfferModel[myTurn]" is missing from JSON.');
        assert(json[r'myTurn'] != null,
            'Required key "ReceivedOfferModel[myTurn]" has a null value in JSON.');
        assert(json.containsKey(r'needsInstagram'),
            'Required key "ReceivedOfferModel[needsInstagram]" is missing from JSON.');
        assert(json[r'needsInstagram'] != null,
            'Required key "ReceivedOfferModel[needsInstagram]" has a null value in JSON.');
        assert(json.containsKey(r'receivedAt'),
            'Required key "ReceivedOfferModel[receivedAt]" is missing from JSON.');
        assert(json[r'receivedAt'] != null,
            'Required key "ReceivedOfferModel[receivedAt]" has a null value in JSON.');
        assert(json.containsKey(r'requiredConnection'),
            'Required key "ReceivedOfferModel[requiredConnection]" is missing from JSON.');
        assert(json.containsKey(r'respondDueAt'),
            'Required key "ReceivedOfferModel[respondDueAt]" is missing from JSON.');
        assert(json[r'respondDueAt'] != null,
            'Required key "ReceivedOfferModel[respondDueAt]" has a null value in JSON.');
        assert(json.containsKey(r'store'),
            'Required key "ReceivedOfferModel[store]" is missing from JSON.');
        assert(json[r'store'] != null,
            'Required key "ReceivedOfferModel[store]" has a null value in JSON.');
        assert(json.containsKey(r'storeIntro'),
            'Required key "ReceivedOfferModel[storeIntro]" is missing from JSON.');
        assert(json.containsKey(r'terms'),
            'Required key "ReceivedOfferModel[terms]" is missing from JSON.');
        assert(json[r'terms'] != null,
            'Required key "ReceivedOfferModel[terms]" has a null value in JSON.');
        assert(json.containsKey(r'version'),
            'Required key "ReceivedOfferModel[version]" is missing from JSON.');
        assert(json[r'version'] != null,
            'Required key "ReceivedOfferModel[version]" has a null value in JSON.');
        assert(json.containsKey(r'view'),
            'Required key "ReceivedOfferModel[view]" is missing from JSON.');
        assert(json[r'view'] != null,
            'Required key "ReceivedOfferModel[view]" has a null value in JSON.');
        return true;
      }());

      return ReceivedOfferModel(
        bestShootingTime: mapValueOfType<String>(json, r'bestShootingTime'),
        canUndoDecline: mapValueOfType<bool>(json, r'canUndoDecline')!,
        collaborationId: mapValueOfType<String>(json, r'collaborationId'),
        deliveryDueDate: mapValueOfType<String>(json, r'deliveryDueDate'),
        id: mapValueOfType<String>(json, r'id')!,
        kind: OfferKind.fromJson(json[r'kind'])!,
        myTurn: mapValueOfType<bool>(json, r'myTurn')!,
        needsInstagram: mapValueOfType<bool>(json, r'needsInstagram')!,
        receivedAt: mapDateTime(json, r'receivedAt', r'')!,
        requiredConnection:
            RequiredConnection.fromJson(json[r'requiredConnection']),
        respondDueAt: mapDateTime(json, r'respondDueAt', r'')!,
        store: StoreSummaryModel.fromJson(json[r'store'])!,
        storeIntro: mapValueOfType<String>(json, r'storeIntro'),
        terms: OfferTermsModel.fromJson(json[r'terms'])!,
        version: mapValueOfType<int>(json, r'version')!,
        view: OfferView.fromJson(json[r'view'])!,
      );
    }
    return null;
  }

  static List<ReceivedOfferModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <ReceivedOfferModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = ReceivedOfferModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, ReceivedOfferModel> mapFromJson(dynamic json) {
    final map = <String, ReceivedOfferModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = ReceivedOfferModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of ReceivedOfferModel-objects as value to a dart map
  static Map<String, List<ReceivedOfferModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<ReceivedOfferModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = ReceivedOfferModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'bestShootingTime',
    'canUndoDecline',
    'collaborationId',
    'deliveryDueDate',
    'id',
    'kind',
    'myTurn',
    'needsInstagram',
    'receivedAt',
    'requiredConnection',
    'respondDueAt',
    'store',
    'storeIntro',
    'terms',
    'version',
    'view',
  };
}
