import { StatusBar } from 'expo-status-bar';
import { ReactNode, useCallback, useEffect, useState } from 'react';
import { AppState, BackHandler, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';

import VoiceAssistant, { EarbudTarget } from '../modules/voice-assistant';
import { Settings } from './settings';
import { colors, styles } from './styles';

/**
 * Settings, laid out like Android's own Settings app: grouped sections of rows, every change
 * takes effect (and is saved) immediately, and the back arrow or Android back closes the screen.
 */
export function SettingsScreen({
  settings,
  onChange,
  onClose,
}: {
  settings: Settings;
  onChange(settings: Settings): void;
  onClose(): void;
}) {
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  const claudeAppInstalled = VoiceAssistant.isClaudeAppInstalled();
  const target = settings.earbudTarget;
  const setTarget = (earbudTarget: EarbudTarget) => onChange({ ...settings, earbudTarget });

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <View style={[styles.header, { justifyContent: 'flex-start' }]}>
        <Pressable hitSlop={12} onPress={onClose} accessibilityLabel="Back">
          <Text style={styles.backButton}>‹</Text>
        </Pressable>
        <Text style={styles.headerTitle}>Settings</Text>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <SectionTitle>Earbud long press</SectionTitle>
        <Section>
          <RadioRow
            title="Open the Claude app"
            subtitle={
              claudeAppInstalled
                ? 'Starts a new voice chat in the official app. Uses your Claude subscription and chat history.'
                : 'Install the Claude app from Google Play to use this.'
            }
            selected={target === 'claude-app'}
            disabled={!claudeAppInstalled}
            onPress={() => setTarget('claude-app')}
          />
          <Divider />
          <RadioRow
            title="Talk in Voice Claude"
            subtitle="Voice Claude runs the chat itself, with your own Anthropic and Deepgram API keys."
            selected={target === 'voice-claude'}
            onPress={() => setTarget('voice-claude')}
          />
        </Section>

        {target === 'claude-app' ? (
          <ClaudeAppSettings />
        ) : (
          <VoiceClaudeSettings settings={settings} onChange={onChange} />
        )}

        <SectionTitle>Setup tips</SectionTitle>
        <Section>
          <InfoRow
            title="Earbud button"
            subtitle="In the Soundcore app, set the earbud long press to Voice assistant."
          />
          <Divider />
          <InfoRow
            title="Phone in your pocket"
            subtitle="So the phone can unlock while the earbuds are connected: Android Settings › Lock screen › Extend Unlock › Trusted devices › add your Soundcores."
          />
        </Section>
      </ScrollView>
    </View>
  );
}

/** Walk mode is all the Claude-app hand-off needs. */
function ClaudeAppSettings() {
  const walk = useWalkMode();
  return (
    <>
      <SectionTitle>Walk mode</SectionTitle>
      <WalkModeCard walk={walk} inSection />
      <Text style={styles.footnote}>
        Banking apps refuse to open while Walk mode is on. Switch it off here, from the Walk mode Quick Settings tile, or by
        long-pressing the app icon.
      </Text>
    </>
  );
}

function VoiceClaudeSettings({ settings, onChange }: { settings: Settings; onChange(settings: Settings): void }) {
  const exempt = useOnResume(() => VoiceAssistant.isIgnoringBatteryOptimizations());
  return (
    <>
      <SectionTitle>API keys</SectionTitle>
      <Section>
        <KeyRow
          title="Anthropic API key"
          placeholder="sk-ant-…"
          value={settings.anthropicKey}
          onSave={(anthropicKey) => onChange({ ...settings, anthropicKey })}
        />
        <Divider />
        <KeyRow
          title="Deepgram API key"
          placeholder="Speech recognition key"
          value={settings.deepgramKey}
          onSave={(deepgramKey) => onChange({ ...settings, deepgramKey })}
        />
      </Section>
      <Text style={styles.footnote}>Keys are stored encrypted on this phone only.</Text>

      <SectionTitle>Audio</SectionTitle>
      <Section>
        <SwitchRow
          title="Use earbud microphone"
          subtitle="Picks up your voice better in wind and traffic."
          value={settings.useEarbudMic}
          onValueChange={(useEarbudMic) => onChange({ ...settings, useEarbudMic })}
        />
        <Divider />
        <Row
          title="Run with the screen off"
          subtitle={
            exempt
              ? 'Allowed. Chats start and run with the phone locked.'
              : 'Not allowed yet. Tap to let the microphone start from your pocket.'
          }
          onPress={exempt ? undefined : () => VoiceAssistant.requestIgnoreBatteryOptimizations()}
          right={<Text style={styles.settingValue}>{exempt ? 'On' : 'Off'}</Text>}
        />
      </Section>
    </>
  );
}

/** Walk mode = the accessibility service that taps Claude's "New session" and "Voice Mode". */
export function useWalkMode() {
  const [enabled, setEnabled] = useState(() => VoiceAssistant.isVoiceTapEnabled());
  const [canToggle, setCanToggle] = useState(() => VoiceAssistant.canToggleWalkMode());
  const [consent, setConsent] = useState(() => VoiceAssistant.hasAccessibilityConsent());

  const refresh = useCallback(() => {
    setEnabled(VoiceAssistant.isVoiceTapEnabled());
    setCanToggle(VoiceAssistant.canToggleWalkMode());
    setConsent(VoiceAssistant.hasAccessibilityConsent());
  }, []);

  useEffect(() => {
    // Accessibility settings, the tile and the icon shortcuts change it outside the app.
    const sub = AppState.addEventListener('change', (next) => next === 'active' && refresh());
    return () => sub.remove();
  }, [refresh]);

  const set = (on: boolean) => {
    if (on) {
      // Recorded natively so the Quick Settings tile and icon shortcuts honour it too.
      VoiceAssistant.setAccessibilityConsent(true);
      if (canToggle) VoiceAssistant.setWalkMode(true);
      else VoiceAssistant.openAccessibilitySettings();
    } else if (canToggle) {
      VoiceAssistant.setWalkMode(false);
    } else {
      VoiceAssistant.openAccessibilitySettings();
    }
    refresh();
  };

  return { enabled, canToggle, consent, set };
}

export type WalkMode = ReturnType<typeof useWalkMode>;

/**
 * The Walk mode switch, or, until the user has agreed, the prominent disclosure Google Play
 * requires before the accessibility service is turned on. Keep the disclosure wording in step
 * with the recorded Play declaration video.
 */
export function WalkModeCard({ walk, inSection = false }: { walk: WalkMode; inSection?: boolean }) {
  if (!walk.consent && !walk.enabled) {
    return (
      <View style={[styles.notice, inSection && { marginHorizontal: 12 }]}>
        <Text style={styles.noticeTitle}>Voice Claude uses the Accessibility service</Text>
        <Text style={styles.noticeText}>
          When you press the voice button on your Bluetooth headset, Voice Claude opens the Claude app and taps &quot;New
          session&quot; and &quot;Voice Mode&quot; for you, so a voice chat starts without touching the phone. The screen
          locks again afterwards.
        </Text>
        <Text style={styles.noticeText}>
          The service only acts inside the Claude app, and only for 20 seconds after a headset press. It does not read,
          collect or share any screen content or personal data.
        </Text>
        {!walk.canToggle && (
          <Text style={styles.noticeText}>
            After you agree, Android Settings opens. Enable &quot;Voice Claude earbud tap&quot; under Installed apps.
          </Text>
        )}
        <Pressable style={styles.agreeButton} onPress={() => walk.set(true)}>
          <Text style={styles.agreeText}>{walk.canToggle ? 'Agree and turn on Walk mode' : 'Agree and open settings'}</Text>
        </Pressable>
      </View>
    );
  }

  const row = (
    <SwitchRow
      title="Walk mode"
      subtitle={
        walk.enabled
          ? 'On. The earbud starts Claude voice mode, then the screen locks again.'
          : 'Off. Banking apps work; the earbud only opens the Claude app.'
      }
      value={walk.enabled}
      onValueChange={walk.set}
    />
  );
  return inSection ? <Section>{row}</Section> : <View style={[styles.section, { marginHorizontal: 0 }]}>{row}</View>;
}

/** Re-reads `read()` whenever the app comes back to the foreground (after a system dialog, say). */
function useOnResume<T>(read: () => T): T {
  const [value, setValue] = useState(read);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => next === 'active' && setValue(read()));
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return value;
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.sectionTitle}>{children}</Text>;
}

function Section({ children }: { children: ReactNode }) {
  return <View style={styles.section}>{children}</View>;
}

function Divider() {
  return <View style={styles.settingDivider} />;
}

function Row({
  title,
  subtitle,
  right,
  onPress,
  disabled,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.settingRow, pressed && !!onPress && { backgroundColor: colors.divider }, disabled && { opacity: 0.4 }]}
      onPress={onPress}
      disabled={disabled || !onPress}
    >
      <View style={{ flex: 1 }}>
        <Text style={styles.settingTitle}>{title}</Text>
        {!!subtitle && <Text style={styles.settingSubtitle}>{subtitle}</Text>}
      </View>
      {right}
    </Pressable>
  );
}

function InfoRow({ title, subtitle }: { title: string; subtitle: string }) {
  return <Row title={title} subtitle={subtitle} />;
}

function SwitchRow({
  title,
  subtitle,
  value,
  onValueChange,
}: {
  title: string;
  subtitle?: string;
  value: boolean;
  onValueChange(value: boolean): void;
}) {
  return (
    <Row
      title={title}
      subtitle={subtitle}
      onPress={() => onValueChange(!value)}
      right={
        <Switch
          value={value}
          onValueChange={onValueChange}
          trackColor={{ true: colors.accent, false: colors.divider }}
          thumbColor={colors.text}
        />
      }
    />
  );
}

function RadioRow({
  title,
  subtitle,
  selected,
  disabled,
  onPress,
}: {
  title: string;
  subtitle: string;
  selected: boolean;
  disabled?: boolean;
  onPress(): void;
}) {
  return (
    <Row
      title={title}
      subtitle={subtitle}
      onPress={onPress}
      disabled={disabled}
      right={<View style={[styles.radio, selected && styles.radioOn]}>{selected && <View style={styles.radioDot} />}</View>}
    />
  );
}

/** A secret shown as "Not set" or its last four characters; tap to edit, Save to store. */
function KeyRow({
  title,
  placeholder,
  value,
  onSave,
}: {
  title: string;
  placeholder: string;
  value: string;
  onSave(value: string): void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const summary = value ? `Set (…${value.slice(-4)})` : 'Not set';

  if (!editing) {
    return (
      <Row
        title={title}
        subtitle={summary}
        onPress={() => {
          setDraft(value);
          setEditing(true);
        }}
        right={<Text style={styles.settingValue}>{value ? 'Change' : 'Add'}</Text>}
      />
    );
  }

  const save = () => {
    onSave(draft.trim());
    setEditing(false);
  };
  return (
    <View style={styles.settingRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.settingTitle}>{title}</Text>
        <TextInput
          style={styles.input}
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={save}
          secureTextEntry
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={placeholder}
          placeholderTextColor="#666"
        />
        <View style={styles.inlineButtons}>
          <Pressable hitSlop={8} onPress={() => setEditing(false)}>
            <Text style={[styles.inlineButton, { color: colors.secondary }]}>Cancel</Text>
          </Pressable>
          <Pressable hitSlop={8} onPress={save}>
            <Text style={styles.inlineButton}>Save</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
