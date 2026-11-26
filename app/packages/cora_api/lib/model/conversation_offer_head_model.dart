//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class ConversationOfferHeadModel {
  /// Returns a new [ConversationOfferHeadModel] instance.
  ConversationOfferHeadModel({
    required this.format,
    required this.maxCashBurden,
    required this.myTurn,
    required this.pieces,
    required this.version,
  });

  ContentFormat format;

  /// 최대 현금 부담(원): 고정 현금 + 조회수 수당 상한.
  int maxCashBurden;

  /// 내가 응답할 차례면 true(제안함의 MY_TURN과 같은 계산). 기한이 지났거나 끝난 제안은 false.
  bool myTurn;

  /// 편 수.
  int pieces;

  /// 최신 판본의 번호.
  int version;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ConversationOfferHeadModel &&
          other.format == format &&
          other.maxCashBurden == maxCashBurden &&
          other.myTurn == myTurn &&
          other.pieces == pieces &&
          other.version == version;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (format.hashCode) +
      (maxCashBurden.hashCode) +
      (myTurn.hashCode) +
      (pieces.hashCode) +
      (version.hashCode);

  @override
  String toString() =>
      'ConversationOfferHeadModel[format=$format, maxCashBurden=$maxCashBurden, myTurn=$myTurn, pieces=$pieces, version=$version]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'format'] = this.format;
    json[r'maxCashBurden'] = this.maxCashBurden;
    json[r'myTurn'] = this.myTurn;
    json[r'pieces'] = this.pieces;
    json[r'version'] = this.version;
    return json;
  }

  /// Returns a new [ConversationOfferHeadModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static ConversationOfferHeadModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'format'),
            'Required key "ConversationOfferHeadModel[format]" is missing from JSON.');
        assert(json[r'format'] != null,
            'Required key "ConversationOfferHeadModel[format]" has a null value in JSON.');
        assert(json.containsKey(r'maxCashBurden'),
            'Required key "ConversationOfferHeadModel[maxCashBurden]" is missing from JSON.');
        assert(json[r'maxCashBurden'] != null,
            'Required key "ConversationOfferHeadModel[maxCashBurden]" has a null value in JSON.');
        assert(json.containsKey(r'myTurn'),
            'Required key "ConversationOfferHeadModel[myTurn]" is missing from JSON.');
        assert(json[r'myTurn'] != null,
            'Required key "ConversationOfferHeadModel[myTurn]" has a null value in JSON.');
        assert(json.containsKey(r'pieces'),
            'Required key "ConversationOfferHeadModel[pieces]" is missing from JSON.');
        assert(json[r'pieces'] != null,
            'Required key "ConversationOfferHeadModel[pieces]" has a null value in JSON.');
        assert(json.containsKey(r'version'),
            'Required key "ConversationOfferHeadModel[version]" is missing from JSON.');
        assert(json[r'version'] != null,
            'Required key "ConversationOfferHeadModel[version]" has a null value in JSON.');
        return true;
      }());

      return ConversationOfferHeadModel(
        format: ContentFormat.fromJson(json[r'format'])!,
        maxCashBurden: mapValueOfType<int>(json, r'maxCashBurden')!,
        myTurn: mapValueOfType<bool>(json, r'myTurn')!,
        pieces: mapValueOfType<int>(json, r'pieces')!,
        version: mapValueOfType<int>(json, r'version')!,
      );
    }
    return null;
  }

  static List<ConversationOfferHeadModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <ConversationOfferHeadModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = ConversationOfferHeadModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, ConversationOfferHeadModel> mapFromJson(dynamic json) {
    final map = <String, ConversationOfferHeadModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = ConversationOfferHeadModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of ConversationOfferHeadModel-objects as value to a dart map
  static Map<String, List<ConversationOfferHeadModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<ConversationOfferHeadModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = ConversationOfferHeadModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'format',
    'maxCashBurden',
    'myTurn',
    'pieces',
    'version',
  };
}
