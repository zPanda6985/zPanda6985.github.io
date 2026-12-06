import java.util.Properties

plugins {
    id("com.android.application")
}

// Where the web app lives. The APK opens this site full screen (Trusted Web Activity);
// app updates come from the site itself, so the APK rarely needs a rebuild.
val siteHost = "zpanda6985.github.io"
val launchUrl = "https://$siteHost/"

// Signing key: android/keystore.properties (not committed). Keep it and the .keystore file safe:
// an update of the installed app must be signed with the same key.
val ks = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

android {
    namespace = "app.uniplaner.twa"
    compileSdk = 36

    defaultConfig {
        applicationId = "app.uniplaner.twa"
        minSdk = 23
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"
        manifestPlaceholders["hostName"] = siteHost
        manifestPlaceholders["launchUrl"] = launchUrl
        resValue("string", "asset_statements",
            "[{\"relation\":[\"delegate_permission/common.handle_all_urls\"],\"target\":{\"namespace\":\"web\",\"site\":\"https://$siteHost\"}}]")
    }

    signingConfigs {
        create("release") {
            if (ks.isNotEmpty()) {
                storeFile = rootProject.file(ks.getProperty("storeFile"))
                storePassword = ks.getProperty("storePassword")
                keyAlias = ks.getProperty("keyAlias")
                keyPassword = ks.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("release")
        }
    }

    buildFeatures {
        resValues = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.6.2")
}
