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

// key.properties는 있는데 항목이 빠진 경우, 조용히 debug 키로 떨어지면 출시용 APK를
// 잘못 만들 수 있다. 그래서 빌드를 멈추고 어떤 키가 없는지 알린다.
fun requiredKeyProperty(name: String): String =
    keystoreProperties.getProperty(name)?.takeIf { it.isNotBlank() }
        ?: throw GradleException("key.properties에 '$name' 값이 없습니다. key.properties.example을 확인하세요.")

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
                        .replaceFirst(Regex("^~(?=/|$)"), System.getProperty("user.home"))
                )
                storePassword = requiredKeyProperty("storePassword")
            }
        }
    }

    buildTypes {
        release {
            // key.properties가 있으면 업로드 키로, 없으면 debug 키로 서명한다.
            // debug 키 서명본은 `flutter run --release`와 CI 빌드 확인용이며 스토어·Meta에는 낼 수 없다.
            signingConfig = if (hasReleaseKey) {
                signingConfigs.getByName("release")
            } else {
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
