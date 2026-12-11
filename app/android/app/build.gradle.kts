import java.io.FileInputStream
import java.util.Properties

plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// 출시 서명 정보는 레포 밖 키 파일을 가리키는 app/android/key.properties에서 읽는다.
// 이 파일은 .gitignore에 들어 있어 비밀번호가 커밋되지 않는다. 양식은 key.properties.example.
val keystoreProperties = Properties()
val keystorePropertiesFile = rootProject.file("key.properties")
val hasReleaseKey = keystorePropertiesFile.exists()
if (hasReleaseKey) {
    FileInputStream(keystorePropertiesFile).use { keystoreProperties.load(it) }
}

// 엄격 모드: 켜져 있으면 key.properties가 없을 때 debug 키로 떨어지지 않고 설정 단계에서 멈춘다.
// Meta·스토어 제출용 빌드가 실수로 debug 서명이 되는 것을 막으려는 것이다. 꺼져 있으면(기본)
// 다른 개발자와 CI는 key.properties 없이도 debug 키로 빌드된다.
// `flutter build`는 임의의 -P를 Gradle에 넘기지 못하므로 환경 변수 CORA_REQUIRE_RELEASE_KEY=true도 받는다.
val requireReleaseKey =
    project.findProperty("cora.requireReleaseKey")?.toString() == "true" ||
        System.getenv("CORA_REQUIRE_RELEASE_KEY") == "true"
if (requireReleaseKey && !hasReleaseKey) {
    throw GradleException(
        "출시 키가 필요한 빌드인데 app/android/key.properties가 없습니다. " +
            "docs/launch/android-release.md의 1~2단계를 먼저 하세요."
    )
}

// key.properties는 있는데 항목이 빠진 경우, 조용히 debug 키로 떨어지면 출시용 APK를
// 잘못 만들 수 있다. 그래서 빌드를 멈추고 어떤 키가 없는지 알린다.
// 값 앞뒤 공백은 별칭·경로를 어긋나게 하므로 자르고, 예시 파일의 자리표시(<...>)가 그대로면 멈춘다.
fun requiredKeyProperty(name: String): String {
    val value = keystoreProperties.getProperty(name)?.trim()
    if (value.isNullOrEmpty()) {
        throw GradleException("key.properties에 '$name' 값이 없습니다. key.properties.example을 확인하세요.")
    }
    if (value.startsWith("<")) {
        throw GradleException("key.properties의 '$name'이 예시 자리표시 그대로입니다. 실제 값으로 바꾸세요.")
    }
    return value
}

android {
    namespace = "com.cora.cora"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        // 패키지 이름은 소유자가 com.cora.cora 그대로 쓰기로 결정했다(2026-12-12).
        // Meta 앱 등록과 Play 업로드에 쓰이므로 출시 후에는 바꾸지 않는다.
        applicationId = "com.cora.cora"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = 26
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    signingConfigs {
        // key.properties가 있을 때만 release 서명 설정을 만든다.
        // 없는 환경(다른 개발자, CI)에서는 이 블록이 비어 있어도 빌드가 깨지지 않는다.
        if (hasReleaseKey) {
            create("release") {
                keyAlias = requiredKeyProperty("keyAlias")
                keyPassword = requiredKeyProperty("keyPassword")
                // 키스토어는 레포 밖에 두므로 "~/"를 홈 폴더로 풀어 준다. Gradle의 file()은 "~"를 풀지 않는다.
                storeFile = file(
                    requiredKeyProperty("storeFile")
                        .replaceFirst(Regex("^~(?=/|$)"), Regex.escapeReplacement(System.getProperty("user.home")))
                )
                storePassword = requiredKeyProperty("storePassword")
            }
        }
    }

    buildTypes {
        release {
            // key.properties가 있으면 업로드 키로, 없으면 debug 키로 서명한다.
            // debug 키 서명본은 `flutter run --release`와 CI 빌드 확인용이며 스토어·Meta에는 낼 수 없다.
            // 경로 오타 등으로 조용히 debug 서명이 되면 제출 직전까지 모르므로 경고를 남긴다(비밀값은 넣지 않는다).
            signingConfig = if (hasReleaseKey) {
                signingConfigs.getByName("release")
            } else {
                logger.warn("경고: key.properties가 없어 debug 키로 서명합니다. 제출용 APK가 아닙니다.")
                signingConfigs.getByName("debug")
            }
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}
