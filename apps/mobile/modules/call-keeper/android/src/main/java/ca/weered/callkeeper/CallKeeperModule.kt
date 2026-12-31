package ca.weered.callkeeper

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import android.provider.MediaStore
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.WebView
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.lang.ref.WeakReference

/** What the shell can't do from JavaScript (index.ts says what each is for). */
class CallKeeperModule : Module() {
  private val context
    get() = requireNotNull(appContext.reactContext)

  private fun service() = Intent(context, CallService::class.java)

  override fun definition() = ModuleDefinition {
    Name("CallKeeper")

    OnCreate { live = WeakReference(this@CallKeeperModule) }
    OnDestroy {
      live = null
      appContext.reactContext?.let { it.stopService(Intent(it, CallService::class.java)) }
    }

    Function("start") {
      try {
        // Not startForegroundService: that one crashes the app when a call ends
        // before the service is up. The app is in front, so this is allowed.
        context.startService(service()) != null
      } catch (e: Exception) {
        false
      }
    }

    Function("stop") {
      context.stopService(service())
      Unit
    }

    // Which kinds are connected is no secret; using one for a call needs a yes.
    Function("bluetoothConnected") {
      val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
      audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS).any { it.type in BLUETOOTH }
    }

    Function("saveCookies") { CookieManager.getInstance().flush() }

    Function("saveFile") { name: String, mime: String, base64: String ->
      save(name, mime, base64)
    }
  }

  private fun save(name: String, mime: String, base64: String): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false
    return try {
      val files = context.contentResolver
      val row = ContentValues().apply {
        put(MediaStore.Downloads.DISPLAY_NAME, name.replace(Regex("[\\\\/:*?\"<>|]"), "_").take(120))
        put(MediaStore.Downloads.MIME_TYPE, mime.ifBlank { "application/octet-stream" })
      }
      val at = files.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, row) ?: return false
      files.openOutputStream(at)?.use { it.write(Base64.decode(base64, Base64.DEFAULT)) }
      true
    } catch (e: Exception) {
      false
    }
  }

  companion object {
    private var live: WeakReference<CallKeeperModule>? = null

    private val BLUETOOTH = setOf(
      AudioDeviceInfo.TYPE_BLUETOOTH_A2DP,
      AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
      AudioDeviceInfo.TYPE_BLE_HEADSET,
    )

    /**
     * "Leave" on the notice: the page hangs up, and then says the call is over.
     * Straight to the page, not through React Native: it keeps what it has for
     * a view until the app is back on screen, and this is pressed when it isn't.
     */
    fun leave() {
      val screen = live?.get()?.appContext?.currentActivity?.window?.decorView ?: return
      screen.post {
        page(screen)?.evaluateJavascript(
          "window.dispatchEvent(new Event('weeredapp:leave-call'))",
          null,
        )
      }
    }

    private fun page(view: View): WebView? {
      if (view is WebView) return view
      if (view is ViewGroup)
        for (i in 0 until view.childCount) page(view.getChildAt(i))?.let { return it }
      return null
    }
  }
}
