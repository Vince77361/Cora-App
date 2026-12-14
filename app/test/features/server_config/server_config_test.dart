import 'dart:convert';

import 'package:cora/features/offer_terms/domain/offer_terms.dart';
import 'package:cora/features/server_config/data/api_server_config_repository.dart';
import 'package:cora/features/server_config/domain/server_config.dart';
import 'package:cora/features/server_config/domain/server_config_repository.dart';
import 'package:cora/features/server_config/presentation/viewmodels/server_config_view_model.dart';
import 'package:cora_api/api.dart' as api;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_http_client.dart';
import 'fake_server_config_repository.dart';

const _configJson = {
  'deliveryConfirmationEnabled': true,
  'termsVersion': 'terms-1',
  'privacyVersion': 'privacy-1',
  'requireAge14': true,
  'minAppVersion': null,
  'storeUrls': {'ios': null, 'android': null},
  'notices': {'collaborationDisclaimer': '면책 문구'},
  'feeRates': {'storeOffer': 10, 'brandContract': 12, 'bid': 8},
  'reward': {
    'countingDays': 7,
    'fixedCash': {
      'maxByCommissioner': {'store': 1000000, 'brand': 10000000},
      'presets': [0, 30000, 50000, 100000],
      'step': 10000,
    },
    'perViewCap': {
      'default': 60000,
      'max': 300000,
      'min': 10000,
      'step': 10000,
    },
    'usageRightsDefault': 'STORE_REPOST_3M',
    'clickRate': {'default': 200, 'max': 1000, 'min': 50, 'step': 50},
    'viewRate': {'default': 2000, 'max': 5000, 'min': 1000, 'step': 500},
    'voucher': {
      'defaultName': '식사권',
      'defaultPeople': 2,
      'defaultValue': 40000,
      'maxPeople': 10,
      'minValue': 1000,
      'maxValue': 1000000,
    },
  },
};

ApiServerConfigRepository _repo(FakeHttpClient fake) =>
    ApiServerConfigRepository(
      api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = fake,
    );

void main() {
  group('ApiServerConfigRepository', () {
    test('reads the ranges and fee rates from GET /config', () async {
      final fake = FakeHttpClient()..body = jsonEncode(_configJson);

      final config = await _repo(fake).fetch();

      expect(fake.requests.single.url.path, '/config');
      expect(config.reward.viewRate.values, [
        1000,
        1500,
        2000,
        2500,
        3000,
        3500,
        4000,
        4500,
        5000,
      ]);
      // 블로그 글의 클릭 단가 범위(원/클릭)도 서버가 준 값 그대로다.
      expect(config.reward.clickRate.min, 50);
      expect(config.reward.clickRate.max, 1000);
      expect(config.reward.clickRate.defaultValue, 200);
      expect(config.reward.clickRate.values.length, 20);
      expect(config.reward.perViewCap.values.first, 10000);
      expect(config.reward.perViewCap.values.last, 300000);
      expect(config.reward.fixedCash.presets, [0, 30000, 50000, 100000]);
      expect(config.reward.fixedCash.storeMax, 1000000);
      expect(config.reward.voucher.maxPeople, 10);
      expect(config.reward.voucher.minValue, 1000);
      expect(config.reward.voucher.maxValue, 1000000);
      expect(config.reward.usageRightsDefault, UsageRights.storeRepost3m);
      expect(config.reward.countingDays, 7);
      expect(config.feeRates.storeOffer, 10);
      expect(config.feeRates.bid, 8);
    });

    test('reads server config without brand values', () async {
      // 생성 모델에는 통합 2 전까지 브랜드 값(브랜드 고정비 최대, 브랜드 계약 수수료율)이 남아 있다. 앱은 읽지 않는다.
      final fake = FakeHttpClient()..body = jsonEncode(_configJson);

      final config = await _repo(fake).fetch();

      expect(
        config.reward.fixedCash,
        isA<FixedCashLimits>()
            .having((f) => f.storeMax, 'storeMax', 1000000)
            .having((f) => f.step, 'step', 10000),
      );
      expect(
        config.feeRates,
        isA<FeeRates>()
            .having((f) => f.storeOffer, 'storeOffer', 10)
            .having((f) => f.bid, 'bid', 8),
      );
    });

    test('reads whether delivery confirmation is turned on', () async {
      final on = FakeHttpClient()..body = jsonEncode(_configJson);
      final off = FakeHttpClient()
        ..body = jsonEncode({
          ..._configJson,
          'deliveryConfirmationEnabled': false,
        });

      expect((await _repo(on).fetch()).deliveryConfirmationEnabled, isTrue);
      expect((await _repo(off).fetch()).deliveryConfirmationEnabled, isFalse);
    });

    test(
      'reads no minimum version and no store urls when the server has none',
      () async {
        final fake = FakeHttpClient()..body = jsonEncode(_configJson);

        final config = await _repo(fake).fetch();

        expect(config.minAppVersion, isNull);
        expect(config.storeUrls.ios, isNull);
        expect(config.storeUrls.android, isNull);
      },
    );

    test('reads the minimum app version and the store urls', () async {
      final fake = FakeHttpClient()
        ..body = jsonEncode({
          ..._configJson,
          'minAppVersion': '1.2.0',
          'storeUrls': {
            'ios': 'https://apps.apple.com/kr/app/cora/id0000000000',
            'android': 'https://play.google.com/store/apps/details?id=kr.cora',
          },
        });

      final config = await _repo(fake).fetch();

      expect(config.minAppVersion, '1.2.0');
      expect(
        config.storeUrls.ios,
        Uri.parse('https://apps.apple.com/kr/app/cora/id0000000000'),
      );
      expect(
        config.storeUrls.android,
        Uri.parse('https://play.google.com/store/apps/details?id=kr.cora'),
      );
    });

    test('drops store urls that are not https so they never open', () async {
      final fake = FakeHttpClient()
        ..body = jsonEncode({
          ..._configJson,
          'storeUrls': {
            'ios': 'itms-apps://apps.apple.com/app/id0000000000',
            'android': 'http://play.google.com/store/apps/details?id=kr.cora',
          },
        });

      final config = await _repo(fake).fetch();

      expect(config.storeUrls.ios, isNull);
      expect(config.storeUrls.android, isNull);
    });

    test('reads the document versions and the age requirement', () async {
      final fake = FakeHttpClient()
        ..body = jsonEncode({..._configJson, 'requireAge14': false});

      final config = await _repo(fake).fetch();

      expect(config.termsVersion, 'terms-1');
      expect(config.privacyVersion, 'privacy-1');
      expect(config.requireAge14, isFalse);
    });

    test('reads the collaboration disclaimer from the notices', () async {
      final fake = FakeHttpClient()..body = jsonEncode(_configJson);

      expect((await _repo(fake).fetch()).collaborationDisclaimer, '면책 문구');
    });

    test(
      'keeps a blank disclaimer empty so the screens hide the line',
      () async {
        final fake = FakeHttpClient()
          ..body = jsonEncode({
            ..._configJson,
            'notices': {'collaborationDisclaimer': '   '},
          });

        expect((await _repo(fake).fetch()).collaborationDisclaimer, isEmpty);
      },
    );

    test('builds the default terms from the defaults in the config', () async {
      final fake = FakeHttpClient()..body = jsonEncode(_configJson);

      final terms = (await _repo(fake).fetch()).defaultTerms;

      expect(terms.format, ContentFormat.reels);
      expect(
        terms.reward,
        const Reward(
          voucher: Voucher(name: '식사권', value: 40000, people: 2),
          viewPay: ViewPay(ratePerThousand: 2000, cap: 60000),
        ),
      );
      expect(terms.reward.maxCashBurden, 60000);
      expect(terms.usageRights, UsageRights.storeRepost3m);
    });

    test('turns any failure into a ServerConfigFailure', () async {
      final fake = FakeHttpClient()
        ..statusCode = 500
        ..body = '{"error":{"code":"INTERNAL","message":"x","details":null}}';

      await expectLater(
        _repo(fake).fetch(),
        throwsA(isA<ServerConfigFailure>()),
      );
    });
  });

  group('a step that is not positive', () {
    // 눈금이 0 이하이면 값을 세는 반복이 끝나지 않으므로 설정 자체를 믿지 않는다.
    for (final broken in ['viewRate', 'clickRate', 'perViewCap']) {
      test('in $broken fails the read', () async {
        final json =
            jsonDecode(jsonEncode(_configJson)) as Map<String, dynamic>;
        ((json['reward'] as Map)[broken] as Map)['step'] = 0;
        final fake = FakeHttpClient()..body = jsonEncode(json);

        await expectLater(
          _repo(fake).fetch(),
          throwsA(isA<ServerConfigFailure>()),
        );
      });
    }

    test('in the fixed cash step fails the read', () async {
      final json = jsonDecode(jsonEncode(_configJson)) as Map<String, dynamic>;
      (((json['reward'] as Map)['fixedCash']) as Map)['step'] = -10000;
      final fake = FakeHttpClient()..body = jsonEncode(json);

      await expectLater(
        _repo(fake).fetch(),
        throwsA(isA<ServerConfigFailure>()),
      );
    });
  });

  group('StepRange', () {
    test('knows which values are on its steps', () {
      const range = StepRange(
        min: 1000,
        max: 5000,
        step: 500,
        defaultValue: 2000,
      );
      expect(range.contains(2500), isTrue);
      expect(range.contains(2400), isFalse);
      expect(range.contains(5500), isFalse);
      expect(range.contains(500), isFalse);
    });
  });

  group('serverConfigViewModelProvider', () {
    test('reads once and keeps the value', () async {
      final repo = FakeServerConfigRepository();
      final container = ProviderContainer(
        overrides: [serverConfigRepositoryProvider.overrideWithValue(repo)],
      );
      addTearDown(container.dispose);

      final first = await container.read(serverConfigViewModelProvider.future);
      final second = await container.read(serverConfigViewModelProvider.future);

      expect(first, same(second));
      expect(repo.fetchCalls, 1);
    });

    test('can be retried after a failure', () async {
      final repo = FakeServerConfigRepository()..fail = true;
      final container = ProviderContainer(
        overrides: [serverConfigRepositoryProvider.overrideWithValue(repo)],
      );
      addTearDown(container.dispose);
      final sub = container.listen(serverConfigViewModelProvider, (_, _) {});
      addTearDown(sub.close);

      await expectLater(
        container.read(serverConfigViewModelProvider.future),
        throwsA(isA<ServerConfigFailure>()),
      );
      expect(container.read(serverConfigViewModelProvider).hasError, isTrue);

      repo.fail = false;
      container.read(serverConfigViewModelProvider.notifier).reload();
      final config = await container.read(serverConfigViewModelProvider.future);

      expect(config.feeRates.storeOffer, 10);
      expect(repo.fetchCalls, 2);
    });
  });
}
