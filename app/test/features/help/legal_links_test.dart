import 'package:cora/features/help/presentation/legal_links.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('builds legal links with sections', () {
    expect(
      legalUri('https://cora.example/legal', section: 'terms').toString(),
      'https://cora.example/legal#terms',
    );
    expect(
      legalUri('https://cora.example/legal', section: 'privacy').toString(),
      'https://cora.example/legal#privacy',
    );
  });

  test('builds the legal link without a section', () {
    expect(
      legalUri('https://cora.example/legal').toString(),
      'https://cora.example/legal',
    );
  });

  test('returns null for an empty legal url', () {
    expect(legalUri(''), isNull);
    expect(legalUri('   ', section: 'terms'), isNull);
  });
}
