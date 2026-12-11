import 'package:cora/features/server_config/domain/app_version.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('isBelowMinimumVersion', () {
    test('compares each part as a number, not as text', () {
      expect(isBelowMinimumVersion('1.9.0', '1.10.0'), isTrue);
      expect(isBelowMinimumVersion('1.10.0', '1.9.0'), isFalse);
      expect(isBelowMinimumVersion('2.0.0', '10.0.0'), isTrue);
      expect(isBelowMinimumVersion('1.0.9', '1.0.10'), isTrue);
    });

    test('lets an equal or newer version through', () {
      expect(isBelowMinimumVersion('1.2.3', '1.2.3'), isFalse);
      expect(isBelowMinimumVersion('1.2.4', '1.2.3'), isFalse);
      expect(isBelowMinimumVersion('1.3.0', '1.2.9'), isFalse);
      expect(isBelowMinimumVersion('2.0.0', '1.99.99'), isFalse);
    });

    test('ignores the build number', () {
      expect(isBelowMinimumVersion('1.2.0+7', '1.2.0'), isFalse);
      expect(isBelowMinimumVersion('1.2.0', '1.2.0+99'), isFalse);
      expect(isBelowMinimumVersion('1.1.9+500', '1.2.0'), isTrue);
    });

    test('does not block anyone when the minimum is missing', () {
      expect(isBelowMinimumVersion('1.0.0', null), isFalse);
      expect(isBelowMinimumVersion('1.0.0', ''), isFalse);
    });

    test('does not block anyone when either value is malformed', () {
      for (final bad in ['1.2', '1', 'v1.2.3', '1.2.3-beta', '1.2.x', ' ']) {
        expect(isBelowMinimumVersion('1.0.0', bad), isFalse, reason: bad);
        expect(isBelowMinimumVersion(bad, '9.0.0'), isFalse, reason: bad);
      }
      expect(isBelowMinimumVersion(null, '9.0.0'), isFalse);
      // 정수 범위를 넘는 숫자도 읽지 못한 값이다.
      expect(
        isBelowMinimumVersion('1.0.0', '99999999999999999999.0.0'),
        isFalse,
      );
    });
  });

  group('parseAppVersion', () {
    test('reads three numeric parts and drops the build number', () {
      expect(parseAppVersion('1.2.3'), [1, 2, 3]);
      expect(parseAppVersion('10.0.25+4'), [10, 0, 25]);
      expect(parseAppVersion('1.2.3.4'), isNull);
      expect(parseAppVersion('01.2.3'), [1, 2, 3]);
    });
  });
}
