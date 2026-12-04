package io.github.corbetq.irigolive

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject

class IrigoLiveBoardsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("IrigoLiveBoards")

    AsyncFunction("sync") { payload: String ->
      val context = appContext.reactContext ?: return@AsyncFunction false
      BoardNotifications.sync(context, payload)
      true
    }

    AsyncFunction("hasExactAlarmAccess") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      BoardNotifications.exact(context.getSystemService(AlarmManager::class.java))
    }

    AsyncFunction("openExactAlarmSettings") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return@AsyncFunction false
      val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.fromParts("package", context.packageName, null))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      try {
        context.startActivity(intent)
        true
      } catch (_: android.content.ActivityNotFoundException) {
        false
      }
    }
  }
}

class IrigoBoardAlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    BoardNotifications.refresh(context)
  }
}

private object BoardNotifications {
  private const val CHANNEL = "maine-board"
  private const val TAG = "$CHANNEL/"
  private const val ID = 4079
  private const val MINUTE_ALARM = 4080
  private val accent = Color.rgb(98, 36, 185)

  private data class Refresh(val eventAt: Long, val minuteAt: Long)

  fun exact(alarms: AlarmManager) =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms()

  private fun storage(context: Context) = context.getSharedPreferences(CHANNEL, Context.MODE_PRIVATE)

  @Synchronized
  fun sync(context: Context, payload: String) {
    val plan = JSONArray(payload)
    storage(context).edit().putString("plan", payload).apply()
    display(context, plan)
  }

  @Synchronized
  fun refresh(context: Context) {
    val plan = try { JSONArray(storage(context).getString("plan", "[]")) } catch (_: org.json.JSONException) { JSONArray() }
    display(context, plan)
  }

  private fun objects(array: JSONArray) = (0 until array.length()).mapNotNull { array.optJSONObject(it) }

  private fun display(context: Context, plan: JSONArray) {
    val now = System.currentTimeMillis() / 1000
    val manager = context.getSystemService(NotificationManager::class.java)
    val alarms = context.getSystemService(AlarmManager::class.java)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      manager.createNotificationChannel(NotificationChannel(CHANNEL, "Tableaux Live", NotificationManager.IMPORTANCE_LOW))
    }
    val allowed = manager.areNotificationsEnabled() && (Build.VERSION.SDK_INT < Build.VERSION_CODES.O ||
      manager.getNotificationChannel(CHANNEL)?.importance != NotificationManager.IMPORTANCE_NONE)
    val visible = mutableSetOf<String>()
    var nextAlarm = Long.MAX_VALUE
    var nextMinute = Long.MAX_VALUE
    for (board in objects(plan)) {
      val start = board.getLong("startsAt")
      val end = board.getLong("endsAt")
      if (end <= now) continue
      if (start > now) {
        nextAlarm = minOf(nextAlarm, start)
        continue
      }
      if (!allowed) continue
      val tag = TAG + board.getString("boardId")
      if (!visible.add(tag)) continue
      val refresh = show(context, manager, tag, board, now, end)
      nextAlarm = minOf(nextAlarm, refresh.eventAt)
      nextMinute = minOf(nextMinute, refresh.minuteAt)
    }
    manager.activeNotifications.filter { it.id == ID && it.tag?.startsWith(TAG) == true && it.tag !in visible }
      .forEach { manager.cancel(it.tag, ID) }

    val alarm = pendingAlarm(context, ID)
    if (nextAlarm == Long.MAX_VALUE) {
      alarms.cancel(alarm)
    } else {
      try {
        if (exact(alarms)) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextAlarm * 1000, alarm)
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextAlarm * 1000, alarm)
      } catch (_: SecurityException) {
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextAlarm * 1000, alarm)
      }
    }

    // Text labels can tick without waking the phone. Scheduled board starts
    // and expiry keep their separate wake-up alarm.
    val minuteAlarm = pendingAlarm(context, MINUTE_ALARM)
    if (nextMinute >= nextAlarm) {
      alarms.cancel(minuteAlarm)
    } else {
      try {
        if (exact(alarms)) alarms.setExact(AlarmManager.RTC, nextMinute * 1000, minuteAlarm)
        else alarms.set(AlarmManager.RTC, nextMinute * 1000, minuteAlarm)
      } catch (_: SecurityException) {
        alarms.set(AlarmManager.RTC, nextMinute * 1000, minuteAlarm)
      }
    }
  }

  private fun pendingAlarm(context: Context, request: Int) = PendingIntent.getBroadcast(
    context, request, Intent(context, IrigoBoardAlarmReceiver::class.java),
    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
  )

  private fun minutesUntil(time: Long, now: Long) = (time - now + 59) / 60

  private fun show(context: Context, manager: NotificationManager, tag: String, board: JSONObject, now: Long, end: Long): Refresh {
    val rows = objects(board.getJSONArray("rows"))
    val feedExpires = board.getLong("liveUntil")
    var nextDeparture = Long.MAX_VALUE
    var nextMinute = Long.MAX_VALUE
    var realtime = false
    val compact = mutableListOf<String>()
    val vias = mutableListOf<String>()
    val details = rows.map { row ->
      val departures = objects(row.getJSONArray("departures")).filter { it.getLong("time") > now }.take(3)
      val times = departures.joinToString(" · ") { item ->
        val at = item.getLong("time")
        val minutes = minutesUntil(at, now)
        val live = item.optBoolean("live") && now < feedExpires
        realtime = realtime || live
        nextDeparture = minOf(nextDeparture, at)
        nextMinute = minOf(nextMinute, at - (minutes - 1) * 60)
        val suffix = if (live) " ↻" else if (item.optBoolean("live")) " ≈" else ""
        val via = item.optString("via")
        "$minutes min$suffix" + if (via.isNotEmpty()) " via $via" else ""
      }
      val fallback = if (row.optBoolean("covered")) "Aucun départ prévu" else "Horaires indisponibles"
      val first = departures.firstOrNull()
      val upcoming = first?.getLong("time")?.let { "${minutesUntil(it, now)} min" }
      val line = row.getString("line")
      compact.add("$line · ${upcoming ?: fallback}")
      val via = first?.optString("via").orEmpty()
      if (via.isNotEmpty()) vias.add("$line via $via")
      "${row.getString("line")} · ${row.getString("stop")} → ${row.getString("direction")}${'\n'}${times.ifEmpty { fallback }}"
    }
    var nextChange = minOf(end, nextDeparture)
    if (realtime) nextChange = minOf(nextChange, feedExpires)

    val url = Uri.parse("maineenroute://live-boards")
    val intent = Intent(Intent.ACTION_VIEW, url).setPackage(context.packageName)
    val open = PendingIntent.getActivity(context, ID, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    val shortLines = rows.joinToString("/") { it.getString("line") }
    val summary = details.joinToString("\n")
    val builder = NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(R.drawable.ic_maine_journey)
      .setColor(accent)
      .setContentTitle(board.getString("title"))
      .setContentText(compact.joinToString("   |   "))
      .setContentIntent(open)
      .setCategory(NotificationCompat.CATEGORY_STATUS)
      .setOnlyAlertOnce(true)
      .setOngoing(true)
      .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
      .setTimeoutAfter((end - now) * 1000)
    if (vias.isNotEmpty()) builder.setSubText(vias.joinToString(" · "))
    if (nextDeparture != Long.MAX_VALUE && nextDeparture < end) {
      builder.setWhen(nextDeparture * 1000).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true)
    } else builder.setShowWhen(false)
    if (Build.VERSION.SDK_INT >= 36) {
      val start = board.getLong("startsAt")
      val style = NotificationCompat.ProgressStyle()
        .setProgressSegments(listOf(NotificationCompat.ProgressStyle.Segment(100).setColor(accent)))
        .setProgress(((now - start) * 100 / (end - start)).toInt().coerceIn(0, 100))
      builder.setStyle(style).setRequestPromotedOngoing(true).setShortCriticalText(shortLines.take(7))
    } else builder.setStyle(NotificationCompat.BigTextStyle().bigText(summary))
    manager.notify(tag, ID, builder.build())
    return Refresh(nextChange, nextMinute)
  }
}
