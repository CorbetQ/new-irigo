package io.github.corbetq.irigolive

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject

class IrigoLiveModule : Module() {
  private val channel = "maine-journey"
  private val notificationId = 4078

  override fun definition() = ModuleDefinition {
    Name("IrigoLive")

    AsyncFunction("update") { raw: String, start: Boolean ->
      val context = appContext.reactContext ?: return@AsyncFunction false
      val manager = context.getSystemService(NotificationManager::class.java)
      if (!manager.areNotificationsEnabled()) return@AsyncFunction false
      if (!start && manager.activeNotifications.none { it.tag == channel && it.id == notificationId }) return@AsyncFunction false
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        manager.createNotificationChannel(NotificationChannel(channel, "Suivi d’itinéraire", NotificationManager.IMPORTANCE_LOW))
        if (manager.getNotificationChannel(channel)?.importance == NotificationManager.IMPORTANCE_NONE) return@AsyncFunction false
      }

      val payload = JSONObject(raw)
      val target = payload.getString("target")
      val detail = payload.getString("detail")
      val heading = payload.getString("heading")
      val line = payload.optString("line")
      val timestamp = payload.optLong("countdownAt") * 1000L
      val now = System.currentTimeMillis()
      val url = Uri.parse("maineenroute://suivi")
      val intent = Intent(Intent.ACTION_VIEW, url).setPackage(context.packageName)
      val open = PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
      val progress = payload.getInt("progress").coerceIn(0, 100)
      val builder = NotificationCompat.Builder(context, channel)
      builder.setSmallIcon(R.drawable.ic_maine_journey)
        .setContentTitle("$heading · $target")
        .setContentText(detail)
        .setContentIntent(open)
        .setCategory(NotificationCompat.CATEGORY_NAVIGATION)
        .setOnlyAlertOnce(true)
        .setOngoing(true)
        .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
        .setColor(Color.rgb(98, 36, 185))
        .setTimeoutAfter((payload.getLong("expiresAt") * 1000L - now).coerceAtLeast(60_000L))
      if (timestamp > now) {
        builder.setWhen(timestamp).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true)
      } else {
        builder.setShowWhen(false)
      }
      if (Build.VERSION.SDK_INT >= 36) {
        val style = NotificationCompat.ProgressStyle()
          .setProgressSegments(listOf(NotificationCompat.ProgressStyle.Segment(100).setColor(Color.rgb(98, 36, 185))))
          .setProgress(progress)
        builder.setStyle(style).setRequestPromotedOngoing(true)
        if (line.isNotEmpty()) builder.setShortCriticalText(line.take(7))
      } else {
        builder.setStyle(NotificationCompat.BigTextStyle().bigText(detail))
      }
      manager.notify(channel, notificationId, builder.build())
      true
    }

    AsyncFunction("end") {
      val context: Context? = appContext.reactContext
      context?.getSystemService(NotificationManager::class.java)?.cancel(channel, notificationId)
    }
  }
}
