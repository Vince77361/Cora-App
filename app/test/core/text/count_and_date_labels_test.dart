import 'package:cora/core/text/count_and_date_labels.dart';
import 'package:cora/features/featured_posts/presentation/featured_posts_text.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('withCommas groups every three digits and keeps the sign', () {
    expect(withCommas(0), '0');
    expect(withCommas(999), '999');
    expect(withCommas(1000), '1,000');
    expect(withCommas(8200), '8,200');
    expect(withCommas(1234567), '1,234,567');
    expect(withCommas(-1234), '-1,234');
  });

  test('afterDateLabel says the month and day without padding', () {
    expect(afterDateLabel(DateTime(2026, 11, 16)), '11월 16일 이후');
    expect(afterDateLabel(DateTime(2027, 1, 5)), '1월 5일 이후');
  });

  test('dueDaysLabel rounds the days left up and says today under a day', () {
    final now = DateTime.utc(2026, 11, 11, 12);
    String label(Duration left) => dueDaysLabel(now.add(left), now);
    expect(label(const Duration(days: 2)), '2일');
    expect(label(const Duration(days: 1, minutes: 1)), '2일');
    expect(label(const Duration(days: 1)), '1일');
    expect(label(const Duration(hours: 23, minutes: 59)), '오늘');
    expect(label(const Duration(hours: -1)), '오늘');
  });

  test('labels durations the way the canvas does', () {
    expect(durationLabel(30), '0:30');
    expect(durationLabel(5), '0:05');
    expect(durationLabel(60), '1:00');
    expect(durationLabel(75), '1:15');
    expect(durationLabel(0), '0:00');
    expect(durationLabel(-3), '0:00');
    expect(FeaturedPostsText.reelBadge(30), '릴스 0:30');
    expect(FeaturedPostsText.photoBadge, '사진');
    expect(FeaturedPostsText.uploadingProgress(40), '올리는 중이에요 40%');
  });
}
