package com.sqeptix.trinqle;

import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.sqeptix.trinqle.speech.DeviceSpeechPlugin;
import com.sqeptix.trinqle.widget.WidgetBridgePlugin;
import java.lang.ref.WeakReference;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(WidgetBridgePlugin.class);
        registerPlugin(DeviceSpeechPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().addJavascriptInterface(new TrinqlePrintBridge(this), "TrinqleAndroidPrint");
            getBridge().getWebView().addJavascriptInterface(new TrinqleSecurityBridge(this), "TrinqleAndroidSecurity");
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
    }

    private static class TrinqlePrintBridge {
        private final WeakReference<MainActivity> activityRef;

        TrinqlePrintBridge(MainActivity activity) {
            this.activityRef = new WeakReference<>(activity);
        }

        @JavascriptInterface
        public void printPage(final String jobName) {
            final MainActivity activity = activityRef.get();
            if (activity == null || activity.isFinishing() || activity.isDestroyed()) return;
            final String resolvedJobName = (jobName != null && !jobName.trim().isEmpty())
                ? jobName.trim()
                : "Trinqle Storybook";
            activity.runOnUiThread(() -> {
                if (activity.isFinishing() || activity.isDestroyed()) return;
                WebView webView = activity.getBridge() != null ? activity.getBridge().getWebView() : null;
                if (webView == null) return;
                PrintManager printManager = (PrintManager) activity.getSystemService(Context.PRINT_SERVICE);
                if (printManager == null) return;
                PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(resolvedJobName);
                printManager.print(resolvedJobName, adapter, new PrintAttributes.Builder().build());
            });
        }
    }

    private static class TrinqleSecurityBridge {
        private final WeakReference<MainActivity> activityRef;

        TrinqleSecurityBridge(MainActivity activity) {
            this.activityRef = new WeakReference<>(activity);
        }

        @JavascriptInterface
        public void setSecureScreen(final boolean enabled) {
            final MainActivity activity = activityRef.get();
            if (activity == null || activity.isFinishing() || activity.isDestroyed()) return;
            activity.runOnUiThread(() -> {
                if (activity.isFinishing() || activity.isDestroyed() || activity.getWindow() == null) return;
                if (enabled) {
                    activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
                } else {
                    activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
                }
            });
        }

        @JavascriptInterface
        public void clearLaunchIntent() {
            final MainActivity activity = activityRef.get();
            if (activity == null || activity.isFinishing() || activity.isDestroyed()) return;
            activity.runOnUiThread(() -> {
                if (activity.isFinishing() || activity.isDestroyed()) return;
                Intent current = activity.getIntent();
                if (current != null && current.getDataString() != null && current.getDataString().startsWith("trinqle://")) {
                    Intent clean = new Intent(Intent.ACTION_MAIN);
                    clean.addCategory(Intent.CATEGORY_LAUNCHER);
                    activity.setIntent(clean);
                }
            });
        }
    }
}
