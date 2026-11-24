//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class ReconnectGreetingModel {
  /// Returns a new [ReconnectGreetingModel] instance.
  ReconnectGreetingModel({
    required this.conversationId,
    required this.text,
  });

  String conversationId;

  /// 대화방 입력란에 넣을 인사 글(300자 이내). 서버는 이 글을 보내지 않는다. 무산 사유는 들어가지 않는다.
  String text;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ReconnectGreetingModel &&
          other.conversationId == conversationId &&
          other.text == text;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (conversationId.hashCode) + (text.hashCode);

  @override
  String toString() =>
      'ReconnectGreetingModel[conversationId=$conversationId, text=$text]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'conversationId'] = this.conversationId;
    json[r'text'] = this.text;
    return json;
  }

  /// Returns a new [ReconnectGreetingModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static ReconnectGreetingModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'conversationId'),
            'Required key "ReconnectGreetingModel[conversationId]" is missing from JSON.');
        assert(json[r'conversationId'] != null,
            'Required key "ReconnectGreetingModel[conversationId]" has a null value in JSON.');
        assert(json.containsKey(r'text'),
            'Required key "ReconnectGreetingModel[text]" is missing from JSON.');
        assert(json[r'text'] != null,
            'Required key "ReconnectGreetingModel[text]" has a null value in JSON.');
        return true;
      }());

      return ReconnectGreetingModel(
        conversationId: mapValueOfType<String>(json, r'conversationId')!,
        text: mapValueOfType<String>(json, r'text')!,
      );
    }
    return null;
  }

  static List<ReconnectGreetingModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <ReconnectGreetingModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = ReconnectGreetingModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, ReconnectGreetingModel> mapFromJson(dynamic json) {
    final map = <String, ReconnectGreetingModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = ReconnectGreetingModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of ReconnectGreetingModel-objects as value to a dart map
  static Map<String, List<ReconnectGreetingModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<ReconnectGreetingModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = ReconnectGreetingModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'conversationId',
    'text',
  };
}
