import 'package:cora/core/navigation/app_routes.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('builds the creator reels path with the start index', () {
    expect(
      AppRoutes.storeCreatorReels('c1', 2),
      '/store/creators/c1/reels?index=2',
    );
    // 크리에이터 id에 경로 문자가 있어도 한 칸으로 남는다.
    expect(
      AppRoutes.storeCreatorReels('a/b c', 0),
      '/store/creators/a%2Fb%20c/reels?index=0',
    );
  });

  test('the creator reels pattern extends the creator profile pattern', () {
    expect(
      AppRoutes.storeCreatorReelsPattern,
      '${AppRoutes.storeCreatorPattern}/reels',
    );
  });
}
