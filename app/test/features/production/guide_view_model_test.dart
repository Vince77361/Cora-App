import 'package:cora/features/production/domain/production_repository.dart';
import 'package:cora/features/production/presentation/viewmodels/production_guide_view_model.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_production_repository.dart';

Future<(ProviderContainer, FakeProductionRepository)> _open({
  FakeProductionRepository? repo,
}) async {
  final fake = repo ?? FakeProductionRepository();
  final container = ProviderContainer(
    overrides: [productionRepositoryProvider.overrideWithValue(fake)],
  );
  addTearDown(container.dispose);
  // autoDispose provider라 읽는 동안 붙잡아 둔다.
  container.listen(productionGuideViewModelProvider(guideCollabId), (_, _) {});
  await container.read(productionGuideViewModelProvider(guideCollabId).future);
  return (container, fake);
}

ProductionGuideViewModel _vm(ProviderContainer c) =>
    c.read(productionGuideViewModelProvider(guideCollabId).notifier);

ProductionGuideState _state(ProviderContainer c) =>
    c.read(productionGuideViewModelProvider(guideCollabId)).requireValue;

List<String> _names(ProviderContainer c) => [
  for (final s in _state(c).scenes) s.name,
];

void main() {
  test('starts from the suggested scenes', () async {
    final (c, _) = await _open();

    expect(_names(c), ['세안', '옷 고르기', '주얼리 착용']);
    expect(_state(c).canAddScene, isTrue);
    expect(_state(c).canRemoveScene, isTrue);
  });

  test('adds scenes up to five and then refuses', () async {
    final (c, _) = await _open();

    _vm(c).addScene();
    _vm(c).addScene();
    _vm(c).addScene();

    expect(_state(c).scenes, hasLength(5));
    expect(_state(c).canAddScene, isFalse);
    expect(_names(c).last, '장면 5');
  });

  test('removes scenes down to one and never below', () async {
    final (c, _) = await _open();

    _vm(c).removeScene(0);
    _vm(c).removeScene(0);
    expect(_names(c), ['주얼리 착용']);
    expect(_state(c).canRemoveScene, isFalse);

    _vm(c).removeScene(0);
    expect(_names(c), ['주얼리 착용']);
  });

  test('renames and moves a scene keeping the ids with the names', () async {
    final (c, _) = await _open();
    final ids = [for (final s in _state(c).scenes) s.id];

    _vm(c).renameScene(1, '출근 가방 싸기');
    _vm(c).moveScene(0, 2);

    expect(_names(c), ['출근 가방 싸기', '주얼리 착용', '세안']);
    expect([for (final s in _state(c).scenes) s.id], [ids[1], ids[2], ids[0]]);
  });

  test('a blank name blocks saving and sending', () async {
    final (c, _) = await _open();

    expect(_state(c).canSubmit, isTrue);
    _vm(c).renameScene(0, '   ');

    expect(_state(c).canSubmit, isFalse);
    expect(await _vm(c).saveDraft(), isFalse);
  });

  test(
    'saves the private draft with trimmed names and keeps editing',
    () async {
      final (c, repo) = await _open();
      _vm(c).renameScene(0, '  아침 세안  ');

      expect(await _vm(c).saveDraft(), isTrue);

      expect(repo.savedDrafts.single, ['아침 세안', '옷 고르기', '주얼리 착용']);
      expect(_state(c).guide.canEdit, isTrue);
      expect(_state(c).notice, '나만 보는 초안으로 저장했어요. 브랜드에게는 아직 보이지 않아요.');
    },
  );

  test('requesting review locks the guide', () async {
    final (c, repo) = await _open();

    expect(await _vm(c).requestReview(), isTrue);

    expect(repo.reviewRequests, hasLength(1));
    expect(_state(c).guide.canEdit, isFalse);
    expect(_state(c).notice, '브랜드에 검토를 요청했어요.');
  });

  test('an editing action is ignored once the guide is locked', () async {
    final (c, _) = await _open(
      repo: FakeProductionRepository(guide: creatorGuide(canEdit: false)),
    );

    _vm(c).addScene();
    _vm(c).removeScene(0);
    _vm(c).renameScene(0, '바꾸기');
    _vm(c).moveScene(0, 1);

    expect(_names(c), ['세안', '옷 고르기', '주얼리 착용']);
    expect(await _vm(c).saveDraft(), isFalse);
  });

  test('a failed save keeps the edits and shows the server text', () async {
    final repo = FakeProductionRepository()
      ..failAction = const ProductionFailure(
        conflict: true,
        message: '이미 검토를 요청한 방향이에요.',
      );
    final (c, _) = await _open(repo: repo);
    _vm(c).renameScene(0, '아침 세안');

    expect(await _vm(c).saveDraft(), isFalse);

    expect(_names(c).first, '아침 세안');
    expect(_state(c).notice, '이미 검토를 요청한 방향이에요.');
    expect(_state(c).busy, isFalse);
  });

  test('a 409 refreshes the guide so the stale buttons are updated', () async {
    final repo = FakeProductionRepository()
      ..failAction = const ProductionFailure(
        conflict: true,
        message: '이미 검토를 요청한 방향이에요.',
      );
    final (c, _) = await _open(repo: repo);
    _vm(c).renameScene(0, '아침 세안');
    expect(_state(c).guide.canEdit, isTrue);
    final before = repo.fetchCount;
    // 그사이 서버에서는 검토 요청이 들어가 가이드가 잠겼다.
    repo.guide = creatorGuide(canEdit: false);

    expect(await _vm(c).saveDraft(), isFalse);

    expect(repo.fetchCount, before + 1);
    expect(_state(c).guide.canEdit, isFalse);
    expect(_state(c).notice, '이미 검토를 요청한 방향이에요.');
    // 고치던 장면 이름은 그대로 둔다.
    expect(_names(c).first, '아침 세안');
  });

  test('a non-409 failure does not refetch the guide', () async {
    final repo = FakeProductionRepository()
      ..failAction = const ProductionFailure();
    final (c, _) = await _open(repo: repo);
    final before = repo.fetchCount;

    expect(await _vm(c).saveDraft(), isFalse);

    expect(repo.fetchCount, before);
  });

  test('a failed save without server text shows the general text', () async {
    final repo = FakeProductionRepository()
      ..failAction = const ProductionFailure();
    final (c, _) = await _open(repo: repo);

    expect(await _vm(c).requestReview(), isFalse);

    expect(_state(c).notice, '처리하지 못했어요. 다시 시도해 주세요.');
  });

  test('the brand asks for a revision once', () async {
    final (c, repo) = await _open(
      repo: FakeProductionRepository(guide: brandGuide()),
    );

    expect(await _vm(c).requestRevision(), isTrue);

    expect(repo.revisionRequests, 1);
    expect(_state(c).guide.canRequestRevision, isFalse);
    expect(_state(c).notice, '방향 수정을 요청했어요.');
  });
}
