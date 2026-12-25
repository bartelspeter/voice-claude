import { StatusBar } from 'expo-status-bar';
import { requestRecordingPermissionsAsync, setAudioModeAsync, useAudioStream } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, Text, View } from 'react-native';

import VoiceAssistant from './modules/voice-assistant';
import { ClaudeChat } from './src/claude';
import { Conversation, ConversationState, Turn } from './src/conversation';
import { loadSettings, saveSettings, Settings } from './src/settings';
import { SettingsScreen, useWalkMode, WalkModeCard } from './src/settings-screen';
import { DeepgramListener } from './src/stt';
import { colors, styles } from './src/styles';
import { SentenceSpeaker } from './src/tts';

const STATE_LABELS: Record<ConversationState, string> = {
  idle: 'Long-press your earbud or tap Talk',
  listening: 'Listening…',
  thinking: 'Thinking…',
  speaking: 'Speaking…',
};

/** Resolves once the app is in the foreground (needed before starting the mic service). */
function waitForActive(timeoutMs = 3000): Promise<void> {
  if (AppState.currentState === 'active') return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(finish, timeoutMs);
    const sub = AppState.addEventListener('change', (next) => next === 'active' && finish());
    function finish() {
      clearTimeout(timer);
      sub.remove();
      resolve();
    }
  });
}

export default function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [state, setState] = useState<ConversationState>('idle');
  const [partial, setPartial] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [error, setError] = useState('');

  const conversation = useRef<Conversation | null>(null);
  const { stream } = useAudioStream({
    sampleRate: 16000,
    channels: 1,
    encoding: 'int16',
    onBuffer: (buffer) => conversation.current?.onAudio(buffer.data),
  });

  useEffect(() => {
    loadSettings().then(setSettings);
    requestRecordingPermissionsAsync();
    setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, shouldPlayInBackground: true });
  }, []);

  const updateSettings = useCallback((next: Settings) => {
    setSettings(next);
    void saveSettings(next);
  }, []);

  // Rebuild the conversation whenever the keys or mic setting change. Only Voice Claude's own
  // mode uses it; in Claude-app mode the earbud press never reaches JS.
  const anthropicKey = settings?.anthropicKey ?? '';
  const deepgramKey = settings?.deepgramKey ?? '';
  const useEarbudMic = settings?.useEarbudMic ?? true;
  useEffect(() => {
    if (!anthropicKey || !deepgramKey) return;
    const created = new Conversation({
      mic: {
        start: async () => {
          await stream.start();
          return stream.sampleRate;
        },
        stop: () => stream.isStreaming && stream.stop(),
      },
      claude: new ClaudeChat(anthropicKey),
      stt: new DeepgramListener(deepgramKey),
      speaker: new SentenceSpeaker(),
      useEarbudMic,
      onState: setState,
      onPartial: setPartial,
      onTurn: (turn) => setTurns((previous) => [...previous, turn]),
      onError: setError,
    });
    conversation.current = created;
    return () => {
      created.dispose();
      conversation.current = null;
    };
  }, [anthropicKey, deepgramKey, useEarbudMic, stream]);

  const trigger = useCallback(async () => {
    try {
      await waitForActive();
      setError('');
      if (!conversation.current) {
        setError('Add your Anthropic and Deepgram keys in Settings first.');
        return;
      }
      if (conversation.current.state === 'idle') setTurns([]);
      conversation.current.trigger();
    } catch (error) {
      setError(`Trigger failed: ${String(error)}`);
    }
  }, []);

  // Earbud long press in Voice Claude mode: the native side fires this event (or leaves a pending
  // flag on cold start). The flag is always consumed so a stale press can't fire later.
  const hasConversation = !!anthropicKey && !!deepgramKey;
  useEffect(() => {
    if (!hasConversation) return void VoiceAssistant.consumePendingTrigger();
    if (VoiceAssistant.consumePendingTrigger()) void trigger();
    const sub = VoiceAssistant.addListener('onAssistTrigger', () => {
      VoiceAssistant.consumePendingTrigger();
      void trigger();
    });
    return () => sub.remove();
  }, [hasConversation, trigger]);

  if (!settings) return null;

  if (showSettings) {
    return <SettingsScreen settings={settings} onChange={updateSettings} onClose={() => setShowSettings(false)} />;
  }

  if (settings.earbudTarget === 'claude-app') {
    return <ClaudeAppHome onOpenSettings={() => setShowSettings(true)} />;
  }

  const missingKeys = !settings.anthropicKey || !settings.deepgramKey;
  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <Header title="Voice Claude" onOpenSettings={() => setShowSettings(true)} />
      <View style={styles.body}>
        <Text style={styles.status}>{STATE_LABELS[state]}</Text>
        {!!partial && state === 'listening' && <Text style={styles.partial}>{partial}</Text>}
        {!!error && <Text style={styles.error}>{error}</Text>}
        {missingKeys && (
          <Notice
            title="API keys needed"
            text="This mode talks to Claude directly and needs an Anthropic and a Deepgram key. Add them in Settings, or switch the earbud to the Claude app."
            action="Open settings"
            onPress={() => setShowSettings(true)}
          />
        )}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 12 }}>
          {turns.map((turn, index) => (
            <Text key={index} style={turn.role === 'user' ? styles.user : styles.assistant}>
              {turn.text}
            </Text>
          ))}
        </ScrollView>
        <View style={styles.row}>
          <Pressable
            style={[styles.bigButton, styles.primary, missingKeys && { opacity: 0.4 }]}
            disabled={missingKeys}
            onPress={trigger}
          >
            <Text style={styles.bigButtonText}>
              {state === 'idle' ? 'Talk' : state === 'listening' ? 'New chat' : 'Interrupt'}
            </Text>
          </Pressable>
          {state !== 'idle' && (
            <Pressable style={styles.bigButton} onPress={() => conversation.current?.end()}>
              <Text style={styles.bigButtonText}>End</Text>
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
}

/** Home screen when the earbud hands off to the official Claude app: is everything ready? */
function ClaudeAppHome({ onOpenSettings }: { onOpenSettings(): void }) {
  const walk = useWalkMode();
  const installed = VoiceAssistant.isClaudeAppInstalled();
  const ready = installed && walk.enabled;
  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <Header title="Voice Claude" onOpenSettings={onOpenSettings} />
      <View style={styles.body}>
        <Text style={styles.status}>{ready ? 'Ready' : 'Not ready'}</Text>
        <Text style={styles.partial}>
          {!installed
            ? 'Install the Claude app from Google Play, or switch the earbud to Voice Claude in Settings.'
            : ready
              ? 'Long-press your earbud. Claude opens a new voice chat and the screen locks again.'
              : 'Turn on Walk mode so the earbud can start Claude voice mode with the phone in your pocket.'}
        </Text>
        {installed && <WalkModeCard walk={walk} />}
      </View>
    </View>
  );
}

function Header({ title, onOpenSettings }: { title: string; onOpenSettings(): void }) {
  return (
    <View style={styles.header}>
      <Text style={styles.headerTitle}>{title}</Text>
      <Pressable hitSlop={12} onPress={onOpenSettings} accessibilityLabel="Settings">
        <Text style={styles.headerAction}>Settings</Text>
      </Pressable>
    </View>
  );
}

function Notice({ title, text, action, onPress }: { title: string; text: string; action: string; onPress(): void }) {
  return (
    <View style={styles.notice}>
      <Text style={styles.noticeTitle}>{title}</Text>
      <Text style={styles.noticeText}>{text}</Text>
      <Pressable onPress={onPress}>
        <Text style={{ color: colors.accent, fontSize: 15, fontWeight: '600' }}>{action}</Text>
      </Pressable>
    </View>
  );
}
