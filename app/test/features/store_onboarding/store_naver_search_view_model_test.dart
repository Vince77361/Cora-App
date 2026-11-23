import 'dart:async';

import 'package:cora/features/store_onboarding/domain/naver_place.dart';
import 'package:cora/features/store_onboarding/domain/store_repository.dart';
import 'package:cora/features/store_onboarding/presentation/viewmodels/my_store_view_model.dart';
import 'package:cora/features/store_onboarding/presentation/viewmodels/store_naver_search_view_model.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_store_repository.dart';
import 'store_view_model_support.dart';

Future<ProviderContainer> _open({FakeStoreRepository? stores}) async {
  final container = storeContainer(stores: stores);
  // autoDispose 상태가 테스트 동안 살아 있게 듣는다.
  container.listen(storeNaverSearchViewModelProvider, (_, _) {});
  await container.read(storeNaverSearchViewModelProvider.future);
  return container;
}

StoreNaverSearchViewModel _vm(ProviderContainer c) =>
    c.read(storeNaverSearchViewModelProvider.notifier);
StoreNaverSearchState _state(ProviderContainer c) =>
    c.read(storeNaverSearchViewModelProvider).requireValue;

NaverPlace _place(String key, String name, {String address = '서울 어딘가 1'}) =>
    NaverPlace(placeKey: key, name: name, address: address);

void main() {
  test('cannot search with an empty name', () async {
    final stores = FakeStoreRepository();
    final c = await _open(stores: stores);
    expect(_state(c).canSearch, isFalse);

    _vm(c).setName('   ');
    expect(_state(c).canSearch, isFalse);
    await _vm(c).search();

    expect(stores.naverSearches, isEmpty);
    expect(_state(c).results, isNull);
  });

  test(
    'sends the trimmed name and a null area when the area is blank',
    () async {
      final stores = FakeStoreRepository();
      final c = await _open(stores: stores);

      _vm(c).setName('  한그릇 라멘 ');
      _vm(c).setArea('   ');
      await _vm(c).search();

      expect(stores.naverSearches.single.name, '한그릇 라멘');
      expect(stores.naverSearches.single.area, isNull);

      _vm(c).setArea(' 성수동 ');
      await _vm(c).search();
      expect(stores.naverSearches.last.area, '성수동');
    },
  );

  test('fills results and clears the selection after a search', () async {
    final stores = FakeStoreRepository();
    final c = await _open(stores: stores);
    _vm(c).setName('한그릇 라멘');
    await _vm(c).search();
    expect(_state(c).results, sampleNaverPlaces);
    expect(_state(c).selectedKey, isNull);

    _vm(c).select(sampleNaverPlaces.first.placeKey);
    expect(_state(c).selectedKey, sampleNaverPlaces.first.placeKey);

    await _vm(c).search();

    expect(_state(c).results, sampleNaverPlaces);
    expect(_state(c).selectedKey, isNull);
    expect(_state(c).searching, isFalse);
  });

  test('is searching while the server has not answered', () async {
    final hold = Completer<void>();
    final stores = FakeStoreRepository()..holdNaverSearch = hold;
    final c = await _open(stores: stores);
    _vm(c).setName('한그릇 라멘');

    final pending = _vm(c).search();
    await Future<void>.delayed(Duration.zero);
    expect(_state(c).searching, isTrue);
    expect(_state(c).canSearch, isFalse);

    // 찾는 중에 또 눌러도 한 번만 부른다.
    await _vm(c).search();
    expect(stores.naverSearches, hasLength(1));

    hold.complete();
    await pending;
    expect(_state(c).searching, isFalse);
    expect(_state(c).results, isNotNull);
  });

  test(
    'keeps the input and reports unreachable when the search fails',
    () async {
      final stores = FakeStoreRepository()..failNaverSearch = true;
      final c = await _open(stores: stores);
      _vm(c)
        ..setName('한그릇 라멘')
        ..setArea('성수동');

      await _vm(c).search();

      expect(_state(c).problem, StoreNaverProblem.unreachable);
      expect(_state(c).name, '한그릇 라멘');
      expect(_state(c).area, '성수동');
      expect(_state(c).results, isNull);
      expect(_state(c).searching, isFalse);

      // 입력을 고치면 안내가 사라진다.
      _vm(c).setName('한그릇 라멘2');
      expect(_state(c).problem, isNull);
    },
  );

  test('reports rate limited when the search is over the limit', () async {
    final stores = FakeStoreRepository()
      ..failNaverSearch = true
      ..naverSearchFailure = const StoreFailure(isRateLimited: true);
    final c = await _open(stores: stores);
    _vm(c).setName('한그릇 라멘');

    await _vm(c).search();

    expect(_state(c).problem, StoreNaverProblem.rateLimited);
    expect(_state(c).results, isNull);
  });

  test('counts same-name results ignoring spaces and case', () async {
    final stores = FakeStoreRepository()
      ..naverPlaces = [
        _place('k1', 'Cafe Moon'),
        _place('k2', 'cafe  moon'),
        _place('k3', 'CAFEMOON'),
        _place('k4', '달빛 공방'),
      ];
    final c = await _open(stores: stores);
    expect(_state(c).sameNameCount, 0);
    _vm(c).setName('cafe');
    await _vm(c).search();

    expect(_state(c).sameNameCount, 3);
  });

  test(
    'counts same-name results by the name without the branch tail',
    () async {
      // 실제 응답은 name이 제목 전체이고 branchLabel이 그 끝의 꼬리다.
      final c = await _open();
      _vm(c).setName('한그릇 라멘');
      await _vm(c).search();

      expect(_state(c).results!.map((p) => p.name).toSet(), hasLength(2));
      expect(_state(c).sameNameCount, 2);
    },
  );

  test('counts a branchless result by its own name', () async {
    final stores = FakeStoreRepository()
      ..naverPlaces = [
        const NaverPlace(
          placeKey: 'k1',
          name: '스타벅스 성수역점',
          address: '서울 성동구 아차산로 1',
          branchLabel: '성수역점',
        ),
        const NaverPlace(
          placeKey: 'k2',
          name: '스타벅스 뚝섬점',
          address: '서울 성동구 아차산로 2',
          branchLabel: '뚝섬점',
        ),
        // 지점 라벨이 없는 후보와 꼬리가 이름과 안 맞는 후보는 이름 그대로 센다.
        _place('k3', '스타벅스'),
        const NaverPlace(
          placeKey: 'k4',
          name: '스타벅스 서울숲',
          address: '서울 성동구 아차산로 4',
          branchLabel: '서울숲점',
        ),
      ];
    final c = await _open(stores: stores);
    _vm(c).setName('스타벅스');
    await _vm(c).search();

    // 앞의 둘과 라벨 없는 하나가 모두 `스타벅스`다.
    expect(_state(c).sameNameCount, 3);
  });

  test(
    'counts only the branches of one brand when the search was a partial name',
    () async {
      // 검색어 `한그릇`에 제목 전체가 이름으로 오는 실제 응답 모양이다.
      final stores = FakeStoreRepository()
        ..naverPlaces = const [
          NaverPlace(
            placeKey: 'k1',
            name: '한그릇 라멘 성수점',
            address: '서울 성동구 성수이로 100',
            branchLabel: '성수점',
          ),
          NaverPlace(
            placeKey: 'k2',
            name: '한그릇 라멘 합정점',
            address: '서울 마포구 양화로 45',
            branchLabel: '합정점',
          ),
          // 지점 라벨이 없는 다른 가게는 세지 않는다.
          NaverPlace(placeKey: 'k3', name: '한그릇 분식', address: '서울 성동구 아차산로 33'),
        ];
      final c = await _open(stores: stores);
      _vm(c).setName('한그릇');
      await _vm(c).search();

      expect(_state(c).sameNameCount, 2);
    },
  );

  test(
    'counts a place whose label is not the end of its name by its full name',
    () async {
      final stores = FakeStoreRepository()
        ..naverPlaces = const [
          NaverPlace(
            placeKey: 'k1',
            name: '한그릇 라멘 성수점',
            address: '서울 성동구 성수이로 100',
            branchLabel: '성수점',
          ),
          // 라벨이 있어도 이름이 그 라벨로 끝나지 않으면 이름 그대로다.
          NaverPlace(
            placeKey: 'k2',
            name: '한그릇 라멘 성수',
            address: '서울 성동구 성수이로 101',
            branchLabel: '성수점',
          ),
        ];
      final c = await _open(stores: stores);
      _vm(c).setName('한그릇');
      await _vm(c).search();

      expect(_state(c).sameNameCount, 1);
    },
  );

  test('counts one when every result has a different name', () async {
    final stores = FakeStoreRepository()
      ..naverPlaces = [_place('k1', '한그릇 라멘'), _place('k2', '한그릇 분식')];
    final c = await _open(stores: stores);
    _vm(c).setName('한그릇');
    await _vm(c).search();

    expect(_state(c).sameNameCount, 1);
  });

  test('knows an empty result from one that was never searched', () async {
    final stores = FakeStoreRepository()..naverPlaces = const [];
    final c = await _open(stores: stores);
    expect(_state(c).isEmpty, isFalse);
    _vm(c).setName('달빛 공방');

    await _vm(c).search();

    expect(_state(c).results, isEmpty);
    expect(_state(c).isEmpty, isTrue);
  });

  test('enables create only after a candidate is selected', () async {
    final c = await _open();
    _vm(c).setName('한그릇 라멘');
    await _vm(c).search();
    expect(_state(c).canCreate, isFalse);

    _vm(c).select('not-a-result');
    expect(_state(c).selectedKey, isNull);
    expect(_state(c).canCreate, isFalse);

    _vm(c).select(sampleNaverPlaces[1].placeKey);
    expect(_state(c).canCreate, isTrue);
  });

  test('returns true and the new store after creating', () async {
    final stores = FakeStoreRepository();
    final c = await _open(stores: stores);
    c.listen(myStoreViewModelProvider, (_, _) {});
    await c.read(myStoreViewModelProvider.future);
    _vm(c)
      ..setName(' 한그릇 라멘 ')
      ..setArea('성수동');
    await _vm(c).search();
    _vm(c).select(sampleNaverPlaces.first.placeKey);
    // 찾은 뒤에 입력을 고쳐도 만들 때는 찾을 때 쓴 값을 보낸다.
    _vm(c).setName('다른 이름');

    final created = await _vm(c).create();

    expect(created, isTrue);
    expect(stores.naverCreates.single.name, '한그릇 라멘');
    expect(stores.naverCreates.single.area, '성수동');
    expect(
      stores.naverCreates.single.placeKey,
      sampleNaverPlaces.first.placeKey,
    );
    // 가게 이름은 서버가 후보의 제목 전체로 정한다(지점 꼬리 포함).
    expect(
      c.read(myStoreViewModelProvider).requireValue?.name,
      sampleNaverPlaces.first.name,
    );
    expect(_state(c).creating, isFalse);
    expect(_state(c).problem, isNull);
    // 뒤로 오면 결과와 고른 후보가 그대로다.
    expect(_state(c).results, sampleNaverPlaces);
    expect(_state(c).selectedKey, sampleNaverPlaces.first.placeKey);
  });

  test('does not create without a selection', () async {
    final stores = FakeStoreRepository();
    final c = await _open(stores: stores);
    _vm(c).setName('한그릇 라멘');
    await _vm(c).search();

    expect(await _vm(c).create(), isFalse);
    expect(stores.naverCreates, isEmpty);
  });

  test('is creating while the server has not answered', () async {
    final hold = Completer<void>();
    final stores = FakeStoreRepository()..holdCreateFromNaver = hold;
    final c = await _open(stores: stores);
    _vm(c).setName('한그릇 라멘');
    await _vm(c).search();
    _vm(c).select(sampleNaverPlaces.first.placeKey);

    final pending = _vm(c).create();
    await Future<void>.delayed(Duration.zero);
    expect(_state(c).creating, isTrue);
    expect(_state(c).canCreate, isFalse);
    expect(_state(c).canSearch, isFalse);

    // 만드는 중에 또 눌러도 한 번만 부른다.
    expect(await _vm(c).create(), isFalse);
    expect(stores.naverCreates, hasLength(1));

    hold.complete();
    expect(await pending, isTrue);
  });

  test('reports place taken without losing results', () async {
    final stores = FakeStoreRepository()
      // 다른 계정이 이미 공개한 장소는 409이고 isConflict도 참이다. 이미 공개한 내 가게와 구별한다.
      ..createFromNaverFailure = const StoreFailure(
        isConflict: true,
        isPlaceTaken: true,
      );
    final c = await _open(stores: stores);
    _vm(c).setName('한그릇 라멘');
    await _vm(c).search();
    _vm(c).select(sampleNaverPlaces.first.placeKey);

    final created = await _vm(c).create();

    expect(created, isFalse);
    expect(_state(c).problem, StoreNaverProblem.placeTaken);
    expect(_state(c).results, sampleNaverPlaces);
    expect(_state(c).selectedKey, sampleNaverPlaces.first.placeKey);
    expect(_state(c).creating, isFalse);

    _vm(c).clearProblem();
    expect(_state(c).problem, isNull);
  });

  test(
    'reports already published for a conflict that is not place taken',
    () async {
      final stores = FakeStoreRepository()
        ..createFromNaverFailure = const StoreFailure(isConflict: true);
      final c = await _open(stores: stores);
      _vm(c).setName('한그릇 라멘');
      await _vm(c).search();
      _vm(c).select(sampleNaverPlaces.first.placeKey);

      expect(await _vm(c).create(), isFalse);

      expect(_state(c).problem, StoreNaverProblem.alreadyPublished);
      expect(_state(c).results, sampleNaverPlaces);
    },
  );

  test('clears results and reports not found when the key is gone', () async {
    final stores = FakeStoreRepository()
      ..createFromNaverFailure = const StoreFailure(isNotFound: true);
    final c = await _open(stores: stores);
    _vm(c)
      ..setName('한그릇 라멘')
      ..setArea('성수동');
    await _vm(c).search();
    _vm(c).select(sampleNaverPlaces.first.placeKey);

    expect(await _vm(c).create(), isFalse);

    expect(_state(c).problem, StoreNaverProblem.notFound);
    expect(_state(c).results, isNull);
    expect(_state(c).selectedKey, isNull);
    // 입력은 그대로라 다시 찾을 수 있다.
    expect(_state(c).name, '한그릇 라멘');
    expect(_state(c).area, '성수동');
    expect(_state(c).canSearch, isTrue);
  });

  test(
    'reports rate limited and failed when creating fails otherwise',
    () async {
      final stores = FakeStoreRepository()
        ..createFromNaverFailure = const StoreFailure(isRateLimited: true);
      final c = await _open(stores: stores);
      _vm(c).setName('한그릇 라멘');
      await _vm(c).search();
      _vm(c).select(sampleNaverPlaces.first.placeKey);

      await _vm(c).create();
      expect(_state(c).problem, StoreNaverProblem.rateLimited);

      stores.createFromNaverFailure = const StoreFailure();
      await _vm(c).create();
      expect(_state(c).problem, StoreNaverProblem.failed);
      expect(_state(c).results, sampleNaverPlaces);
    },
  );

  test('ignores retry and selection while creating', () async {
    final hold = Completer<void>();
    final stores = FakeStoreRepository()..holdCreateFromNaver = hold;
    final c = await _open(stores: stores);
    _vm(c).setName('한그릇 라멘');
    await _vm(c).search();
    _vm(c).select(sampleNaverPlaces.first.placeKey);

    final pending = _vm(c).create();
    await Future<void>.delayed(Duration.zero);
    expect(_state(c).creating, isTrue);

    // 보낸 키와 화면의 체크가 달라지거나 결과가 지워지면 안 된다.
    _vm(c).select(sampleNaverPlaces[1].placeKey);
    expect(_state(c).selectedKey, sampleNaverPlaces.first.placeKey);
    _vm(c).reset();
    expect(_state(c).results, sampleNaverPlaces);
    expect(_state(c).selectedKey, sampleNaverPlaces.first.placeKey);
    expect(_state(c).lastQuery, isNotNull);

    hold.complete();
    expect(await pending, isTrue);
    // 끝난 뒤에는 다시 고르고 되돌릴 수 있다.
    _vm(c).select(sampleNaverPlaces[1].placeKey);
    expect(_state(c).selectedKey, sampleNaverPlaces[1].placeKey);
    _vm(c).reset();
    expect(_state(c).results, isNull);
  });

  test('ignores retry and selection while searching', () async {
    final stores = FakeStoreRepository();
    final c = await _open(stores: stores);
    _vm(c).setName('한그릇 라멘');
    await _vm(c).search();
    _vm(c).select(sampleNaverPlaces.first.placeKey);

    final hold = Completer<void>();
    stores.holdNaverSearch = hold;
    final pending = _vm(c).search();
    await Future<void>.delayed(Duration.zero);
    expect(_state(c).searching, isTrue);

    _vm(c).select(sampleNaverPlaces[1].placeKey);
    expect(_state(c).selectedKey, sampleNaverPlaces.first.placeKey);
    _vm(c).reset();
    expect(_state(c).results, sampleNaverPlaces);

    hold.complete();
    await pending;
    expect(_state(c).searching, isFalse);
  });

  test('reset goes back to the input and keeps what was typed', () async {
    final c = await _open();
    _vm(c)
      ..setName('한그릇 라멘')
      ..setArea('성수동');
    await _vm(c).search();
    _vm(c).select(sampleNaverPlaces.first.placeKey);

    _vm(c).reset();

    expect(_state(c).results, isNull);
    expect(_state(c).selectedKey, isNull);
    expect(_state(c).name, '한그릇 라멘');
    expect(_state(c).area, '성수동');
    expect(_state(c).canSearch, isTrue);
  });

  test(
    'does not call the server again for the place it just created',
    () async {
      final stores = FakeStoreRepository();
      final c = await _open(stores: stores);
      c.listen(myStoreViewModelProvider, (_, _) {});
      await c.read(myStoreViewModelProvider.future);
      _vm(c).setName('한그릇 라멘');
      await _vm(c).search();
      _vm(c).select(sampleNaverPlaces.first.placeKey);
      expect(await _vm(c).create(), isTrue);
      expect(stores.naverCreates, hasLength(1));

      // 뒤로 와서 같은 후보로 다시 눌러도 A3에서 고친 값을 덮어쓰지 않는다.
      final edited = c.read(myStoreViewModelProvider).requireValue;
      expect(await _vm(c).create(), isTrue);
      expect(stores.naverCreates, hasLength(1));
      expect(c.read(myStoreViewModelProvider).requireValue, edited);
      expect(_state(c).creating, isFalse);
    },
  );

  test(
    'creates again after picking another place or searching again',
    () async {
      final stores = FakeStoreRepository();
      final c = await _open(stores: stores);
      c.listen(myStoreViewModelProvider, (_, _) {});
      await c.read(myStoreViewModelProvider.future);
      _vm(c).setName('한그릇 라멘');
      await _vm(c).search();
      _vm(c).select(sampleNaverPlaces.first.placeKey);
      await _vm(c).create();

      // 다른 후보를 골랐다가 처음 후보로 돌아오면 기억은 이미 지워져 서버가 다시 만든다.
      _vm(c).select(sampleNaverPlaces[1].placeKey);
      _vm(c).select(sampleNaverPlaces.first.placeKey);
      expect(await _vm(c).create(), isTrue);
      expect(stores.naverCreates, hasLength(2));

      // 다시 찾기(입력으로 돌아감) 뒤에도 같다.
      _vm(c).reset();
      await _vm(c).search();
      _vm(c).select(sampleNaverPlaces.first.placeKey);
      expect(await _vm(c).create(), isTrue);
      expect(stores.naverCreates, hasLength(3));

      // 같은 입력으로 다시 찾기만 해도 기억을 지운다.
      await _vm(c).search();
      _vm(c).select(sampleNaverPlaces.first.placeKey);
      expect(await _vm(c).create(), isTrue);
      expect(stores.naverCreates, hasLength(4));
    },
  );
}
