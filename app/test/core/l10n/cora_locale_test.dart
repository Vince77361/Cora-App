import 'package:cora/core/l10n/cora_locale.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../features/auth/fake_auth_repository.dart';
import '../../support/pump_cora_app.dart';

void main() {
  testWidgets('the app runs in Korean so built-in strings are Korean', (
    tester,
  ) async {
    await pumpCoraApp(tester, auth: FakeAuthRepository());

    final app = tester.widget<MaterialApp>(find.byType(MaterialApp));
    expect(app.locale, coraLocale);
    expect(app.supportedLocales, coraSupportedLocales);
    expect(app.localizationsDelegates, coraLocalizationsDelegates);

    final context = tester.element(find.byType(Navigator).first);
    expect(Localizations.localeOf(context), const Locale('ko'));
    expect(MaterialLocalizations.of(context).okButtonLabel, '확인');
    expect(MaterialLocalizations.of(context).cancelButtonLabel, '취소');
  });
}
