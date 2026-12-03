import 'package:cora/core/phone/phone_format.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('masks the middle four digits', () {
    expect(maskPhone('01000000003'), '010-****-0003');
  });

  test('formats eleven digits with dashes', () {
    expect(formatPhone('01000000013'), '010-0000-0013');
  });

  test('formats anything that is not eleven digits as it is', () {
    expect(formatPhone('0100000'), '0100000');
    expect(formatPhone(''), '');
    expect(formatPhone('010000000030'), '010000000030');
  });

  test('masks all but the last four digits when it is not eleven digits', () {
    expect(maskPhone('0100000'), '****0000');
    expect(maskPhone('010000000030'), '****0030');
    expect(maskPhone('0000'), '****');
    expect(maskPhone('010'), '****');
    expect(maskPhone(''), '****');
  });
}
