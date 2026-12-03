package io.github.corbetq.irigolive

import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.content.pm.Signature
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.security.MessageDigest

class IrigoUpdatesProvider : FileProvider()

class IrigoUpdatesModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("IrigoUpdates")

    AsyncFunction("install") { version: String, checksum: String, size: Double ->
      val context = appContext.reactContext ?: return@AsyncFunction "unavailable"
      if (!version.matches(Regex("\\d{1,6}\\.\\d{1,6}\\.\\d{1,6}")) || !checksum.matches(Regex("[0-9a-f]{64}"))) {
        return@AsyncFunction "invalid"
      }
      val apk = File(context.cacheDir, "updates/Maine-en-route-v$version-android.apk")
      if (!apk.isFile || size <= 0 || size > 1_000_000_000 || apk.length().toDouble() != size) return@AsyncFunction "invalid"
      if (digest(apk) != checksum || !isUpgrade(context, apk, version)) return@AsyncFunction "invalid"
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !context.packageManager.canRequestPackageInstalls()) {
        return@AsyncFunction "permission"
      }

      val uri = FileProvider.getUriForFile(context, "${context.packageName}.updates", apk)
      val request = Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
      try {
        context.startActivity(request)
        "opened"
      } catch (_: android.content.ActivityNotFoundException) {
        "unavailable"
      }
    }

    AsyncFunction("settings") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return@AsyncFunction false
      try {
        context.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.fromParts("package", context.packageName, null))
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
      } catch (_: android.content.ActivityNotFoundException) {
        false
      }
    }
  }

  private fun digest(file: File): String {
    val algorithm = MessageDigest.getInstance("SHA-256")
    file.inputStream().use { input ->
      val buffer = ByteArray(128 * 1024)
      var count = input.read(buffer)
      while (count != -1) {
        algorithm.update(buffer, 0, count)
        count = input.read(buffer)
      }
    }
    return algorithm.digest().joinToString("") { byte -> ((byte.toInt() and 0xff) + 256).toString(16).substring(1) }
  }

  @Suppress("DEPRECATION")
  private fun isUpgrade(context: Context, apk: File, version: String): Boolean {
    val packageManager = context.packageManager
    val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
    val original = packageManager.getPackageInfo(context.packageName, flags)
    val incoming = packageManager.getPackageArchiveInfo(apk.absolutePath, flags) ?: return false
    val originalSigners = signers(original)
    return incoming.packageName == original.packageName && incoming.versionName == version &&
      versionCode(incoming) > versionCode(original) && originalSigners.isNotEmpty() && signers(incoming) == originalSigners
  }

  @Suppress("DEPRECATION")
  private fun signers(info: PackageInfo): Set<Signature> = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
    info.signingInfo?.apkContentsSigners?.toSet().orEmpty()
  } else {
    info.signatures?.toSet().orEmpty()
  }

  @Suppress("DEPRECATION")
  private fun versionCode(info: PackageInfo) = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode else info.versionCode.toLong()
}
