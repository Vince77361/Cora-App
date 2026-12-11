//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class AppConfigModel {
  /// Returns a new [AppConfigModel] instance.
  AppConfigModel({
    required this.deliveryConfirmationEnabled,
    required this.feeRates,
    required this.minAppVersion,
    required this.notices,
    required this.privacyVersion,
    required this.requireAge14,
    required this.reward,
    required this.storeUrls,
    required this.termsVersion,
  });

  /// 납품 확인(링크 제출 뒤 사장님 확인) 기능이 켜져 있다. 꺼져 있으면 앱은 확인 상자와 확인 대기 글을 숨긴다.
  bool deliveryConfirmationEnabled;

  FeeRatesModel feeRates;

  /// 지원하는 최소 앱 버전(x.y.z). 앱이 이보다 낮으면 업데이트 안내 화면만 보인다. 서버가 정하지 않았으면 null(강제 업데이트 없음).
  String? minAppVersion;

  NoticesModel notices;

  /// 개인정보 처리방침의 현재 버전 이름. /me/consents에 그대로 보낸다(다르면 409).
  String privacyVersion;

  /// 가입 때 만 14세 이상 확인을 받는다. 문서 주소는 서버가 내려 주지 않고 앱의 LEGAL_URL을 쓴다.
  bool requireAge14;

  RewardConfigModel reward;

  StoreUrlsModel storeUrls;

  /// 이용약관의 현재 버전 이름. /me/consents에 그대로 보낸다(다르면 409).
  String termsVersion;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is AppConfigModel &&
          other.deliveryConfirmationEnabled == deliveryConfirmationEnabled &&
          other.feeRates == feeRates &&
          other.minAppVersion == minAppVersion &&
          other.notices == notices &&
          other.privacyVersion == privacyVersion &&
          other.requireAge14 == requireAge14 &&
          other.reward == reward &&
          other.storeUrls == storeUrls &&
          other.termsVersion == termsVersion;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (deliveryConfirmationEnabled.hashCode) +
      (feeRates.hashCode) +
      (minAppVersion == null ? 0 : minAppVersion!.hashCode) +
      (notices.hashCode) +
      (privacyVersion.hashCode) +
      (requireAge14.hashCode) +
      (reward.hashCode) +
      (storeUrls.hashCode) +
      (termsVersion.hashCode);

  @override
  String toString() =>
      'AppConfigModel[deliveryConfirmationEnabled=$deliveryConfirmationEnabled, feeRates=$feeRates, minAppVersion=$minAppVersion, notices=$notices, privacyVersion=$privacyVersion, requireAge14=$requireAge14, reward=$reward, storeUrls=$storeUrls, termsVersion=$termsVersion]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'deliveryConfirmationEnabled'] = this.deliveryConfirmationEnabled;
    json[r'feeRates'] = this.feeRates;
    if (this.minAppVersion != null) {
      json[r'minAppVersion'] = this.minAppVersion;
    } else {
      json[r'minAppVersion'] = null;
    }
    json[r'notices'] = this.notices;
    json[r'privacyVersion'] = this.privacyVersion;
    json[r'requireAge14'] = this.requireAge14;
    json[r'reward'] = this.reward;
    json[r'storeUrls'] = this.storeUrls;
    json[r'termsVersion'] = this.termsVersion;
    return json;
  }

  /// Returns a new [AppConfigModel] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static AppConfigModel? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'deliveryConfirmationEnabled'),
            'Required key "AppConfigModel[deliveryConfirmationEnabled]" is missing from JSON.');
        assert(json[r'deliveryConfirmationEnabled'] != null,
            'Required key "AppConfigModel[deliveryConfirmationEnabled]" has a null value in JSON.');
        assert(json.containsKey(r'feeRates'),
            'Required key "AppConfigModel[feeRates]" is missing from JSON.');
        assert(json[r'feeRates'] != null,
            'Required key "AppConfigModel[feeRates]" has a null value in JSON.');
        assert(json.containsKey(r'minAppVersion'),
            'Required key "AppConfigModel[minAppVersion]" is missing from JSON.');
        assert(json.containsKey(r'notices'),
            'Required key "AppConfigModel[notices]" is missing from JSON.');
        assert(json[r'notices'] != null,
            'Required key "AppConfigModel[notices]" has a null value in JSON.');
        assert(json.containsKey(r'privacyVersion'),
            'Required key "AppConfigModel[privacyVersion]" is missing from JSON.');
        assert(json[r'privacyVersion'] != null,
            'Required key "AppConfigModel[privacyVersion]" has a null value in JSON.');
        assert(json.containsKey(r'requireAge14'),
            'Required key "AppConfigModel[requireAge14]" is missing from JSON.');
        assert(json[r'requireAge14'] != null,
            'Required key "AppConfigModel[requireAge14]" has a null value in JSON.');
        assert(json.containsKey(r'reward'),
            'Required key "AppConfigModel[reward]" is missing from JSON.');
        assert(json[r'reward'] != null,
            'Required key "AppConfigModel[reward]" has a null value in JSON.');
        assert(json.containsKey(r'storeUrls'),
            'Required key "AppConfigModel[storeUrls]" is missing from JSON.');
        assert(json[r'storeUrls'] != null,
            'Required key "AppConfigModel[storeUrls]" has a null value in JSON.');
        assert(json.containsKey(r'termsVersion'),
            'Required key "AppConfigModel[termsVersion]" is missing from JSON.');
        assert(json[r'termsVersion'] != null,
            'Required key "AppConfigModel[termsVersion]" has a null value in JSON.');
        return true;
      }());

      return AppConfigModel(
        deliveryConfirmationEnabled:
            mapValueOfType<bool>(json, r'deliveryConfirmationEnabled')!,
        feeRates: FeeRatesModel.fromJson(json[r'feeRates'])!,
        minAppVersion: mapValueOfType<String>(json, r'minAppVersion'),
        notices: NoticesModel.fromJson(json[r'notices'])!,
        privacyVersion: mapValueOfType<String>(json, r'privacyVersion')!,
        requireAge14: mapValueOfType<bool>(json, r'requireAge14')!,
        reward: RewardConfigModel.fromJson(json[r'reward'])!,
        storeUrls: StoreUrlsModel.fromJson(json[r'storeUrls'])!,
        termsVersion: mapValueOfType<String>(json, r'termsVersion')!,
      );
    }
    return null;
  }

  static List<AppConfigModel> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <AppConfigModel>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = AppConfigModel.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, AppConfigModel> mapFromJson(dynamic json) {
    final map = <String, AppConfigModel>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = AppConfigModel.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of AppConfigModel-objects as value to a dart map
  static Map<String, List<AppConfigModel>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<AppConfigModel>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = AppConfigModel.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'deliveryConfirmationEnabled',
    'feeRates',
    'minAppVersion',
    'notices',
    'privacyVersion',
    'requireAge14',
    'reward',
    'storeUrls',
    'termsVersion',
  };
}
