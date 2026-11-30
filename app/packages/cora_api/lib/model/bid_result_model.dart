//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class BidResultModel {
  /// Returns a new [BidResultModel] instance.
  BidResultModel({
    required this.amount,
    required this.collaborationId,
    required this.creator,
    required this.offerId,
    required this.paid,
    required this.respondDueAt,
    required this.sentAt,
    required this.view,
  });

  /// 입찰 금액(원).
  int amount;

  /// 수락돼 만들어진 협업의 id. 수락 전이면 null.
  String? collaborationId;

  CreatorSummaryModel creator;

  String offerId;

  /// 수락된 협업의 결제가 승인됐으면 true. 그 뒤 환급·취소가 있어도 true다.
  bool paid;

  /// 크리에이터의 응답 기한(보낸 때부터 2일, ISO 8601).
  DateTime respondDueAt;

  /// 보낸 시각(ISO 8601).
  DateTime sentAt;

  /// 광고주에게 보이는 상태. 거절은 되돌리기 30초가 지나야 DECLINED로 보이고 그전에는 WAITING이다.
  OfferView view;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is BidResultModel &&
          other.amount == amount &&
          other.collaborationId == collaborationId &&
          other.creator == creator &&
          other.offerId == offerId &&
          other.paid == paid &&
          other.respondDueAt == respondDueAt &&
          other.sentAt == sentAt &&
          other.view == view;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (amount.hashCode) +
      (collaborationId == null ? 0 : collaborationId!.hashCode) +
      (creator.hashCode) +
      (offerId.hashCode) +
      (paid.hashCode) +
      (respondDueAt.hashCode) +
      (sentAt.hashCode) +
      (view.hashCode);

  @override
  String toString() =>
      'BidResultModel[amount=$amount, collaborationId=$collaborationId, creator=$creator, offerId=$offerId, paid=$paid, respondDueAt=$respondDueAt, sentAt=$sentAt, view=$view]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'amount'] = this.amount;
    if (this.collaborationId != null) {
      json[r'collaborationId'] = this.collaborationId;
    } else {
      json[r'collaborationId'] = null;
    }
    json[r'creator'] = this.creator;
    json[r'offerId'] = this.offerId;
    json[r'paid'] = this.paid;
    json[r'respondDueAt'] = this.respondDueAt.toUtc().toIso8601String();
    json[r'sentAt'] = this.sentAt.toUtc().toIso8601String();
    json[r'view'] = this.view;
    return json;
  }

  /// Returns a new [BidResultModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static BidResultModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'amount'),
            'Required key "BidResultModel[amount]" is missing from JSON.');
        assert(json[r'amount'] != null,
            'Required key "BidResultModel[amount]" has a null value in JSON.');
        assert(json.containsKey(r'collaborationId'),
            'Required key "BidResultModel[collaborationId]" is missing from JSON.');
        assert(json.containsKey(r'creator'),
            'Required key "BidResultModel[creator]" is missing from JSON.');
        assert(json[r'creator'] != null,
            'Required key "BidResultModel[creator]" has a null value in JSON.');
        assert(json.containsKey(r'offerId'),
            'Required key "BidResultModel[offerId]" is missing from JSON.');
        assert(json[r'offerId'] != null,
            'Required key "BidResultModel[offerId]" has a null value in JSON.');
        assert(json.containsKey(r'paid'),
            'Required key "BidResultModel[paid]" is missing from JSON.');
        assert(json[r'paid'] != null,
            'Required key "BidResultModel[paid]" has a null value in JSON.');
        assert(json.containsKey(r'respondDueAt'),
            'Required key "BidResultModel[respondDueAt]" is missing from JSON.');
        assert(json[r'respondDueAt'] != null,
            'Required key "BidResultModel[respondDueAt]" has a null value in JSON.');
        assert(json.containsKey(r'sentAt'),
            'Required key "BidResultModel[sentAt]" is missing from JSON.');
        assert(json[r'sentAt'] != null,
            'Required key "BidResultModel[sentAt]" has a null value in JSON.');
        assert(json.containsKey(r'view'),
            'Required key "BidResultModel[view]" is missing from JSON.');
        assert(json[r'view'] != null,
            'Required key "BidResultModel[view]" has a null value in JSON.');
        return true;
      }());

      return BidResultModel(
        amount: mapValueOfType<int>(json, r'amount')!,
        collaborationId: mapValueOfType<String>(json, r'collaborationId'),
        creator: CreatorSummaryModel.fromJson(json[r'creator'])!,
        offerId: mapValueOfType<String>(json, r'offerId')!,
        paid: mapValueOfType<bool>(json, r'paid')!,
        respondDueAt: mapDateTime(json, r'respondDueAt', r'')!,
        sentAt: mapDateTime(json, r'sentAt', r'')!,
        view: OfferView.fromJson(json[r'view'])!,
      );
    }
    return null;
  }

  static List<BidResultModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <BidResultModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = BidResultModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, BidResultModel> mapFromJson(dynamic json) {
    final map = <String, BidResultModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = BidResultModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of BidResultModel-objects as value to a dart map
  static Map<String, List<BidResultModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<BidResultModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = BidResultModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'amount',
    'collaborationId',
    'creator',
    'offerId',
    'paid',
    'respondDueAt',
    'sentAt',
    'view',
  };
}
