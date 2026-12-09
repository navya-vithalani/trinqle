# Native Android Decisions (v2.2)

Living record of native Android capabilities, build steps, and architecture choices proved in v2.2.

---

## 1. Build & Gradle Setup (Kotlin + Capacitor 9)
- **AGP built-in Kotlin (`android/app/build.gradle`, `android/build.gradle`):** The project uses `com.android.tools.build:gradle:9.4.1` and Gradle `9.8.2`, which provide first-class Kotlin compilation without an external `kotlin-android` classpath plugin. Adding `compileOptions` (`JavaVersion.VERSION_21`) and `kotlin { jvmToolchain(21) }` in `android/app/build.gradle` compiles Kotlin files under `android/app/src/main/java/` alongside `MainActivity.java`.
- **ProGuard / R8 (`android/app/proguard-rules.pro`):** Release builds run `minifyEnabled true`. Added `-keep class com.sqeptix.trinqle.widget.** { *; }` alongside `MainActivity$TrinqlePrintBridge` so `TrinqleWidgetProvider` and `WidgetBridgePlugin` remain intact in release APKs.

## 2. 2x2 Home-Screen Widget & Deep Link
- **Widget UI choice (`RemoteViews` XML vs Jetpack Glance):** Used a Kotlin `AppWidgetProvider` (`TrinqleWidgetProvider.kt`) with an XML `RemoteViews` layout (`trinqle_widget_2x2.xml`) instead of Jetpack Glance. For a single fixed 2x2 widget with character-stage pattern backdrop (`StagePatternBackdrop` / tiled `BitmapDrawable`), top-left stylized `Trinqle` label, companion image, and greeting text (where tapping anywhere opens Quick Capture via `trinqle://capture`), `RemoteViews` avoids adding Jetpack Compose + Glance compiler/runtime dependencies while supporting dynamic theme surface/accent tinting and character-stage blending across Android 8–16.
- **Pre-rendered character drawables (`scripts/generate-android-assets.mjs`):** Android `RemoteViews` cannot render SVG assets directly, so `generate-android-assets.mjs` converts all 7 SVG characters in `src/characters/` to 256×256 transparent PNGs (`trinqle_char_<id>.png`) and generates `trinqle_widget_preview.png` inside `android/app/src/main/res/drawable-nodpi/`.
- **Bridge & SharedPreferences (`WidgetBridgePlugin.kt`, `src/core/native/widget.ts`):** Registered `WidgetBridgePlugin` in `MainActivity.java` before `super.onCreate()`. `App.tsx` calls `syncNativeWidget()` on startup and whenever `characterId`, `userName`, or `themeId` changes, persisting theme tokens + companion metadata in `trinqle_widget_prefs` and refreshing widgets via `AppWidgetManager`.
- **Deep link (`trinqle://capture`):** Registered a dedicated `<intent-filter>` (`android:scheme="trinqle"`, `android:host="capture"`) on `MainActivity` in `AndroidManifest.xml`. `App.tsx` reads `CapacitorApp.getLaunchUrl()` (cold start) and `CapacitorApp.addListener('appUrlOpen')` (warm start) using `parseTrinqleDeepLink()`. When PIN lock is active, `pendingCaptureRoute` waits until unlock before opening `QuickCaptureSheet`.

### Files Added / Modified for Widget & Deep Link
- `scripts/generate-android-assets.mjs` & `android/app/src/main/res/drawable-nodpi/trinqle_*.png`
- `android/app/build.gradle`, `android/app/proguard-rules.pro`, `android/app/src/main/AndroidManifest.xml`, `android/app/src/main/res/values/strings.xml`
- `android/app/src/main/res/drawable/trinqle_widget_*.xml`, `android/app/src/main/res/layout/trinqle_widget_2x2.xml`, `android/app/src/main/res/xml/trinqle_widget_info.xml`
- `android/app/src/main/java/com/sqeptix/trinqle/widget/TrinqleWidgetProvider.kt`, `WidgetBridgePlugin.kt`, `MainActivity.java`
- `src/core/native/widget.ts`, `src/core/native/deepLink.ts`, `src/ui/capture/QuickCaptureSheet.tsx`, `src/ui/App.tsx`
- `src/test/widgetBridge.test.ts`

## 3. Voice, Icons & Media Capture Notes
- **Android Device Speech Only (`providers/deviceSpeech.ts`, `DeviceSpeechPlugin.kt`, `AndroidManifest.xml`):** Removed all cloud APIs and bundled Whisper/ONNX WASM weights so the app stays lightweight and 100% free of third-party speech dependencies. Native dictation uses Kotlin `DeviceSpeechPlugin` wrapping Android `SpeechRecognizer` (`createOnDeviceSpeechRecognizer` on API 33+ when offline recognition is available, plus `<queries>` `android.speech.RecognitionService` for Android 11+ visibility), with browser `SpeechRecognition` as desktop fallback.
- **Direct Adaptive Launcher Icon Generation (`scripts/generate-android-assets.mjs`):** Replaced `@capacitor/assets` in Android icon generation with direct `sharp` output from `public/icons/logo.svg` (`432x432` xxxhdpi foreground/background without XML insets, `192x192` legacy mipmaps, `ic_stat_trinqle`, splash screens, and widget PNGs) on every `prebuild` / `build`.
- **WebView audio/photo/video & Camera Screen (`CameraCaptureModal.tsx`):** Implemented WebView-first `MediaRecorder` and interactive `getUserMedia` camera/video capture (double-tap selfie toggle, photo tap, 30s hold video countdown, `<input type="file" capture="environment">` fallback when `getUserMedia` camera is unavailable), pending real-device APK smoke verification on physical hardware.
