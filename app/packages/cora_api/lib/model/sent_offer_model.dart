//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class SentOfferModel {
  /// Returns a new [SentOfferModel] instance.
  SentOfferModel({
    required this.bidAmount,
    required this.collaborationId,
    required this.creator,
    required this.id,
    required this.kind,
    required this.myTurn,
    required this.paymentDaysLeft,
    required this.seenAt,
    required this.seenByCounterpart,
    required this.sentAt,
    required this.terms,
    required this.version,
    required this.view,
  });

  /// 빠른 입찰의 금액(원, 조회수 수당 상한과 같다). 보통 오퍼면 null.
  int? bidAmount;

  /// 수락돼 만들어진 협업의 id. 수락 전이면 null.
  String? collaborationId;

  CreatorSummaryModel creator;

  String id;

  /// 오퍼의 종류. STANDARD: 보통 오퍼. BID: 빠른 입찰(응답 기한 2일, 새 판본을 받지 않는다).
  OfferKind kind;

  /// 사장님이 응답할 차례이면 true. 답을 기다리는 오퍼에만 해당한다.
  bool myTurn;

  /// 수락됐고 아직 결제 기한 전일 때 남은 날(올림). 아니면 null.
  int? paymentDaysLeft;

  /// 받는 쪽이 최신 판본을 처음 본 시각(ISO 8601). seenByCounterpart가 false면 null.
  DateTime? seenAt;

  /// 받는 쪽이 최신 판본을 봤으면 true(\"상대가 봤어요\"). 최신 판본을 쓴 쪽에게만 값이 있고, 받는 쪽에게는 늘 false다. 새 판본이 나오면 다시 false가 된다.
  bool seenByCounterpart;

  /// 보낸 시각(ISO 8601).
  DateTime sentAt;

  OfferTermsModel terms;

  /// 최신 판본의 번호. 수락은 이 번호와 함께 보낸다.
  int version;

  /// 사장님에게 보이는 상태. 거절은 30초가 지나야 DECLINED로 보이고 그전에는 WAITING이다.
  OfferView view;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is SentOfferModel &&
          other.bidAmount == bidAmount &&
          other.collaborationId == collaborationId &&
          other.creator == creator &&
          other.id == id &&
          other.kind == kind &&
          other.myTurn == myTurn &&
          other.paymentDaysLeft == paymentDaysLeft &&
          other.seenAt == seenAt &&
          other.seenByCounterpart == seenByCounterpart &&
          other.sentAt == sentAt &&
          other.terms == terms &&
          other.version == version &&
          other.view == view;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (bidAmount == null ? 0 : bidAmount!.hashCode) +
      (collaborationId == null ? 0 : collaborationId!.hashCode) +
      (creator.hashCode) +
      (id.hashCode) +
      (kind.hashCode) +
      (myTurn.hashCode) +
      (paymentDaysLeft == null ? 0 : paymentDaysLeft!.hashCode) +
      (seenAt == null ? 0 : seenAt!.hashCode) +
      (seenByCounterpart.hashCode) +
      (sentAt.hashCode) +
      (terms.hashCode) +
      (version.hashCode) +
      (view.hashCode);

  @override
  String toString() =>
      'SentOfferModel[bidAmount=$bidAmount, collaborationId=$collaborationId, creator=$creator, id=$id, kind=$kind, myTurn=$myTurn, paymentDaysLeft=$paymentDaysLeft, seenAt=$seenAt, seenByCounterpart=$seenByCounterpart, sentAt=$sentAt, terms=$terms, version=$version, view=$view]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    if (this.bidAmount != null) {
      json[r'bidAmount'] = this.bidAmount;
    } else {
      json[r'bidAmount'] = null;
    }
    if (this.collaborationId != null) {
      json[r'collaborationId'] = this.collaborationId;
    } else {
      json[r'collaborationId'] = null;
    }
    json[r'creator'] = this.creator;
    json[r'id'] = this.id;
    json[r'kind'] = this.kind;
    json[r'myTurn'] = this.myTurn;
    if (this.paymentDaysLeft != null) {
      json[r'paymentDaysLeft'] = this.paymentDaysLeft;
    } else {
      json[r'paymentDaysLeft'] = null;
    }
    if (this.seenAt != null) {
      json[r'seenAt'] = this.seenAt!.toUtc().toIso8601String();
    } else {
      json[r'seenAt'] = null;
    }
    json[r'seenByCounterpart'] = this.seenByCounterpart;
    json[r'sentAt'] = this.sentAt.toUtc().toIso8601String();
    json[r'terms'] = this.terms;
    json[r'version'] = this.version;
    json[r'view'] = this.view;
    return json;
  }

  /// Returns a new [SentOfferModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static SentOfferModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'bidAmount'),
            'Required key "SentOfferModel[bidAmount]" is missing from JSON.');
        assert(json.containsKey(r'collaborationId'),
            'Required key "SentOfferModel[collaborationId]" is missing from JSON.');
        assert(json.containsKey(r'creator'),
            'Required key "SentOfferModel[creator]" is missing from JSON.');
        assert(json[r'creator'] != null,
            'Required key "SentOfferModel[creator]" has a null value in JSON.');
        assert(json.containsKey(r'id'),
            'Required key "SentOfferModel[id]" is missing from JSON.');
        assert(json[r'id'] != null,
            'Required key "SentOfferModel[id]" has a null value in JSON.');
        assert(json.containsKey(r'kind'),
            'Required key "SentOfferModel[kind]" is missing from JSON.');
        assert(json[r'kind'] != null,
            'Required key "SentOfferModel[kind]" has a null value in JSON.');
        assert(json.containsKey(r'myTurn'),
            'Required key "SentOfferModel[myTurn]" is missing from JSON.');
        assert(json[r'myTurn'] != null,
            'Required key "SentOfferModel[myTurn]" has a null value in JSON.');
        assert(json.containsKey(r'paymentDaysLeft'),
            'Required key "SentOfferModel[paymentDaysLeft]" is missing from JSON.');
        assert(json.containsKey(r'seenAt'),
            'Required key "SentOfferModel[seenAt]" is missing from JSON.');
        assert(json.containsKey(r'seenByCounterpart'),
            'Required key "SentOfferModel[seenByCounterpart]" is missing from JSON.');
        assert(json[r'seenByCounterpart'] != null,
            'Required key "SentOfferModel[seenByCounterpart]" has a null value in JSON.');
        assert(json.containsKey(r'sentAt'),
            'Required key "SentOfferModel[sentAt]" is missing from JSON.');
        assert(json[r'sentAt'] != null,
            'Required key "SentOfferModel[sentAt]" has a null value in JSON.');
        assert(json.containsKey(r'terms'),
            'Required key "SentOfferModel[terms]" is missing from JSON.');
        assert(json[r'terms'] != null,
            'Required key "SentOfferModel[terms]" has a null value in JSON.');
        assert(json.containsKey(r'version'),
            'Required key "SentOfferModel[version]" is missing from JSON.');
        assert(json[r'version'] != null,
            'Required key "SentOfferModel[version]" has a null value in JSON.');
        assert(json.containsKey(r'view'),
            'Required key "SentOfferModel[view]" is missing from JSON.');
        assert(json[r'view'] != null,
            'Required key "SentOfferModel[view]" has a null value in JSON.');
        return true;
      }());

      return SentOfferModel(
        bidAmount: mapValueOfType<int>(json, r'bidAmount'),
        collaborationId: mapValueOfType<String>(json, r'collaborationId'),
        creator: CreatorSummaryModel.fromJson(json[r'creator'])!,
        id: mapValueOfType<String>(json, r'id')!,
        kind: OfferKind.fromJson(json[r'kind'])!,
        myTurn: mapValueOfType<bool>(json, r'myTurn')!,
        paymentDaysLeft: mapValueOfType<int>(json, r'paymentDaysLeft'),
        seenAt: mapDateTime(json, r'seenAt', r''),
        seenByCounterpart: mapValueOfType<bool>(json, r'seenByCounterpart')!,
        sentAt: mapDateTime(json, r'sentAt', r'')!,
        terms: OfferTermsModel.fromJson(json[r'terms'])!,
        version: mapValueOfType<int>(json, r'version')!,
        view: OfferView.fromJson(json[r'view'])!,
      );
    }
    return null;
  }

  static List<SentOfferModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <SentOfferModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = SentOfferModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, SentOfferModel> mapFromJson(dynamic json) {
    final map = <String, SentOfferModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = SentOfferModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of SentOfferModel-objects as value to a dart map
  static Map<String, List<SentOfferModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<SentOfferModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = SentOfferModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'bidAmount',
    'collaborationId',
    'creator',
    'id',
    'kind',
    'myTurn',
    'paymentDaysLeft',
    'seenAt',
    'seenByCounterpart',
    'sentAt',
    'terms',
    'version',
    'view',
  };
}
