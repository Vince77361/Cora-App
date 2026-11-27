/// 앱에서 쓰는 역할. 광고주와 크리에이터.
///
/// store는 화면에서 '광고주'다(광고주 통합 M1). 서버의 역할 이름 STORE, CREATOR와 일대일이다.
/// 서버 타입은 data 계층 안에서만 쓰고 여기로 옮겨 온다.
enum UserRole { store, creator }
