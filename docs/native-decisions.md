# Native Android Decisions (v2.2)

Living record of native Android capabilities, build steps, and architecture choices proved in v2.2.

---

## 1. Build & Gradle Setup (Kotlin + Capacitor 9)
- **AGP built-in Kotlin (`android/app/build.gradle`, `android/build.gradle`):** The project uses `com.android.tools.build:gradle:9.4.1` and Gradle `9.8.2`, which provide first-class Kotlin compilation without an external `kotlin-android` classpath plugin. Adding `compileOptions` (`JavaVersion.VERSION_21`) and `kotlin { jvmToolchain(21) }` in `android/app/build.gradle` compiles Kotlin files under `android/app/src/main/java/` alongside `MainActivity.java`.
- **ProGuard / R8 (`android/app/proguard-rules.pro`):** Release builds run `minifyEnabled true`. Added `-keep class com.sqeptix.trinqle.widget.** { *; }` alongside `MainActivity$TrinqlePrintBridge` so `TrinqleWidgetProvider` and `WidgetBridgePlugin` remain intact in release APKs.

## 2. 2x2 Home-Screen Widget & Deep Link (`Section F`)
- **Widget UI choice (`RemoteViews` XML vs Jetpack Glance):** Used a Kotlin `AppWidgetProvider` (`TrinqleWidgetProvider.kt`) with an XML `RemoteViews` layout (`trinqle_widget_2x2.xml`) instead of Jetpack Glance. For a single fixed 2x2 widget with one image, greeting text, and one CTA button, `RemoteViews` avoids adding Jetpack Compose + Glance compiler/runtime dependencies while supporting dynamic theme surface/accent tinting via shape drawables + `setColorFilter` across Android 8–16.
- **Pre-rendered character drawables (`scripts/generate-android-assets.mjs`):** Android `RemoteViews` cannot render SVG assets directly, so `generate-android-assets.mjs` converts all 7 SVG characters in `src/characters/` to 256×256 transparent PNGs (`trinqle_char_<id>.png`) and generates `trinqle_widget_preview.png` inside `android/app/src/main/res/drawable-nodpi/`.
- **Bridge & SharedPreferences (`WidgetBridgePlugin.kt`, `src/core/native/widget.ts`):** Registered `WidgetBridgePlugin` in `MainActivity.java` before `super.onCreate()`. `App.tsx` calls `syncNativeWidget()` on startup and whenever `characterId`, `userName`, or `themeId` changes, persisting theme tokens + companion metadata in `trinqle_widget_prefs` and refreshing widgets via `AppWidgetManager`.
- **Deep link (`trinqle://capture`):** Registered a dedicated `<intent-filter>` (`android:scheme="trinqle"`, `android:host="capture"`) on `MainActivity` in `AndroidManifest.xml`. `App.tsx` reads `CapacitorApp.getLaunchUrl()` (cold start) and `CapacitorApp.addListener('appUrlOpen')` (warm start) using `parseTrinqleDeepLink()`. When PIN lock is active, `pendingCaptureRoute` waits until unlock before opening `QuickCaptureSheet`.

### Files Added / Modified in Section F
- `scripts/generate-android-assets.mjs` & `android/app/src/main/res/drawable-nodpi/trinqle_*.png`
- `android/app/build.gradle`, `android/app/proguard-rules.pro`, `android/app/src/main/AndroidManifest.xml`, `android/app/src/main/res/values/strings.xml`
- `android/app/src/main/res/drawable/trinqle_widget_*.xml`, `android/app/src/main/res/layout/trinqle_widget_2x2.xml`, `android/app/src/main/res/xml/trinqle_widget_info.xml`
- `android/app/src/main/java/com/sqeptix/trinqle/widget/TrinqleWidgetProvider.kt`, `WidgetBridgePlugin.kt`, `MainActivity.java`
- `src/core/native/widget.ts`, `src/core/native/deepLink.ts`, `src/ui/capture/QuickCaptureSheet.tsx`, `src/ui/App.tsx`
- `src/test/widgetBridgeF.test.ts`

## 3. Voice, Icons & Media Capture Notes (`Sections A & B` + Pre-Release Polish)
- **Cloud & Device Speech (`providers/deepgram.ts`, `providers/groq.ts`, `providers/deviceSpeech.ts`, `DeviceSpeechPlugin.kt`):** Default cloud provider uses Deepgram Nova-3 WebSocket (`wss://api.deepgram.com/v1/listen?model=nova-3&smart_format=true&punctuate=true`, auth via `['token', apiKey]` subprotocol and `wss:` allowed in `vercel.json`) with Groq Whisper selectable in Settings using separate device-local API keys. Default local mode uses zero-download Device Speech (Kotlin `DeviceSpeechPlugin` wrapping Android `SpeechRecognizer` with `createOnDeviceSpeechRecognizer` on API 33+ when offline recognition is available, plus browser Web `SpeechRecognition`), keeping offline Whisper selectable.
- **Offline Whisper WASM (`src/core/voice/providers/whisper.worker.ts`, `whisperEnv.ts`):** Configured `@huggingface/transformers` (`onnx-community/whisper-base.en`, `dtype: 'q8'`, `device: 'wasm'`) with `numThreads = 1` (no COOP/COEP headers required), `useWasmCache = false` (loads same-origin `/wasm/ort/` assets directly without `blob:` dynamic imports blocked by `script-src` CSP), and explicit `allowLocalModels` / `allowRemoteModels` switching between model download and offline inference (`scripts/copy-ort-wasm.mjs` copies ONNX Runtime WASM into `public/wasm/ort/`).
- **Direct Adaptive Launcher Icon Generation (`scripts/generate-android-assets.mjs`):** Replaced `@capacitor/assets` in Android icon generation with direct `sharp` output from `public/icons/logo.svg` (`432x432` xxxhdpi foreground/background without XML insets, `192x192` legacy mipmaps, `ic_stat_trinqle`, splash screens, and widget PNGs) on every `prebuild` / `build`.
- **WebView audio/photo/video & Camera Screen (`CameraCaptureModal.tsx`):** Implemented WebView-first `MediaRecorder` (`audio/webm;codecs=opus` fallback) and interactive `getUserMedia` camera/video capture (double-tap selfie toggle, photo tap, 30s hold video countdown, `<input type="file" capture="environment">` fallback when `getUserMedia` camera is unavailable). Real-device phone verification checklist items remain in `docs/v2.2-plan.md` to confirm WebView media behavior on physical hardware before tagging `v2.2.0`.
