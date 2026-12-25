package expo.modules.voiceassistant

import android.content.Context
import android.content.Intent
import android.os.SystemClock
import android.util.Log

/**
 * Hand-off point between the Android assistant entry points and JS.
 * A trigger is remembered as pending so a cold start can pick it up once JS is ready.
 */
object AssistTrigger {
  @Volatile private var pending = false
  @Volatile var listener: (() -> Unit)? = null

  @Volatile private var lastFiredAt = 0L

  fun fire(context: Context, launch: (Intent) -> Unit) {
    // One long press can arrive through more than one entry point (voice command intent and
    // assistant session). A second fire would restart the tap flow mid-way, so drop it.
    val now = SystemClock.elapsedRealtime()
    if (now - lastFiredAt < DEBOUNCE_MS) {
      Log.i("VoiceClaude", "Duplicate earbud trigger ignored")
      return
    }
    lastFiredAt = now
    if (EarbudTarget.openClaudeAppIfTarget(context, launch)) return
    pending = true
    listener?.invoke()
    context.packageManager.getLaunchIntentForPackage(context.packageName)?.let { intent ->
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      launch(intent)
    }
  }

  fun consume(): Boolean {
    val wasPending = pending
    pending = false
    return wasPending
  }

  private const val DEBOUNCE_MS = 1_500L
}
