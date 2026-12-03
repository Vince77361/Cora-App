import '../../../core/text/count_and_date_labels.dart';
import '../domain/reel_item.dart';

/// 릴스 피드(B1)와 크게 보기의 문구.
abstract final class ReelsTexts {
  // 기획 캔버스 B1
  static const tabCard = '카드';
  static const tabReels = '릴스';
  static const propose = '제안하기';
  static const emptyTitle = '아직 볼 수 있는 릴스가 없어요.';

  // [제안] 캔버스 밖: 빈 상태 설명과 접근성 이름, 불러오기 실패 제목
  static const emptyBody = '크리에이터가 대표 게시물을 올리면 여기에 보여요.';
  static const loadFailed = '릴스를 불러오지 못했어요';
  static const soundOn = '소리 켜기';
  static const soundOff = '소리 끄기';
  static const more = '더보기';
  static const report = '신고하기';
  static const play = '재생';
  static const pause = '일시정지';
  static const close = '닫기';
  static const photoKind = '사진';

  /// 칸 위의 종류 줄. 영상은 `릴스 0:30, 팔로워 2,100명`, 사진은 `사진, 팔로워 2,100명`이고 팔로워가 없으면
  /// 앞부분만 보인다.
  static String infoLine(ReelItem item) {
    final kind = item.isVideo
        ? '릴스 ${durationLabel(item.durationSec ?? 0)}'
        : photoKind;
    final followers = item.creator.followers;
    return followers == null ? kind : '$kind, 팔로워 ${withCommas(followers)}명';
  }

  /// 크리에이터 이름 단추의 접근성 이름.
  static String openCreator(String name) => '$name 프로필 보기';
}
