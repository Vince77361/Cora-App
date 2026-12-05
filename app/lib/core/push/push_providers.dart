import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'fake_push_messaging.dart';
import 'push_messaging.dart';
import 'push_prompt_store.dart';

/// 푸시 서비스 포트. 기본은 아무 일도 하지 않는 가짜라서 이 provider를 바꾸지 않은 시험과 화면은 푸시와 상관없이 돈다.
/// main.dart가 지금 쓸 구현을 명시해 끼우고, 푸시를 시험하는 테스트가 손으로 움직이는 가짜로 바꾼다.
final pushMessagingProvider = Provider<PushMessaging>(
  (ref) => FakePushMessaging(),
);

/// 기기 권한 창을 이미 띄웠는지 기억하는 저장소. 기본은 메모리(시험용)이고, main.dart가 기기에 남는 구현을 끼운다.
final pushPromptStoreProvider = Provider<PushPromptStore>(
  (ref) => InMemoryPushPromptStore(),
);
