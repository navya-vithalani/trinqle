package com.sqeptix.trinqle.speech

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.core.content.ContextCompat
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.util.Locale

@CapacitorPlugin(
    name = "DeviceSpeech",
    permissions = [
        Permission(
            strings = [Manifest.permission.RECORD_AUDIO],
            alias = "microphone"
        )
    ]
)
class DeviceSpeechPlugin : Plugin() {

    private var recognizer: SpeechRecognizer? = null
    private var activeCall: PluginCall? = null

    @PluginMethod
    fun isAvailable(call: PluginCall) {
        val ctx = context
        val networkOrSystem = SpeechRecognizer.isRecognitionAvailable(ctx)
        val onDevice = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            SpeechRecognizer.isOnDeviceRecognitionAvailable(ctx)
        } else {
            false
        }
        val ret = JSObject()
        ret.put("available", networkOrSystem || onDevice)
        ret.put("onDevice", onDevice)
        call.resolve(ret)
    }

    @PluginMethod
    fun startListening(call: PluginCall) {
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissionForAlias("microphone", call, "microphonePermCallback")
            return
        }
        launchRecognizer(call)
    }

    @PermissionCallback
    private fun microphonePermCallback(call: PluginCall) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            launchRecognizer(call)
        } else {
            call.reject("Microphone permission is needed for device speech dictation.", "permission_denied")
        }
    }

    private fun launchRecognizer(call: PluginCall) {
        val preferOffline = call.getBoolean("preferOffline", true) == true
        val language = call.getString("language") ?: Locale.getDefault().toLanguageTag()

        bridge.executeOnMainThread {
            try {
                val previous = activeCall
                if (previous != null) {
                    activeCall = null
                    previous.reject("Replaced by a newer speech request.", "cancelled")
                }
                cleanupRecognizer()

                val rec: SpeechRecognizer = if (
                    preferOffline &&
                    Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                    SpeechRecognizer.isOnDeviceRecognitionAvailable(context)
                ) {
                    SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
                } else {
                    SpeechRecognizer.createSpeechRecognizer(context)
                }

                activeCall = call
                recognizer = rec

                rec.setRecognitionListener(object : RecognitionListener {
                    override fun onReadyForSpeech(params: Bundle?) {
                        val evt = JSObject()
                        evt.put("status", "ready")
                        notifyListeners("deviceSpeechState", evt)
                    }

                    override fun onBeginningOfSpeech() {}
                    override fun onRmsChanged(rmsdB: Float) {}
                    override fun onBufferReceived(buffer: ByteArray?) {}
                    override fun onEndOfSpeech() {}

                    override fun onPartialResults(partialResults: Bundle?) {
                        val partial = partialResults
                            ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            ?.firstOrNull()
                            .orEmpty()
                        if (partial.isNotEmpty()) {
                            val evt = JSObject()
                            evt.put("text", partial)
                            notifyListeners("deviceSpeechPartial", evt)
                        }
                    }

                    override fun onResults(results: Bundle?) {
                        val text = results
                            ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            ?.firstOrNull()
                            ?.trim()
                            .orEmpty()
                        val pending = activeCall
                        activeCall = null
                        cleanupRecognizer()
                        val ret = JSObject()
                        ret.put("text", text)
                        pending?.resolve(ret)
                    }

                    override fun onError(error: Int) {
                        val pending = activeCall
                        activeCall = null
                        cleanupRecognizer()
                        if (pending == null) return

                        if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                            val ret = JSObject()
                            ret.put("text", "")
                            pending.resolve(ret)
                            return
                        }

                        val (code, msg) = when (error) {
                            SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ->
                                "permission_denied" to "Microphone permission was denied for device speech."
                            SpeechRecognizer.ERROR_AUDIO ->
                                "permission_denied" to "Microphone audio input was busy or unavailable."
                            SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT, SpeechRecognizer.ERROR_SERVER ->
                                "network" to "Device speech needs an offline language pack or brief network connection."
                            SpeechRecognizer.ERROR_RECOGNIZER_BUSY ->
                                "busy" to "Speech recognizer is currently busy. Please try again."
                            SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED, SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE ->
                                "language_unavailable" to "System offline speech language pack is not installed yet."
                            else -> "unknown" to "Device speech could not process that recording (code $error)."
                        }
                        pending.reject(msg, code)
                    }

                    override fun onEvent(eventType: Int, params: Bundle?) {}
                })

                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, preferOffline)
                    putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                }

                rec.startListening(intent)
            } catch (e: Exception) {
                activeCall = null
                cleanupRecognizer()
                call.reject(e.message ?: "Unable to start device speech recognizer.", "unknown")
            }
        }
    }

    @PluginMethod
    fun stopListening(call: PluginCall) {
        bridge.executeOnMainThread {
            try {
                recognizer?.stopListening()
                call.resolve()
            } catch (e: Exception) {
                call.reject(e.message ?: "Failed stopping device speech.", "unknown")
            }
        }
    }

    @PluginMethod
    fun cancelListening(call: PluginCall) {
        bridge.executeOnMainThread {
            val pending = activeCall
            activeCall = null
            try {
                recognizer?.cancel()
            } catch (_: Exception) {
            }
            cleanupRecognizer()
            pending?.reject("Cancelled.", "cancelled")
            call.resolve()
        }
    }

    override fun handleOnDestroy() {
        cleanupRecognizer()
        super.handleOnDestroy()
    }

    private fun cleanupRecognizer() {
        try {
            recognizer?.destroy()
        } catch (_: Exception) {
        }
        recognizer = null
    }
}
