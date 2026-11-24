//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class NewProposalTargetModel {
  /// Returns a new [NewProposalTargetModel] instance.
  NewProposalTargetModel({
    required this.campaignId,
    required this.recipientId,
    required this.recipientKind,
    required this.screen,
  });

  /// 브랜드 쪽 제안에 채울 캠페인. 없으면 null.
  String? campaignId;

  /// 받는 사람의 id: 크리에이터와 브랜드는 사용자, 가게는 가게의 id.
  String recipientId;

  NewProposalRecipientKind recipientKind;

  /// F1: 제안 만들기, F6: 가게에 내 방식으로 제안, KEEP: 보관함에서 관심 보내기(크리에이터가 브랜드에게).
  NewProposalScreen screen;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is NewProposalTargetModel &&
          other.campaignId == campaignId &&
          other.recipientId == recipientId &&
          other.recipientKind == recipientKind &&
          other.screen == screen;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (campaignId == null ? 0 : campaignId!.hashCode) +
      (recipientId.hashCode) +
      (recipientKind.hashCode) +
      (screen.hashCode);

  @override
  String toString() =>
      'NewProposalTargetModel[campaignId=$campaignId, recipientId=$recipientId, recipientKind=$recipientKind, screen=$screen]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    if (this.campaignId != null) {
      json[r'campaignId'] = this.campaignId;
    } else {
      json[r'campaignId'] = null;
    }
    json[r'recipientId'] = this.recipientId;
    json[r'recipientKind'] = this.recipientKind;
    json[r'screen'] = this.screen;
    return json;
  }

  /// Returns a new [NewProposalTargetModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static NewProposalTargetModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'campaignId'),
            'Required key "NewProposalTargetModel[campaignId]" is missing from JSON.');
        assert(json.containsKey(r'recipientId'),
            'Required key "NewProposalTargetModel[recipientId]" is missing from JSON.');
        assert(json[r'recipientId'] != null,
            'Required key "NewProposalTargetModel[recipientId]" has a null value in JSON.');
        assert(json.containsKey(r'recipientKind'),
            'Required key "NewProposalTargetModel[recipientKind]" is missing from JSON.');
        assert(json[r'recipientKind'] != null,
            'Required key "NewProposalTargetModel[recipientKind]" has a null value in JSON.');
        assert(json.containsKey(r'screen'),
            'Required key "NewProposalTargetModel[screen]" is missing from JSON.');
        assert(json[r'screen'] != null,
            'Required key "NewProposalTargetModel[screen]" has a null value in JSON.');
        return true;
      }());

      return NewProposalTargetModel(
        campaignId: mapValueOfType<String>(json, r'campaignId'),
        recipientId: mapValueOfType<String>(json, r'recipientId')!,
        recipientKind:
            NewProposalRecipientKind.fromJson(json[r'recipientKind'])!,
        screen: NewProposalScreen.fromJson(json[r'screen'])!,
      );
    }
    return null;
  }

  static List<NewProposalTargetModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <NewProposalTargetModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = NewProposalTargetModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, NewProposalTargetModel> mapFromJson(dynamic json) {
    final map = <String, NewProposalTargetModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = NewProposalTargetModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of NewProposalTargetModel-objects as value to a dart map
  static Map<String, List<NewProposalTargetModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<NewProposalTargetModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = NewProposalTargetModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'campaignId',
    'recipientId',
    'recipientKind',
    'screen',
  };
}
