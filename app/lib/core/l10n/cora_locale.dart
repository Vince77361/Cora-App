import 'package:flutter/widgets.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

// 앱은 한국어 서비스라 기기 언어와 무관하게 한국어로 고정한다. 로캘을 정하지 않으면 기본 달력·대화상자·
// 글자 선택 메뉴 같은 Flutter 내장 문구가 영어로 나온다.

/// 앱의 로캘.
const coraLocale = Locale('ko');

/// 지원하는 로캘은 한국어 하나다. 기기가 다른 언어여도 [coraLocale]이 이긴다.
const coraSupportedLocales = <Locale>[Locale('ko')];

/// 달력·대화상자·편집 메뉴가 쓰는 내장 문구의 한국어 번역.
final List<LocalizationsDelegate<dynamic>> coraLocalizationsDelegates =
    List.unmodifiable(const [
      GlobalMaterialLocalizations.delegate,
      GlobalWidgetsLocalizations.delegate,
      GlobalCupertinoLocalizations.delegate,
    ]);
