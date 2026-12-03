import 'package:cora/features/creator_public_profile/domain/creator_public_profile.dart';
import 'package:cora/features/creator_public_profile/domain/creator_public_profile_repository.dart';

CreatorPublicProfile publicProfile({
  String id = 'c1',
  String name = '서윤의 작은 취향',
  String? photoUrl,
  String? instagramHandle = 'seoyun_table',
  int? followers = 3100,
  String? contentFocus = '일상형 릴스',
  bool nationwide = false,
  String? regionSido = '서울특별시',
  String? regionSigungu = '성동구',
  List<String> tags = const ['주말 방문', '촬영 3일'],
  String? bio = '성수동에서 카페와 식당을 찍어요.',
  String? blogUrl = 'https://m.blog.naver.com/seoyun',
  List<ProfilePost>? posts,
}) => CreatorPublicProfile(
  creatorId: id,
  displayName: name,
  photoUrl: photoUrl,
  instagramHandle: instagramHandle,
  followers: followers,
  contentFocus: contentFocus,
  nationwide: nationwide,
  regionSido: nationwide ? null : regionSido,
  regionSigungu: nationwide ? null : regionSigungu,
  tags: tags,
  bio: bio,
  blogUrl: blogUrl,
  posts:
      posts ??
      const [
        ProfilePost(
          id: 'post1',
          photoUrl: 'https://x/p1.jpg',
          caption: '성수동 카페 릴스',
        ),
        ProfilePost(
          id: 'post2',
          photoUrl: 'https://x/p2.jpg',
          caption: '을지로 노포 탐방',
        ),
        ProfilePost(
          id: 'post3',
          photoUrl: 'https://x/p3.jpg',
          caption: '한강 피크닉',
        ),
      ],
);

/// 손으로 쓴 가짜 크리에이터 공개 프로필 저장소. [outcomes]를 하나씩 소비하고 다 쓰면 마지막 것을 되풀이한다.
class FakeCreatorPublicProfileRepository
    implements CreatorPublicProfileRepository {
  FakeCreatorPublicProfileRepository(this.outcomes);

  /// [CreatorPublicProfile]이면 성공, [Exception]이면 던진다.
  final List<Object> outcomes;
  final requested = <String>[];

  @override
  Future<CreatorPublicProfile> fetch(String creatorId) async {
    requested.add(creatorId);
    final index = requested.length - 1;
    final outcome =
        outcomes[index < outcomes.length ? index : outcomes.length - 1];
    if (outcome is Exception) throw outcome;
    return outcome as CreatorPublicProfile;
  }
}
