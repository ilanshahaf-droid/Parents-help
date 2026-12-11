package com.ilan.parentshelp

import android.app.NotificationManager
import android.content.ContentUris
import android.content.Context
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Environment
import android.os.StatFs
import android.provider.MediaStore
import android.provider.Settings
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

const val GUIDES_URL = "https://ilanshahaf-droid.github.io/Parents-help/"

/** Everything Ilan sets once, on the parent's phone. */
class Prefs(ctx: Context) {
    private val p = ctx.getSharedPreferences("settings", Context.MODE_PRIVATE)
    private fun s(k: String, d: String = "") = p.getString(k, d) ?: d
    private fun put(k: String, v: String) = p.edit().putString(k, v.trim()).apply()

    var parentName: String get() = s("parentName"); set(v) = put("parentName", v)
    var female: Boolean get() = p.getBoolean("female", false); set(v) = p.edit().putBoolean("female", v).apply()
    var helperName: String get() = s("helperName", "אילן"); set(v) = put("helperName", v)
    var helperPhone: String get() = s("helperPhone"); set(v) = put("helperPhone", v)
    var topic: String get() = s("topic"); set(v) = put("topic", v)
    var remoteId: String get() = s("remoteId"); set(v) = put("remoteId", v)
    var guidesUrl: String get() = s("guidesUrl", GUIDES_URL); set(v) = put("guidesUrl", v)

    val configured get() = parentName.isNotBlank() && topic.isNotBlank()

    companion object {
        fun newTopic(): String {
            val chars = "abcdefghijkmnpqrstuvwxyz23456789"
            return "ilan-help-" + (1..12).map { chars.random() }.joinToString("")
        }
    }
}

/** A short status report of the phone, so Ilan sees common problems at a glance. */
object Diag {
    fun report(ctx: Context): String {
        val lines = mutableListOf<String>()
        try {
            val bm = ctx.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
            val pct = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
            lines += "🔋 סוללה: $pct%" + if (bm.isCharging) " (בטעינה)" else ""
        } catch (_: Throwable) {}
        try {
            val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val caps = cm.getNetworkCapabilities(cm.activeNetwork)
            val net = when {
                caps == null -> "אין חיבור"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "Wi-Fi"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "נתונים סלולריים"
                else -> "אחר"
            }
            lines += "📶 רשת: $net"
        } catch (_: Throwable) {}
        try {
            if (Settings.Global.getInt(ctx.contentResolver, Settings.Global.AIRPLANE_MODE_ON, 0) == 1)
                lines += "✈️ מצב טיסה פעיל!"
        } catch (_: Throwable) {}
        try {
            val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            val ring = am.getStreamVolume(AudioManager.STREAM_RING) * 100 / am.getStreamMaxVolume(AudioManager.STREAM_RING).coerceAtLeast(1)
            val media = am.getStreamVolume(AudioManager.STREAM_MUSIC) * 100 / am.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
            val mode = when (am.ringerMode) {
                AudioManager.RINGER_MODE_SILENT -> "שקט"
                AudioManager.RINGER_MODE_VIBRATE -> "רטט"
                else -> "צלצול"
            }
            lines += "🔔 מצב: $mode · צלצול $ring% · מדיה $media%"
        } catch (_: Throwable) {}
        try {
            val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (nm.currentInterruptionFilter > NotificationManager.INTERRUPTION_FILTER_ALL)
                lines += "🌙 'נא לא להפריע' פעיל"
        } catch (_: Throwable) {}
        try {
            val st = StatFs(Environment.getDataDirectory().path)
            val free = st.availableBytes / 1_000_000_000.0
            val total = st.totalBytes / 1_000_000_000.0
            lines += "💾 אחסון פנוי: %.1f מתוך %.0f GB".format(free, total) + if (free < 3) " ⚠️" else ""
        } catch (_: Throwable) {}
        lines += "📱 ${Build.MANUFACTURER} ${Build.MODEL} · Android ${Build.VERSION.RELEASE}"
        lines += "🕒 " + SimpleDateFormat("HH:mm dd/MM", Locale.getDefault()).format(Date())
        return lines.joinToString("\n")
    }
}

/** The newest screenshot from the last 30 minutes, if the app may read photos. */
object Shots {
    fun latest(ctx: Context): Uri? = try {
        val col = MediaStore.Images.Media.EXTERNAL_CONTENT_URI
        val since = System.currentTimeMillis() / 1000 - 30 * 60
        ctx.contentResolver.query(
            col, arrayOf(MediaStore.Images.Media._ID),
            "${MediaStore.Images.Media.RELATIVE_PATH} LIKE ? AND ${MediaStore.Images.Media.DATE_ADDED} > ?",
            arrayOf("%Screenshots%", since.toString()),
            "${MediaStore.Images.Media.DATE_ADDED} DESC"
        )?.use { c -> if (c.moveToFirst()) ContentUris.withAppendedId(col, c.getLong(0)) else null }
    } catch (_: Throwable) { null }
}

/** Sends notifications to Ilan's ntfy app (https://ntfy.sh). */
object Ntfy {
    private const val SERVER = "https://ntfy.sh/"

    private fun url(topic: String, params: Map<String, String>) = SERVER + topic + "?" +
        params.filterValues { it.isNotBlank() }.entries.joinToString("&") {
            it.key + "=" + URLEncoder.encode(it.value, "UTF-8")
        }

    /** Text message. Throws on failure. */
    fun text(topic: String, title: String, message: String, priority: Int = 4, tags: String = "") {
        send(url(topic, mapOf("title" to title, "priority" to "$priority", "tags" to tags)),
            "POST", message.toByteArray(), "text/plain; charset=utf-8")
    }

    /** File attachment (screenshot / voice message). Throws on failure. */
    fun file(topic: String, title: String, message: String, filename: String, bytes: ByteArray, mime: String) {
        send(url(topic, mapOf("title" to title, "message" to message, "filename" to filename, "priority" to "4")),
            "PUT", bytes, mime)
    }

    private fun send(u: String, method: String, body: ByteArray, mime: String) {
        val c = URL(u).openConnection() as HttpURLConnection
        try {
            c.requestMethod = method
            c.connectTimeout = 15000
            c.readTimeout = 60000
            c.doOutput = true
            c.setRequestProperty("Content-Type", mime)
            c.setFixedLengthStreamingMode(body.size)
            c.outputStream.use { it.write(body) }
            val code = c.responseCode
            if (code !in 200..299) throw RuntimeException("ntfy $code")
        } finally { c.disconnect() }
    }
}
