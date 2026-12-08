package com.sqeptix.trinqle;

import android.content.Context;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.sqeptix.trinqle.speech.DeviceSpeechPlugin;
import com.sqeptix.trinqle.widget.WidgetBridgePlugin;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(WidgetBridgePlugin.class);
        registerPlugin(DeviceSpeechPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().addJavascriptInterface(new TrinqlePrintBridge(), "TrinqleAndroidPrint");
        }
    }

    private class TrinqlePrintBridge {
        @JavascriptInterface
        public void printPage(final String jobName) {
            final String resolvedJobName = (jobName != null && !jobName.trim().isEmpty())
                ? jobName.trim()
                : "Trinqle Storybook";
            runOnUiThread(() -> {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView == null) return;
                PrintManager printManager = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                if (printManager == null) return;
                PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(resolvedJobName);
                printManager.print(resolvedJobName, adapter, new PrintAttributes.Builder().build());
            });
        }
    }
}
