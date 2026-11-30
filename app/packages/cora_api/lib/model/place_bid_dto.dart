//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class PlaceBidDto {
  /// Returns a new [PlaceBidDto] instance.
  PlaceBidDto({
    required this.amount,
    required this.creatorId,
  });

  /// 입찰 금액(원). 조회수 수당의 상한이 된다. 30,000·50,000·100,000원 가운데 하나.
  int amount;

  /// 입찰을 보낼 크리에이터.
  String creatorId;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is PlaceBidDto &&
          other.amount == amount &&
          other.creatorId == creatorId;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (amount.hashCode) + (creatorId.hashCode);

  @override
  String toString() => 'PlaceBidDto[amount=$amount, creatorId=$creatorId]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'amount'] = this.amount;
    json[r'creatorId'] = this.creatorId;
    return json;
  }

  /// Returns a new [PlaceBidDto] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static PlaceBidDto? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'amount'),
            'Required key "PlaceBidDto[amount]" is missing from JSON.');
        assert(json[r'amount'] != null,
            'Required key "PlaceBidDto[amount]" has a null value in JSON.');
        assert(json.containsKey(r'creatorId'),
            'Required key "PlaceBidDto[creatorId]" is missing from JSON.');
        assert(json[r'creatorId'] != null,
            'Required key "PlaceBidDto[creatorId]" has a null value in JSON.');
        return true;
      }());

      return PlaceBidDto(
        amount: mapValueOfType<int>(json, r'amount')!,
        creatorId: mapValueOfType<String>(json, r'creatorId')!,
      );
    }
    return null;
  }

  static List<PlaceBidDto> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <PlaceBidDto>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = PlaceBidDto.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, PlaceBidDto> mapFromJson(dynamic json) {
    final map = <String, PlaceBidDto>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = PlaceBidDto.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of PlaceBidDto-objects as value to a dart map
  static Map<String, List<PlaceBidDto>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<PlaceBidDto>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = PlaceBidDto.listFromJson(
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
    'creatorId',
  };
}
