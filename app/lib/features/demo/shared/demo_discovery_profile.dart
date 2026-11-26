import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart' show rootBundle;

import '../../featured_posts/domain/featured_post.dart';
import '../../offer_terms/domain/offer_terms.dart';
import '../../offer_terms/presentation/offer_terms_text.dart';
import 'demo_ui.dart';

/// 11/23 회의 (나) 탐색·프로필 묶음의 시연 값. 설계:
/// `docs/superpowers/specs/2026-11-25-meeting-1123-discovery-profile-design.md` 3·4·5-2·6장.
///
/// 08 짝 카드에서 고른 가게(D2), 크리에이터의 대표 게시물·블로그 본인 확인 상태를 여러 시연 화면이 같은 값으로
/// 보도록 한 곳에 둔다. 역할을 고르거나 비울 때, 그리고 시연 테스트마다 [resetDemoDiscoveryProfile]로 처음으로 돌린다.

/// 08 덱의 가게 하나. D2(`NStoreView`)가 이 값으로 이름·사진·보상을 그린다.
class DemoStore {
  const DemoStore({
    required this.id,
    required this.name,
    required this.place,
    required this.asset,
    required this.photoY,
    required this.cardReward,
    required this.reward,
    this.rewardNote,
    this.about,
    this.pitchHint,
  });

  final String id;
  final String name;

  /// D2 머리 사진 위 작은 줄(`라멘집, 성수동`).
  final String place;
  final String asset;

  /// 사진 가운데 기준점(`object-position: 50% y%`).
  final double photoY;

  /// 짝 카드 반쪽의 보상 줄(실제 앱 `StoreCard.rewardLine`과 같은 짧은 모양).
  final String cardReward;

  /// D2 보상 칸의 첫 줄과 둘째 줄.
  final String reward;
  final String? rewardNote;

  /// D2 아래 소개 글. 캔버스(NStoreView)에 있는 한그릇 라멘의 글만 있고, 없으면 그리지 않는다.
  final String? about;

  /// D2 한 줄 제안 칸의 예시 글. 캔버스의 것이 라멘 글이라 다른 가게는 비운다.
  final String? pitchHint;
}

abstract final class DemoStores {
  /// 캔버스(CreatorDiscover·NStoreView)의 가게.
  static const ramen = DemoStore(
    id: 'ramen',
    name: '한그릇 라멘',
    place: '라멘집, 성수동',
    asset: DemoImages.ramen,
    photoY: 45,
    cardReward: '식사권 + 조회수 수당',
    reward: '식사권 40,000원 · 2인 + 조회수 수당',
    rewardNote: '1,000회당 2,000원 · 1인 최대 60,000원',
    about: '진한 국물을 12시간 끓이는 작은 라멘집이에요. 김이 오르는 첫 숟가락 장면을 담아주세요.',
    pitchHint: '김 오르는 첫 숟가락을 슬로모션으로',
  );

  /// 짝 카드를 보이려고 더한 둘째 가게(시연 자료, 캔버스에 없다). 시연에 가게가 한그릇 라멘 하나뿐이라 새 이름을
  /// 쓰고, 사진은 이미 있는 자산(하루 한 컵 그림의 컵 든 장면)을 다시 쓴다. 보상 첫 줄은 실제 앱 문구 함수로 만든다.
  static final cafe = DemoStore(
    id: 'cafe',
    name: '모퉁이 카페',
    place: '카페, 성수동',
    asset: DemoImages.onecup,
    photoY: 30,
    cardReward: '음료권 + 3만 원',
    reward: rewardHeadline(
      const Reward(
        voucher: Voucher(name: '음료권', value: 20000, people: 2),
        fixedCash: 30000,
      ),
    ),
  );
}

/// 08 짝 카드에서 누른 가게. D2가 열릴 때 한 번 읽고 바로 한그릇 라멘으로 되돌린다(다른 길로 연 D2는 캔버스 그대로).
final ValueNotifier<DemoStore> demoStoreViewPick = ValueNotifier<DemoStore>(
  DemoStores.ramen,
);

/// 대표 게시물 한 개(시연 자료). 실제 앱 [FeaturedPost]의 출처 값을 그대로 쓴다.
@immutable
class DemoPost {
  const DemoPost({
    required this.asset,
    required this.source,
    required this.caption,
  });

  final String asset;
  final FeaturedPostSource source;
  final String caption;

  /// 실제 앱의 대표 게시물 격자(`FeaturedPostGrid`)에 넘기는 모양. 시연 사진은 앱 자산이라 주소 대신
  /// 미리보기 바이트([bytes])로 그린다(사진첩 초안과 같은 길).
  FeaturedPost toFeatured(Uint8List? bytes) => FeaturedPost(
    source: source,
    kind: FeaturedPostKind.photo,
    photoUrl: null,
    caption: caption,
    previewBytes: bytes,
  );
}

/// 크리에이터(민의 옷장 기록)의 처음 대표 게시물. 두 개라 한 칸이 비어 있다: 블로그에서 하나를 가져와 3 / 3을
/// 채우는 흐름을 바로 보일 수 있게(한도 3, 설계 Ruling 6).
const List<DemoPost> demoInitialFeaturedPosts = [
  DemoPost(
    asset: DemoImages.minCloset,
    source: FeaturedPostSource.instagram,
    caption: '같은 옷을 여러 방식으로 입어봐요',
  ),
  DemoPost(
    asset: DemoImages.seoyun,
    source: FeaturedPostSource.gallery,
    // B6 새 콘텐츠(NUpload)의 한 줄 설명과 같은 글.
    caption: '출근 전 30초, 오늘의 손목 루틴',
  ),
];

/// 지금 고른 대표 게시물(저장 전 바뀜 포함)과 마지막으로 저장한 것. 둘이 다르면 `저장하기`가 보인다.
final ValueNotifier<List<DemoPost>> demoFeaturedPosts =
    ValueNotifier<List<DemoPost>>(demoInitialFeaturedPosts);
final ValueNotifier<List<DemoPost>> demoFeaturedSaved =
    ValueNotifier<List<DemoPost>>(demoInitialFeaturedPosts);

/// 블로그 본인 확인을 마쳤는가. 마친 뒤에는 `블로그에서 고르기`가 바로 가져오기 화면을 연다(실제 앱과 같다).
final ValueNotifier<bool> demoBlogVerified = ValueNotifier<bool>(false);

/// 줄 시트의 `블로그에서 골라 교체`로 들어왔으면 바꿀 자리. 아니면 null(남은 칸에 더한다).
final ValueNotifier<int?> demoBlogReplaceIndex = ValueNotifier<int?>(null);

/// 블로그 본인 확인 화면의 확인 코드(시연 값, 실제 서버 코드 모양 `CORA-XXXXXX`).
const String demoBlogCode = 'CORA-7KQ2MX';

/// 블로그 아이디(시연 값). B3 인스타그램 아이디와 같은 이름을 쓴다.
const String demoBlogId = 'min_closet';

/// 블로그 가져오기 화면의 글 하나(시연 자료).
class DemoBlogPost {
  const DemoBlogPost({
    required this.title,
    required this.date,
    required this.photos,
  });

  final String title;

  /// 발행일(실제 화면과 같은 `yyyy.MM.dd`).
  final String date;

  /// (자산, object-position x, y)
  final List<(String, double, double)> photos;
}

const List<DemoBlogPost> demoBlogPosts = [
  DemoBlogPost(
    title: '한 벌로 일주일 출근룩',
    date: '2026.11.18',
    photos: [
      (DemoImages.minCloset, 50, 85),
      (DemoImages.minCloset, 80, 20),
      (DemoImages.minCloset, 30, 45),
    ],
  ),
  DemoBlogPost(
    title: '주말 오후, 손목 위 작은 취향',
    date: '2026.11.09',
    photos: [(DemoImages.seoyun, 35, 50), (DemoImages.seoyun, 50, 35)],
  ),
  // 사진이 없는 글: 실제 화면의 `사진이 없는 글이에요` 줄을 보인다.
  DemoBlogPost(title: '11월 협업 일정 정리', date: '2026.11.02', photos: []),
];

/// 남은 칸 수. 교체로 들어왔으면 1칸이다(실제 앱과 같다).
int demoBlogSlots() => demoBlogReplaceIndex.value != null
    ? 1
    : (FeaturedPostLimits.maxPosts - demoFeaturedPosts.value.length).clamp(
        0,
        FeaturedPostLimits.maxPosts,
      );

/// 블로그에서 고른 사진을 대표 게시물에 넣는다. 교체면 그 자리를, 아니면 뒤에 붙인다.
void demoAddBlogPosts(List<DemoPost> picked) {
  if (picked.isEmpty) return;
  final next = [...demoFeaturedPosts.value];
  final at = demoBlogReplaceIndex.value;
  if (at != null && at < next.length) {
    next[at] = picked.first;
  } else {
    next.addAll(picked);
  }
  demoBlogReplaceIndex.value = null;
  demoFeaturedPosts.value = List.unmodifiable(next);
}

/// 시연 자산의 바이트. 대표 게시물 격자가 미리보기 바이트로 그리므로 한 번 읽어 둔다.
final Map<String, Future<Uint8List>> _bytes = {};

/// 실패한 읽기는 기억하지 않는다: 다음에 다시 읽어 볼 수 있게 자리를 비우고 오류는 부른 쪽에 넘긴다.
Future<Uint8List> demoAssetBytes(String asset) => _bytes.putIfAbsent(
  asset,
  () => rootBundle
      .load(asset)
      .then((data) => data.buffer.asUint8List())
      .catchError((Object error) {
        _bytes.remove(asset);
        throw error;
      }),
);

/// 사장님이 보는 크리에이터 프로필에 보일 사람(시연 자료). 시연 화면에 이미 있는 값만 채우고, 값이 없는 칸은
/// 실제 앱의 빈 모양을 따른다(소개는 `아직 소개가 없어요.`, 지역·꼬리표·게시물·블로그는 칸을 그리지 않는다).
class DemoCreator {
  const DemoCreator({
    required this.name,
    this.handle,
    this.asset,
    this.photoX = 50,
    this.photoY = 25,
    this.focus,
    this.followers,
    this.sido,
    this.tags = const [],
    this.bio,
    this.posts = const [],
    this.hasBlog = false,
  });

  final String name;
  final String? handle;

  /// 프로필 사진 자산. 없으면 실제 앱처럼 빈 원이다.
  final String? asset;
  final double photoX;
  final double photoY;

  /// 분야와 팔로워(`{분야} · 팔로워 {n}` 줄, 실제 앱 `creatorInfoLine`).
  final String? focus;
  final int? followers;
  final String? sido;
  final List<String> tags;
  final String? bio;
  final List<DemoPost> posts;
  final bool hasBlog;
}

abstract final class DemoCreators {
  /// 캔버스 B5와 같은 사람·값(아이디, 분야, 팔로워, 꼬리표, 소개). 대표 게시물은 크리에이터 쪽 처음 두 개에 블로그에서
  /// 가져온 한 장을 더한 것(크리에이터가 블로그 흐름을 마친 모양)이고, 지역은 E6의 처음 값과 같다.
  static final minCloset = DemoCreator(
    name: '민의 옷장 기록',
    handle: 'min.closet',
    asset: DemoImages.minCloset,
    photoY: 12,
    focus: '코디·액세서리',
    followers: 2100,
    sido: '서울특별시',
    tags: const ['얼굴출연가능', '솔직후기'],
    bio: '한 벌을 고정하고 액세서리만 바꿔 보여주는 코디 릴스를 만들어요. 희망 제작비는 30만 원대예요.',
    posts: [
      ...demoInitialFeaturedPosts,
      DemoPost(
        asset: demoBlogPosts.first.photos.first.$1,
        source: FeaturedPostSource.naverBlog,
        caption: demoBlogPosts.first.title,
      ),
    ],
    hasBlog: true,
  );

  /// 사장님 화면(A9·G2·B1)에 나오는 다른 크리에이터. 이름·사진·분야·팔로워는 그 화면들의 글에서 옮겼다.
  static const others = [
    DemoCreator(
      name: '하루 한 컵',
      asset: DemoImages.onecup,
      focus: '리빙 릴스',
      followers: 640,
    ),
    DemoCreator(name: '성수 한 끼', focus: '맛집 릴스', followers: 4800),
    DemoCreator(name: '면치기 일기', focus: '라멘 리뷰', followers: 12000),
    DemoCreator(
      name: '서윤의 작은 취향',
      asset: DemoImages.seoyun,
      photoX: 40,
      photoY: 30,
      focus: '소품 · 데일리룩',
      followers: 8200,
    ),
  ];

  /// 이름으로 찾는다. 모르는 이름이면 B5와 같은 민의 옷장 기록이다.
  static DemoCreator byName(String name) => name == minCloset.name
      ? minCloset
      : others.firstWhere((c) => c.name == name, orElse: () => minCloset);
}

/// 사장님이 누른 크리에이터. 프로필 화면이 열릴 때 한 번 읽고 바로 민의 옷장 기록으로 되돌린다([demoStoreViewPick]과 같다).
final ValueNotifier<DemoCreator> demoCreatorProfilePick =
    ValueNotifier<DemoCreator>(DemoCreators.minCloset);

/// 이 묶음의 값을 처음으로 되돌린다. 역할을 고르거나 비울 때 부른다: 크리에이터가 바꾼 대표 게시물·확인 상태가
/// 다음 시연으로 새지 않게.
void resetDemoDiscoveryProfile() {
  demoStoreViewPick.value = DemoStores.ramen;
  demoFeaturedPosts.value = demoInitialFeaturedPosts;
  demoFeaturedSaved.value = demoInitialFeaturedPosts;
  demoBlogVerified.value = false;
  demoBlogReplaceIndex.value = null;
  demoCreatorProfilePick.value = DemoCreators.minCloset;
  // 테스트마다 다른 가짜 시계 안에서 시작한 읽기가 다음 테스트로 넘어가지 않게 바이트도 비운다.
  _bytes.clear();
}
