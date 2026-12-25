package expo.modules.voiceassistant

import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.os.Bundle
import android.os.PowerManager
import android.util.Log

/** Catches assist, voice command and headset voice search intents and forwards to the app. */
class AssistTrampolineActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    Log.i("VoiceClaude", "Assist intent: ${intent?.action}")

    // The Claude app can't show over the lock screen, so unlock first. Without a PIN prompt
    // (e.g. Extend Unlock trusting the earbuds) this happens silently with the phone in a pocket.
    val keyguard = getSystemService(KeyguardManager::class.java)
    if (EarbudTarget.get(this) == EarbudTarget.CLAUDE_APP && keyguard.isKeyguardLocked) {
      // The keyguard can only be dismissed once the screen is on. setTurnScreenOn alone is not
      // always honoured for a translucent activity started from the background, so also take a
      // short wake lock; the tap service locks the screen again once voice mode is on.
      wakeScreen(this, "VoiceClaude:handoff", HANDOFF_WAKE_LOCK_MS)
      setShowWhenLocked(true)
      setTurnScreenOn(true)
      keyguard.requestDismissKeyguard(this, object : KeyguardManager.KeyguardDismissCallback() {
        override fun onDismissSucceeded() = fireAndFinish()
        override fun onDismissError() = giveUp("error")
        override fun onDismissCancelled() = giveUp("cancelled")
      })
      return
    }
    fireAndFinish()
  }

  private fun fireAndFinish() {
    AssistTrigger.fire(this) { startActivity(it) }
    finish()
  }

  private fun giveUp(reason: String) {
    Log.w("VoiceClaude", "Could not dismiss the lock screen ($reason)")
    finish()
  }

  companion object {
    private const val HANDOFF_WAKE_LOCK_MS = 5_000L

    /**
     * Lights the screen for `durationMs`. The bright/wake-up flags are deprecated but still the
     * only way to light the screen from the background when turnScreenOn alone doesn't. Also
     * used by the module's `turnScreenOn` when a pocket start can't get the mic service going.
     */
    @Suppress("DEPRECATION")
    fun wakeScreen(context: Context, tag: String, durationMs: Long) {
      runCatching {
        context.getSystemService(PowerManager::class.java)
          .newWakeLock(
            PowerManager.SCREEN_BRIGHT_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP or PowerManager.ON_AFTER_RELEASE,
            tag
          )
          .acquire(durationMs)
      }.onFailure { Log.w("VoiceClaude", "Could not acquire the wake lock", it) }
    }
  }
}
