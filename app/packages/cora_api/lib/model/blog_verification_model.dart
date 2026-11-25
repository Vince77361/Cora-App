//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class BlogVerificationModel {
  /// Returns a new [BlogVerificationModel] instance.
  BlogVerificationModel({
    required this.blogId,
    required this.code,
    required this.verified,
    required this.verifiedAt,
  });

  /// 확인할 네이버 블로그 아이디(프로필에 적은 값).
  String blogId;

  /// 블로그 소개글에 붙여 넣을 확인 코드. CORA- 뒤에 6자.
  String code;

  /// 본인 확인이 끝났으면 true.
  bool verified;

  /// 확인된 시각. 확인 전이면 null.
  DateTime? verifiedAt;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is BlogVerificationModel &&
          other.blogId == blogId &&
          other.code == code &&
          other.verified == verified &&
          other.verifiedAt == verifiedAt;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (blogId.hashCode) +
      (code.hashCode) +
      (verified.hashCode) +
      (verifiedAt == null ? 0 : verifiedAt!.hashCode);

  @override
  String toString() =>
      'BlogVerificationModel[blogId=$blogId, code=$code, verified=$verified, verifiedAt=$verifiedAt]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'blogId'] = this.blogId;
    json[r'code'] = this.code;
    json[r'verified'] = this.verified;
    if (this.verifiedAt != null) {
      json[r'verifiedAt'] = this.verifiedAt!.toUtc().toIso8601String();
    } else {
      json[r'verifiedAt'] = null;
    }
    return json;
  }

  /// Returns a new [BlogVerificationModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static BlogVerificationModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'blogId'),
            'Required key "BlogVerificationModel[blogId]" is missing from JSON.');
        assert(json[r'blogId'] != null,
            'Required key "BlogVerificationModel[blogId]" has a null value in JSON.');
        assert(json.containsKey(r'code'),
            'Required key "BlogVerificationModel[code]" is missing from JSON.');
        assert(json[r'code'] != null,
            'Required key "BlogVerificationModel[code]" has a null value in JSON.');
        assert(json.containsKey(r'verified'),
            'Required key "BlogVerificationModel[verified]" is missing from JSON.');
        assert(json[r'verified'] != null,
            'Required key "BlogVerificationModel[verified]" has a null value in JSON.');
        assert(json.containsKey(r'verifiedAt'),
            'Required key "BlogVerificationModel[verifiedAt]" is missing from JSON.');
        return true;
      }());

      return BlogVerificationModel(
        blogId: mapValueOfType<String>(json, r'blogId')!,
        code: mapValueOfType<String>(json, r'code')!,
        verified: mapValueOfType<bool>(json, r'verified')!,
        verifiedAt: mapDateTime(json, r'verifiedAt', r''),
      );
    }
    return null;
  }

  static List<BlogVerificationModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <BlogVerificationModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = BlogVerificationModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, BlogVerificationModel> mapFromJson(dynamic json) {
    final map = <String, BlogVerificationModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = BlogVerificationModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of BlogVerificationModel-objects as value to a dart map
  static Map<String, List<BlogVerificationModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<BlogVerificationModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = BlogVerificationModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'blogId',
    'code',
    'verified',
    'verifiedAt',
  };
}
