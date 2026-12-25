import VoiceAssistant from '../modules/voice-assistant';
import { ClaudeChat, ClaudeNetworkError } from './claude';
import { DeepgramListener } from './stt';
import { clearBackgroundTimeout, setBackgroundTimeout, sleepInBackground, TimerHandle } from './timers';
import { SentenceSpeaker } from './tts';

export type ConversationState = 'idle' | 'listening' | 'thinking' | 'speaking';
export type Turn = { role: 'user' | 'assistant'; text: string };

export type Mic = {
  /** Starts capturing 16-bit mono PCM and resolves with the actual sample rate. */
  start(): Promise<number>;
  stop(): void;
};

type Options = {
  mic: Mic;
  claude: ClaudeChat;
  stt: DeepgramListener;
  speaker: SentenceSpeaker;
  useEarbudMic: boolean;
  onState(state: ConversationState): void;
  onPartial(text: string): void;
  onTurn(turn: Turn): void;
  onError(message: string): void;
};

const IDLE_TIMEOUT_MS = 30_000;
const SCO_SETTLE_MS = 400;
/** Time for the lit screen to make the app visible before the mic service is started again. */
const SERVICE_RETRY_MS = 600;
// "stop" only on its own; the farewells also count at the end of a sentence ("ok thanks, that's all").
const END_COMMAND = /^(stop|goodbye|bye|that's all|thanks,? that's all)[.!]?$|\b(goodbye|bye|that's all)[.!]?$/i;
const NEW_CHAT_COMMAND = /^(new (chat|conversation)|start over)[.!]?$/i;

/**
 * Hands-free turn-taking: listen, send to Claude, speak the reply, listen again.
 * The assistant trigger (earbud long press) starts a chat, interrupts Claude, or starts over.
 */
export class Conversation {
  state: ConversationState = 'idle';
  private idleTimer?: TimerHandle;
  /** The mic service was refused once this session and retried with the screen on. */
  private serviceRetried = false;
  private readonly serviceFailureSub: { remove(): void };

  constructor(private opts: Options) {
    opts.stt.onPartial = (text) => {
      // Deepgram keeps sending empty results through silence; only real speech postpones the timeout.
      if (text) this.armIdleTimer();
      opts.onPartial(text);
    };
    opts.stt.onUtterance = (text) => void this.handleUtterance(text);
    opts.stt.onError = (message) => this.fail(message);
    this.serviceFailureSub = VoiceAssistant.addListener('onConversationServiceFailed', ({ reason }) => {
      void this.handleServiceFailure(reason);
    });
  }

  trigger() {
    switch (this.state) {
      case 'idle':
        this.startSession();
        this.prompt('Yes?');
        break;
      case 'listening':
        this.stopListening();
        this.opts.claude.reset();
        this.prompt('New chat.');
        break;
      case 'thinking':
      case 'speaking':
        this.opts.claude.abort();
        this.opts.speaker.stop();
        void this.listen();
        break;
    }
  }

  end(sayGoodbye = true) {
    this.halt();
    if (sayGoodbye) this.opts.speaker.say('Bye.', () => VoiceAssistant.abandonAudioFocus());
    else VoiceAssistant.abandonAudioFocus();
    VoiceAssistant.stopConversationService();
    VoiceAssistant.setShowWhenLocked(false);
    this.setState('idle');
  }

  /** Ends the chat; the instance is unusable afterwards. */
  dispose() {
    this.end(false);
    this.serviceFailureSub.remove();
  }

  onAudio(buffer: ArrayBuffer) {
    if (this.state === 'listening') this.opts.stt.send(buffer);
  }

  /** A connection failed mid-chat (usually no signal): say so once and end, rather than retry forever. */
  private fail(message: string) {
    if (this.state === 'idle') return;
    this.halt();
    this.opts.onError(message);
    this.setState('speaking');
    this.opts.speaker.say('Lost the connection. Press again to retry.', () => this.end(false));
  }

  private startSession() {
    this.serviceRetried = false;
    VoiceAssistant.startConversationService();
    VoiceAssistant.setShowWhenLocked(true);
    VoiceAssistant.requestAudioFocus();
    this.opts.claude.reset();
  }

  /**
   * Android 14+ refused the microphone foreground service because the app was not visible (a
   * pocket start with the screen off) and is not exempt from battery optimisation. Light the
   * screen once, which makes the app visible, and start the service again; a second refusal
   * ends the chat and points the user at the exemption.
   */
  private async handleServiceFailure(reason: string) {
    if (this.state === 'idle') return;
    console.warn(`Conversation service refused: ${reason}`);
    if (!this.serviceRetried) {
      this.serviceRetried = true;
      VoiceAssistant.turnScreenOn();
      await sleepInBackground(SERVICE_RETRY_MS);
      // Ended meanwhile? (TS keeps the narrowing from the check above across the await.)
      if ((this.state as ConversationState) === 'idle') return;
      VoiceAssistant.startConversationService();
      return;
    }
    this.opts.onError('Microphone service could not start; allow Voice Claude to run unrestricted in Battery settings');
    this.end(false);
  }

  /** Stops everything that is running without changing state or releasing the session. */
  private halt() {
    this.stopListening();
    this.opts.claude.abort();
    this.opts.speaker.stop();
    this.opts.onPartial('');
  }

  private prompt(text: string) {
    this.setState('speaking');
    this.opts.speaker.say(text, () => void this.listen());
  }

  private async listen() {
    this.setState('listening');
    this.opts.onPartial('');
    if (this.opts.useEarbudMic && VoiceAssistant.setBluetoothMic(true)) {
      await sleepInBackground(SCO_SETTLE_MS);
    }
    if (this.state !== 'listening') return;
    try {
      const sampleRate = await this.opts.mic.start();
      if (this.state !== 'listening') return this.opts.mic.stop();
      this.opts.stt.start(sampleRate);
      this.armIdleTimer();
    } catch (error) {
      this.opts.onError(`Microphone failed: ${String(error)}`);
      this.end(false);
    }
  }

  private stopListening() {
    clearBackgroundTimeout(this.idleTimer);
    this.idleTimer = undefined;
    this.opts.stt.stop();
    this.opts.mic.stop();
    // Release the headset mic so the reply plays over normal (A2DP) audio.
    if (this.opts.useEarbudMic) VoiceAssistant.setBluetoothMic(false);
  }

  /** Ends the chat after IDLE_TIMEOUT_MS of silence. Armed when listening starts; re-armed only by real speech. */
  private armIdleTimer() {
    clearBackgroundTimeout(this.idleTimer);
    this.idleTimer = setBackgroundTimeout(() => this.end(), IDLE_TIMEOUT_MS);
  }

  private async handleUtterance(text: string) {
    if (this.state !== 'listening') return;
    this.stopListening();
    this.opts.onTurn({ role: 'user', text });

    if (END_COMMAND.test(text)) return this.end();
    if (NEW_CHAT_COMMAND.test(text)) {
      this.opts.claude.reset();
      return this.prompt('New chat.');
    }
    await this.ask(text);
  }

  /** Sends one user turn, speaks the streamed reply, then listens again. */
  private async ask(text: string) {
    this.setState('thinking');
    const { speaker } = this.opts;
    let reply = '';
    try {
      const outcome = await this.opts.claude.send(text, (delta) => {
        if (this.state === 'thinking') this.setState('speaking');
        reply += delta;
        speaker.push(delta);
      });
      if (outcome === 'aborted') return;
      if (outcome === 'refused' && !reply) {
        reply = "Sorry, I can't help with that.";
        speaker.push(reply + ' ');
      }
      this.opts.onTurn({ role: 'assistant', text: reply });
      this.setState('speaking');
      speaker.end(() => void this.listen());
    } catch (error) {
      if (this.state !== 'thinking' && this.state !== 'speaking') return; // ended meanwhile
      if (error instanceof ClaudeNetworkError) return this.fail(`Could not reach Claude: ${error.message}`);
      this.opts.onError(`Claude request failed: ${String(error)}`);
      this.prompt('Sorry, something went wrong. Try again.');
    }
  }

  private setState(state: ConversationState) {
    this.state = state;
    this.opts.onState(state);
  }
}
