package expo.modules.voiceassistant

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.util.Log

/**
 * Transient audio focus that JS holds for as long as a conversation runs, so music ducks
 * instead of talking over the user.
 */
object HeldAudioFocus {
  private const val TAG = "VoiceClaude"
  private var request: AudioFocusRequest? = null

  private val attributes = AudioAttributes.Builder()
    .setUsage(AudioAttributes.USAGE_ASSISTANT)
    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
    .build()

  @Synchronized
  fun request(context: Context): Boolean {
    val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    request?.let { audio.abandonAudioFocusRequest(it) }
    val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
      .setAudioAttributes(attributes)
      .build()
    val granted = audio.requestAudioFocus(focus) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
    request = if (granted) focus else null
    Log.i(TAG, "Audio focus ${if (granted) "held" else "denied"}")
    return granted
  }

  @Synchronized
  fun abandon(context: Context) {
    val focus = request ?: return
    request = null
    val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    audio.abandonAudioFocusRequest(focus)
    Log.i(TAG, "Audio focus released")
  }
}
