package com.sqeptix.trinqle.widget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.os.Build
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "WidgetBridge")
class WidgetBridgePlugin : Plugin() {

    @PluginMethod
    fun updateWidget(call: PluginCall) {
        val characterId = call.getString("characterId") ?: "white-cat"
        val userName = call.getString("userName") ?: ""
        val enabled = call.getBoolean("enabled") ?: true
        val colours = call.getObject("themeColours") ?: JSObject()

        val prefs = context.getSharedPreferences(
            TrinqleWidgetProvider.PREFS_NAME,
            Context.MODE_PRIVATE
        )
        prefs.edit().apply {
            putString(TrinqleWidgetProvider.KEY_CHARACTER_ID, characterId)
            putString(TrinqleWidgetProvider.KEY_USER_NAME, userName)
            putBoolean(TrinqleWidgetProvider.KEY_WIDGET_ENABLED, enabled)
            putString(
                TrinqleWidgetProvider.KEY_SURFACE_COLOR,
                colours.getString("surface") ?: "#FFF7FA"
            )
            putString(
                TrinqleWidgetProvider.KEY_INK_COLOR,
                colours.getString("ink") ?: "#3A2731"
            )
            putString(
                TrinqleWidgetProvider.KEY_ACCENT_COLOR,
                colours.getString("accent") ?: "#E0678F"
            )
            putString(
                TrinqleWidgetProvider.KEY_ON_ACCENT_COLOR,
                colours.getString("onAccent") ?: "#FFFFFF"
            )
            putString(
                TrinqleWidgetProvider.KEY_LINE_COLOR,
                colours.getString("line") ?: "#F0D5E0"
            )
            putBoolean(TrinqleWidgetProvider.KEY_HAS_SYNCED, true)
            apply()
        }

        TrinqleWidgetProvider.updateAllWidgets(context)

        val result = JSObject()
        result.put("updated", true)
        call.resolve(result)
    }

    @PluginMethod
    fun requestPinWidget(call: PluginCall) {
        val result = JSObject()
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            result.put("supported", false)
            result.put("requested", false)
            call.resolve(result)
            return
        }

        val manager = AppWidgetManager.getInstance(context)
        val supported = manager?.isRequestPinAppWidgetSupported == true
        result.put("supported", supported)
        if (!supported) {
            result.put("requested", false)
            call.resolve(result)
            return
        }

        val provider = ComponentName(context, TrinqleWidgetProvider::class.java)
        val requested = manager.requestPinAppWidget(provider, null, null)
        result.put("requested", requested)
        call.resolve(result)
    }
}
