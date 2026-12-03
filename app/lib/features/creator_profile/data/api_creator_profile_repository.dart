import 'dart:convert';

import 'package:cora_api/api.dart' as api;

import '../../../core/network/api_error.dart';
import '../../principles/domain/principles.dart' show FeeBand;
import '../domain/creator_profile.dart';
import '../domain/creator_profile_repository.dart';

/// 생성된 API 클라이언트(`cora_api`)로 내 프로필을 주고받는다. 생성된 타입은 이 파일 밖으로
/// 내보내지 않는다.
class ApiCreatorProfileRepository implements CreatorProfileRepository {
  ApiCreatorProfileRepository(api.ApiClient client)
    : _client = client,
      _creators = api.CreatorsApi(client);

  final api.ApiClient _client;
  final api.CreatorsApi _creators;

  @override
  Future<CreatorProfile?> fetchMine() async {
    try {
      final model = await _creators.getMyCreatorProfile();
      // 서버는 프로필이 없으면 404로 답한다. 본문이 비는 성공은 없으므로 실패로 본다.
      if (model == null) throw const CreatorProfileFailure();
      return _fromModel(model);
    } on CreatorProfileFailure {
      rethrow;
    } catch (error) {
      if (ApiError.from(error).isNotFound) return null;
      throw const CreatorProfileFailure();
    }
  }

  @override
  Future<CreatorProfile> save({
    required String displayName,
    bool nationwide = false,
    String? regionSido,
    String? regionSigungu,
    String? contentFocus,
    String? instagramHandle,
    String? photoPath,
    String? bio,
    String? naverBlogId,
  }) async {
    try {
      // 카드의 한 줄과 사진은 대표 게시물이 정하므로 보내지 않는다(서버가 받아도 무시한다).
      final model = await _creators.upsertMyCreatorProfile(
        api.UpsertCreatorProfileDto(
          displayName: displayName,
          nationwide: nationwide,
          regionSido: regionSido,
          regionSigungu: regionSigungu,
          contentFocus: contentFocus,
          instagramHandle: instagramHandle,
          photoPath: photoPath,
          // 서버는 보내지 않은 소개·블로그를 지우므로 비운 칸도 null로 보낸다(생성된 코드가 null 키를 넣는다).
          bio: bio,
          naverBlogId: naverBlogId,
        ),
      );
      if (model == null) throw const CreatorProfileFailure();
      return _fromModel(model);
    } on CreatorProfileFailure {
      rethrow;
    } catch (error) {
      final apiError = ApiError.from(error);
      // 입력이 틀렸다는 400의 문구는 어느 칸이 틀렸는지 알려 주므로 화면까지 보낸다.
      throw CreatorProfileFailure(
        message: apiError.status == 400 ? apiError.message : null,
      );
    }
  }

  @override
  Future<CreatorProfile> patch(CreatorProfilePatch patch) async {
    try {
      // 생성된 `PatchCreatorProfileDto.toJson()`은 안 쓴 칸(소개, 가능한 시작일)에 null을 넣어 서버가 지워 버린다.
      // 그래서 DTO를 거치지 않고 바뀐 키만 가진 본문을 직접 보낸다.
      final response = await _client.invokeAPI(
        '/creators/me',
        'PATCH',
        <api.QueryParam>[],
        _patchBody(patch),
        <String, String>{},
        <String, String>{},
        'application/json',
      );
      final text = utf8.decode(response.bodyBytes);
      if (response.statusCode >= 400) {
        throw api.ApiException(response.statusCode, text);
      }
      final model = api.CreatorProfileModel.fromJson(jsonDecode(text));
      if (model == null) throw const CreatorProfileFailure();
      return _fromModel(model);
    } on CreatorProfileFailure {
      rethrow;
    } catch (error) {
      final apiError = ApiError.from(error);
      // 입력이 틀렸다는 400의 문구는 어느 칸이 틀렸는지 알려 주므로 화면까지 보낸다.
      throw CreatorProfileFailure(
        message: apiError.status == 400 ? apiError.message : null,
      );
    }
  }

  static Map<String, Object?> _patchBody(CreatorProfilePatch p) => {
    'displayName': ?p.displayName,
    if (p.bio != null) 'bio': p.bio!.value,
    'customTags': ?p.customTags,
    if (p.availableFrom != null)
      'availableFrom': _dateOrNull(p.availableFrom!.value),
    'photoPath': ?p.photoPath,
    if (p.feeBand != null) 'feeBand': _feeBandWire[p.feeBand],
  };

  static String? _dateOrNull(DateTime? d) {
    if (d == null) return null;
    final month = d.month.toString().padLeft(2, '0');
    final day = d.day.toString().padLeft(2, '0');
    return '${d.year.toString().padLeft(4, '0')}-$month-$day';
  }

  static const _feeBandWire = {
    FeeBand.w200k: 'W200K',
    FeeBand.w300k: 'W300K',
    FeeBand.w400k: 'W400K',
    FeeBand.w500kPlus: 'W500K_PLUS',
  };

  static FeeBand? _feeBandFrom(api.FeeBand? band) => switch (band) {
    api.FeeBand.W200K => FeeBand.w200k,
    api.FeeBand.W300K => FeeBand.w300k,
    api.FeeBand.W400K => FeeBand.w400k,
    api.FeeBand.W500K_PLUS => FeeBand.w500kPlus,
    null => null,
  };

  static CreatorProfile _fromModel(api.CreatorProfileModel m) => CreatorProfile(
    displayName: m.displayName,
    nationwide: m.nationwide,
    regionSido: m.regionSido,
    regionSigungu: m.regionSigungu,
    contentFocus: m.contentFocus,
    instagramHandle: m.instagramHandle,
    photoUrl: m.photoUrl,
    cardHeadline: m.cardHeadline,
    cardPhotoUrl: m.cardPhotoUrl,
    bio: m.bio,
    naverBlogId: m.naverBlogId,
    customTags: List.of(m.customTags),
    principleTags: List.of(m.principleTags),
    // 날짜만 쓴다(서버는 `YYYY-MM-DD`를 보낸다).
    availableFrom: m.availableFrom == null
        ? null
        : DateTime(
            m.availableFrom!.year,
            m.availableFrom!.month,
            m.availableFrom!.day,
          ),
    feeBand: _feeBandFrom(m.feeBand),
  );
}
