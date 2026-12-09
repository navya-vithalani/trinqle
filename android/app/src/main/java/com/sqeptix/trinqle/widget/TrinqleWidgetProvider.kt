package com.sqeptix.trinqle.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.widget.RemoteViews
import com.sqeptix.trinqle.MainActivity
import com.sqeptix.trinqle.R
import java.util.Calendar
import kotlin.math.roundToInt

class TrinqleWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (appWidgetId in appWidgetIds) {
            updateSingleWidget(context, appWidgetManager, appWidgetId)
        }
    }

    companion object {
        const val PREFS_NAME = "trinqle_widget_prefs"
        const val KEY_CHARACTER_ID = "character_id"
        const val KEY_USER_NAME = "user_name"
        const val KEY_SURFACE_COLOR = "surface_color"
        const val KEY_INK_COLOR = "ink_color"
        const val KEY_ACCENT_COLOR = "accent_color"
        const val KEY_ON_ACCENT_COLOR = "on_accent_color"
        const val KEY_LINE_COLOR = "line_color"
        const val KEY_HAS_SYNCED = "has_synced"
        const val KEY_WIDGET_ENABLED = "widget_enabled"

        private val MORNING_GREETINGS = listOf("Good morning", "Morning", "Fresh start")
        private val AFTERNOON_GREETINGS = listOf("Good afternoon", "Hey there", "Midday check-in")
        private val EVENING_GREETINGS = listOf("Good evening", "Evening", "Unwind time")

        private data class StagePalette(
            val bgTint: Int,
            val borderTint: Int,
            val patternDrawable: Int
        )

        fun updateAllWidgets(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val component = ComponentName(context, TrinqleWidgetProvider::class.java)
            val ids = manager.getAppWidgetIds(component)
            if (ids.isEmpty()) return
            for (id in ids) {
                updateSingleWidget(context, manager, id)
            }
        }

        private fun updateSingleWidget(
            context: Context,
            appWidgetManager: AppWidgetManager,
            appWidgetId: Int
        ) {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val isSystemDark =
                (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
                    Configuration.UI_MODE_NIGHT_YES

            val hasSynced = prefs.getBoolean(KEY_HAS_SYNCED, false)
            val widgetEnabled = prefs.getBoolean(KEY_WIDGET_ENABLED, true)
            val characterId = prefs.getString(KEY_CHARACTER_ID, "white-cat") ?: "white-cat"
            val userName = (prefs.getString(KEY_USER_NAME, "") ?: "").trim()

            val defaultSurface = if (isSystemDark) "#261B21" else "#FFF7FA"
            val defaultInk = if (isSystemDark) "#F9EDF2" else "#3A2731"
            val defaultAccent = "#E0678F"
            val defaultLine = if (isSystemDark) "#46343E" else "#F0D5E0"

            val surfaceHex =
                if (hasSynced) prefs.getString(KEY_SURFACE_COLOR, defaultSurface) else defaultSurface
            val inkHex =
                if (hasSynced) prefs.getString(KEY_INK_COLOR, defaultInk) else defaultInk
            val accentHex =
                if (hasSynced) prefs.getString(KEY_ACCENT_COLOR, defaultAccent) else defaultAccent
            val lineHex =
                if (hasSynced) prefs.getString(KEY_LINE_COLOR, defaultLine) else defaultLine

            val surfaceColor = parseColorSafe(surfaceHex, defaultSurface)
            val inkColor = parseColorSafe(inkHex, defaultInk)
            val accentColor = parseColorSafe(accentHex, defaultAccent)
            val lineColor = parseColorSafe(lineHex, defaultLine)

            val stage = resolveStagePalette(characterId)
            val stageSurfaceColor = blendOpaque(surfaceColor, stage.bgTint, 0.14f)
            val stageBorderColor = blendOpaque(lineColor, stage.borderTint, 0.45f)
            val stagePatternColor = withAlpha(stage.borderTint, 52)

            val views = RemoteViews(context.packageName, R.layout.trinqle_widget_2x2)

            views.setImageViewResource(R.id.widget_character, resolveCharacterDrawable(characterId))
            views.setImageViewResource(R.id.widget_pattern_image, stage.patternDrawable)
            views.setTextViewText(
                R.id.widget_greeting,
                if (widgetEnabled) buildGreeting(userName) else "Widget paused"
            )

            views.setInt(R.id.widget_bg_image, "setColorFilter", stageSurfaceColor)
            views.setInt(R.id.widget_pattern_image, "setColorFilter", stagePatternColor)
            views.setInt(R.id.widget_border_image, "setColorFilter", stageBorderColor)
            views.setTextColor(R.id.widget_brand, accentColor)
            views.setTextColor(R.id.widget_greeting, inkColor)

            val captureIntent = Intent(context, MainActivity::class.java).apply {
                action = Intent.ACTION_VIEW
                data = Uri.parse("trinqle://capture")
                flags =
                    Intent.FLAG_ACTIVITY_SINGLE_TOP or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    Intent.FLAG_ACTIVITY_NEW_TASK
            }
            val pendingIntent = PendingIntent.getActivity(
                context,
                appWidgetId,
                captureIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            views.setOnClickPendingIntent(R.id.widget_root, pendingIntent)
            views.setOnClickPendingIntent(R.id.widget_bg_image, pendingIntent)
            views.setOnClickPendingIntent(R.id.widget_pattern_image, pendingIntent)
            views.setOnClickPendingIntent(R.id.widget_border_image, pendingIntent)
            views.setOnClickPendingIntent(R.id.widget_brand, pendingIntent)
            views.setOnClickPendingIntent(R.id.widget_content, pendingIntent)
            views.setOnClickPendingIntent(R.id.widget_character, pendingIntent)
            views.setOnClickPendingIntent(R.id.widget_greeting, pendingIntent)

            appWidgetManager.updateAppWidget(appWidgetId, views)
        }

        private fun resolveStagePalette(characterId: String): StagePalette {
            return when (characterId) {
                "cookie-man" -> StagePalette(
                    Color.rgb(245, 158, 11),
                    Color.rgb(217, 119, 6),
                    R.drawable.trinqle_widget_pattern_sprinkles
                )
                "spider" -> StagePalette(
                    Color.rgb(139, 92, 246),
                    Color.rgb(124, 58, 237),
                    R.drawable.trinqle_widget_pattern_webs
                )
                "doll" -> StagePalette(
                    Color.rgb(251, 113, 133),
                    Color.rgb(225, 29, 72),
                    R.drawable.trinqle_widget_pattern_lace
                )
                "mouse" -> StagePalette(
                    Color.rgb(234, 179, 8),
                    Color.rgb(202, 138, 4),
                    R.drawable.trinqle_widget_pattern_dots
                )
                "unicorn" -> StagePalette(
                    Color.rgb(56, 189, 248),
                    Color.rgb(14, 165, 233),
                    R.drawable.trinqle_widget_pattern_stars
                )
                "rabbit" -> StagePalette(
                    Color.rgb(16, 185, 129),
                    Color.rgb(5, 150, 105),
                    R.drawable.trinqle_widget_pattern_clouds
                )
                else -> StagePalette(
                    Color.rgb(244, 114, 182),
                    Color.rgb(236, 72, 153),
                    R.drawable.trinqle_widget_pattern_paws
                )
            }
        }

        private fun blendOpaque(baseColor: Int, overlayColor: Int, ratio: Float): Int {
            val inv = 1f - ratio
            val r = (Color.red(baseColor) * inv + Color.red(overlayColor) * ratio).roundToInt().coerceIn(0, 255)
            val g = (Color.green(baseColor) * inv + Color.green(overlayColor) * ratio).roundToInt().coerceIn(0, 255)
            val b = (Color.blue(baseColor) * inv + Color.blue(overlayColor) * ratio).roundToInt().coerceIn(0, 255)
            return Color.rgb(r, g, b)
        }

        private fun withAlpha(color: Int, alpha: Int): Int {
            return Color.argb(alpha.coerceIn(0, 255), Color.red(color), Color.green(color), Color.blue(color))
        }

        private fun resolveCharacterDrawable(characterId: String): Int {
            return when (characterId) {
                "cookie-man" -> R.drawable.trinqle_char_cookie_man
                "spider" -> R.drawable.trinqle_char_spider
                "doll" -> R.drawable.trinqle_char_doll
                "mouse" -> R.drawable.trinqle_char_mouse
                "unicorn" -> R.drawable.trinqle_char_unicorn
                "rabbit" -> R.drawable.trinqle_char_rabbit
                else -> R.drawable.trinqle_char_white_cat
            }
        }

        private fun buildGreeting(userName: String): String {
            val cal = Calendar.getInstance()
            val hour = cal.get(Calendar.HOUR_OF_DAY)
            val slotSeed = cal.get(Calendar.DAY_OF_YEAR) + (cal.get(Calendar.MINUTE) / 30)

            val base = when {
                hour < 12 -> MORNING_GREETINGS[slotSeed % MORNING_GREETINGS.size]
                hour < 17 -> AFTERNOON_GREETINGS[slotSeed % AFTERNOON_GREETINGS.size]
                else -> EVENING_GREETINGS[slotSeed % EVENING_GREETINGS.size]
            }
            return if (userName.isNotEmpty()) "$base, $userName" else base
        }

        private fun parseColorSafe(rawHex: String?, fallbackHex: String): Int {
            val candidate = rawHex?.trim()
            if (!candidate.isNullOrEmpty()) {
                try {
                    return Color.parseColor(candidate)
                } catch (_: IllegalArgumentException) {
                    // Fall back below
                }
            }
            return Color.parseColor(fallbackHex)
        }
    }
}
