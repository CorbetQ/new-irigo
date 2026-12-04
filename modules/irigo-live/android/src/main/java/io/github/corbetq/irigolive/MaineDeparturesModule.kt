package io.github.corbetq.irigolive

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject

class MaineDeparturesModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MaineDepartures")
    AsyncFunction("sync") { payload: String ->
      val context = appContext.reactContext ?: return@AsyncFunction
      context.getSharedPreferences(MaineDeparturesWidget.CACHE, Context.MODE_PRIVATE)
        .edit().putString("widget", payload).apply()
      MaineDeparturesWidget.update(context)
    }
  }
}

class MaineDeparturesWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    update(context)
  }

  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    if (intent.action == TICK || intent.action == Intent.ACTION_MY_PACKAGE_REPLACED ||
      intent.action == Intent.ACTION_BOOT_COMPLETED) update(context)
  }

  override fun onDisabled(context: Context) {
    context.getSystemService(AlarmManager::class.java).cancel(tick(context))
  }

  companion object {
    const val CACHE = "maine_departures_widget"
    private const val TICK = "io.github.corbetq.newirigo.DEPARTURE_WIDGET_TICK"
    private const val IMMUTABLE = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT

    private fun tick(context: Context) = PendingIntent.getBroadcast(context, 4079,
      Intent(context, MaineDeparturesWidget::class.java).setAction(TICK), IMMUTABLE)

    fun update(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, MaineDeparturesWidget::class.java))
      if (ids.isEmpty()) return
      val snapshot = context.getSharedPreferences(CACHE, Context.MODE_PRIVATE).getString("widget", null)
        ?.let { runCatching { JSONObject(it) }.getOrNull() }
      val now = System.currentTimeMillis() / 1000
      val available = snapshot?.optJSONArray("rows")
      val upcoming = (0 until (available?.length() ?: 0)).mapNotNull { available?.optJSONObject(it) }
        .filter { it.optLong("at") >= now }.take(3)
      val liveUntil = snapshot?.optLong("liveUntil") ?: 0L
      val lines = upcoming.joinToString("\n") { row ->
        val live = if (row.optBoolean("live") && now < liveUntil) "● " else ""
        "${live}${row.optString("time")} · ${row.optString("line")} ${row.optString("destination")}"
      }
      val stop = snapshot?.optString("stop").orEmpty()
      val title = snapshot?.optString("name").orEmpty().ifEmpty { context.getString(R.string.maine_departures_widget) }
      val detail = lines.ifEmpty { if (stop.isEmpty()) "Choisis un arrêt dans l’app."
        else "Aucun départ en cache. Ouvre l’app pour actualiser." }
      val link = if (stop.isEmpty()) Uri.parse("maineenroute://widget-settings")
        else Uri.parse("maineenroute://stop").buildUpon().appendPath(stop).build()
      val open = PendingIntent.getActivity(context, 4080,
        Intent(Intent.ACTION_VIEW, link).setPackage(context.packageName), IMMUTABLE)
      val view = RemoteViews(context.packageName, R.layout.maine_departures).apply {
        setTextViewText(R.id.maine_departures_title, title)
        setTextViewText(R.id.maine_departures_list, detail)
        setOnClickPendingIntent(R.id.maine_departures_root, open)
      }
      manager.updateAppWidget(ids, view)
      val alarm = context.getSystemService(AlarmManager::class.java)
      val transition = listOfNotNull(upcoming.firstOrNull()?.optLong("at")?.plus(1), liveUntil.takeIf { it > now }).minOrNull()
      if (transition == null) alarm.cancel(tick(context))
      else alarm.set(AlarmManager.RTC, transition * 1000, tick(context))
    }
  }
}
