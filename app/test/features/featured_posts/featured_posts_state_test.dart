import 'package:cora/features/featured_posts/domain/featured_post.dart';
import 'package:cora/features/featured_posts/presentation/viewmodels/featured_posts_view_model.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_featured_posts_repository.dart';

FeaturedPostsState _state(int count) {
  final posts = [for (var n = 1; n <= count; n++) savedPost(n)];
  return FeaturedPostsState(items: posts, original: posts);
}

void main() {
  test('the limit is three posts', () {
    expect(FeaturedPostLimits.maxPosts, 3);
  });

  test('remaining slots never go below zero for a creator with four posts', () {
    expect(_state(0).remaining, 3);
    expect(_state(2).remaining, 1);
    expect(_state(3).remaining, 0);
    // 한도가 4였을 때 고른 4개: 남은 칸은 -1이 아니라 0이다.
    expect(_state(4).remaining, 0);
  });

  test('a list over the limit has hidden posts and cannot be saved', () {
    expect(_state(3).hasHidden, isFalse);
    expect(_state(4).hasHidden, isTrue);
  });
}
