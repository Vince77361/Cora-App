import 'package:cora/core/phone/phone_format.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('masks the middle four digits', () {
    expect(maskPhone('01000000003'), '010-****-0003');
  });

  test('formats eleven digits with dashes', () {
    expect(formatPhone('01000000013'), '010-0000-0013');
  });

  test('returns anything that is not eleven digits as it is', () {
    expect(maskPhone('010'), '010');
    expect(formatPhone('0100000'), '0100000');
    expect(maskPhone(''), '');
    expect(formatPhone('010000000030'), '010000000030');
  });
}
