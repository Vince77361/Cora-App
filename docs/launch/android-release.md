# 안드로이드 출시 서명과 APK 빌드

Meta 제출용 APK를 출시 서명으로 만드는 순서다. 패키지 이름은 `com.cora.cora`로 둔다(소유자 결정, 2026-12-12). 키 생성과 비밀번호 입력은 소유자가 직접 한다. 에이전트는 키 파일을 만들거나 비밀번호를 정하지 않는다.

서명 설정은 `app/android/app/build.gradle.kts`에 있다. `app/android/key.properties`가 있으면 그 키로, 없으면 debug 키로 서명하고 빌드 로그에 "경고: key.properties가 없어 debug 키로 서명합니다"를 남긴다. debug 키로 서명한 APK는 Meta나 Play에 낼 수 없다. 제출용 빌드는 아래 5단계의 엄격 모드로 만들어, 키가 없으면 빌드가 멈추게 한다.

## 1. 업로드 키 만들기 (소유자가 실행)

터미널에서 아래 명령을 실행한다. `keytool`을 못 찾으면 `flutter doctor -v`에 나오는 Java 경로의 `bin/keytool`을 쓴다. 비밀번호와 이름 같은 정보는 명령이 묻는 창에 직접 입력한다. 명령줄이나 채팅에 적지 않는다.

```bash
mkdir -p ~/cora-keys
keytool -genkey -v -keystore ~/cora-keys/upload-keystore.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload
```

키 파일은 레포 밖(`~/cora-keys/`)에 둔다. 레포 안에 두면 실수로 커밋될 수 있다.

이 명령이 만드는 키스토어는 PKCS12 형식(Java 9 이상 기본값)이라 키 비밀번호가 저장소 비밀번호와 같다. 다른 값을 넣으면 서명이 `Cannot recover key`로 실패하므로 같은 값을 쓴다. 비밀번호는 영문·숫자 위주로 정한다. `key.properties`는 한글을 못 읽고 `\`, `:`, `=`, `#`에 이스케이프가 필요하다.

## 2. key.properties 만들기

```bash
cp app/android/key.properties.example app/android/key.properties
```

`app/android/key.properties`를 열어 `storePassword`, `keyPassword`, `keyAlias`, `storeFile`을 채운다. `keyAlias`는 위 명령의 `-alias`와 같은 `upload`, `storeFile`은 키 파일 경로다(`~/`로 시작해도 된다). 이 파일은 `.gitignore`에 들어 있어 커밋되지 않는다. 항목이 비어 있거나 예시 자리표시(`<...>`) 그대로면 빌드가 이유를 밝히고 멈춘다. 값 앞뒤 공백은 자동으로 잘린다.

## 3. 키 파일과 비밀번호 백업

`upload-keystore.jks`와 두 비밀번호를 비밀번호 관리자 등 안전한 곳 두 군데 이상에 백업한다. 잃으면 Play Console에서 업로드 키 재설정을 요청해야 하고, 그동안 업데이트를 올리지 못한다. 키 파일을 레포나 채팅에 올리지 않는다.

## 4. Meta용 키 해시

Meta 앱 설정에 넣는 키 해시:

```bash
keytool -exportcert -alias upload -keystore ~/cora-keys/upload-keystore.jks | openssl sha1 -binary | openssl base64
```

SHA-1 지문(Play Console, 일부 SDK 설정에서 요구):

```bash
keytool -list -v -alias upload -keystore ~/cora-keys/upload-keystore.jks
```

출력의 `SHA1:` 줄을 쓴다. Play App Signing을 쓰면 스토어 배포본은 Google이 다시 서명하므로, 그 경우 Meta에 넣을 해시는 Play Console의 앱 서명 키 지문에서 다시 구해야 한다 [확인 필요: Meta가 APK 직접 제출에도 업로드 키 해시를 그대로 받는지].

## 5. APK 빌드

API 주소는 스테이징 주소가 정해진 뒤 채운다. 빌드 설정은 `--dart-define-from-file`로 받는다(키 이름은 `app/config/dev.example.json` 참고).

Meta 제출용 빌드는 반드시 엄격 모드로 만든다. 환경 변수 `CORA_REQUIRE_RELEASE_KEY=true`가 켜져 있으면 `key.properties`가 없을 때 debug 키로 떨어지지 않고 빌드가 오류로 멈춘다. (`flutter build`는 임의의 `-P` 옵션을 Gradle에 넘기지 못해 환경 변수를 쓴다. Gradle을 직접 부를 때는 `-Pcora.requireReleaseKey=true`도 같은 뜻이다.)

```bash
cd app
CORA_REQUIRE_RELEASE_KEY=true flutter build apk --release --dart-define-from-file=config/<환경>.json
```

`<환경>.json`에는 `API_BASE_URL`(스테이징 주소, 미정), `CORA_ENV` 등을 넣는다 [확인 필요: 스테이징 설정 파일 이름과 값]. 결과물은 `app/build/app/outputs/flutter-apk/app-release.apk`다. 엄격 모드 없이 빌드하면(개발·CI) 키가 없을 때 debug 키로 서명되고 로그에 경고가 남는다. 그 APK는 제출하지 않는다.

### 필수: 제출 전 서명 확인

제출 전에 서명을 반드시 확인한다. `apksigner`는 Android SDK의 `build-tools/<버전>/`에 있고 보통 PATH에 없다. 아래는 저장소 루트에서 실행하는 형태다.

```bash
$ANDROID_HOME/build-tools/<버전>/apksigner verify --print-certs app/build/app/outputs/flutter-apk/app-release.apk
```

결과에 `CN=Android Debug`가 보이면 debug 키로 서명된 APK이므로 제출하지 않는다. 업로드 키의 인증서(1단계에서 입력한 이름)가 보여야 한다. [확인 필요: 아직 실제 키로 빌드해 보지 않았다.]
