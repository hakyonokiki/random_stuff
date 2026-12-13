plugins {
    alias(libs.plugins.android.application)
}

android {
    namespace = "org.tripledash.game"
    compileSdk = 35

    defaultConfig {
        applicationId = "org.tripledash.game"
        minSdk = 21
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"
    }

    // Релизная сборка подписывается ключом из переменных окружения (см. CI).
    // Если ключа нет — используется отладочный, чтобы APK всё равно можно было установить.
    val keystorePath: String? = System.getenv("TRIPLEDASH_KEYSTORE_FILE")
    signingConfigs {
        if (!keystorePath.isNullOrBlank()) {
            create("release") {
                storeFile = file(keystorePath)
                storePassword = System.getenv("TRIPLEDASH_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("TRIPLEDASH_KEY_ALIAS")
                keyPassword = System.getenv("TRIPLEDASH_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
