import 'package:cora/features/auth/data/supabase_phone_change.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('converts a domestic number to E.164', () {
    expect(toE164Kr('01000000003'), '+821000000003');
  });

  test('converts a stored number back with or without the plus sign', () {
    expect(fromE164Kr('821000000003'), '01000000003');
    expect(fromE164Kr('+821000000003'), '01000000003');
  });

  test('returns null for a missing or non-Korean stored number', () {
    expect(fromE164Kr(null), isNull);
    expect(fromE164Kr(''), isNull);
    expect(fromE164Kr('14155550100'), isNull);
    expect(fromE164Kr('8210000'), isNull);
  });
}
