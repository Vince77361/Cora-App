import 'package:cora/features/creator_profile/domain/creator_profile.dart';
import 'package:cora/features/creator_profile/domain/creator_profile_repository.dart';
import 'package:cora/features/store_browse/presentation/viewmodels/my_region.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../creator_profile/fake_creator_profile_repository.dart';

final _mySidoProvider = FutureProvider<String?>((ref) => fetchMySido(ref));

Future<String?> _mySidoWith(FakeCreatorProfileRepository repo) async {
  final container = ProviderContainer(
    overrides: [creatorProfileRepositoryProvider.overrideWithValue(repo)],
  );
  addTearDown(container.dispose);
  return container.read(_mySidoProvider.future);
}

void main() {
  group('fetchMySido', () {
    test('returns the sido of a creator with a region', () async {
      final repo = FakeCreatorProfileRepository(
        profile: const CreatorProfile(displayName: '서윤', regionSido: '서울특별시'),
      );
      expect(await _mySidoWith(repo), '서울특별시');
    });

    test(
      'returns no sido for a nationwide creator so no region chip shows',
      () async {
        final repo = FakeCreatorProfileRepository(
          profile: const CreatorProfile(displayName: '서윤', nationwide: true),
        );
        expect(await _mySidoWith(repo), isNull);
      },
    );

    test('ignores a leftover sido when the profile says nationwide', () async {
      // 서버는 전국이면 시·도를 비워 내려 주지만, 값이 남아 있어도 표지를 만들지 않아야 한다.
      final repo = FakeCreatorProfileRepository(
        profile: const CreatorProfile(
          displayName: '서윤',
          nationwide: true,
          regionSido: '서울특별시',
        ),
      );
      expect(await _mySidoWith(repo), isNull);
    });

    test('returns null when there is no profile yet', () async {
      expect(await _mySidoWith(FakeCreatorProfileRepository()), isNull);
    });

    test('returns null when the profile cannot be read', () async {
      final repo = FakeCreatorProfileRepository()..failFetch = true;
      expect(await _mySidoWith(repo), isNull);
    });
  });
}
