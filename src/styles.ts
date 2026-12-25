import { StyleSheet } from 'react-native';

export const colors = {
  background: '#141413',
  surface: '#1f1e1d',
  divider: '#30302e',
  text: '#faf9f5',
  secondary: '#b0aea5',
  accent: '#d97757',
  error: '#ff8a7a',
  warningSurface: '#3a2a12',
  warningText: '#f5d9a8',
};

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, paddingTop: 48 },
  body: { flex: 1, paddingHorizontal: 20, paddingBottom: 32, gap: 16 },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  headerTitle: { color: colors.text, fontSize: 22, fontWeight: '600' },
  headerAction: { color: colors.accent, fontSize: 16, fontWeight: '600' },
  backButton: { color: colors.text, fontSize: 30, lineHeight: 30, paddingRight: 16 },

  status: { color: colors.text, fontSize: 28, fontWeight: '600' },
  partial: { color: colors.secondary, fontSize: 17 },
  error: { color: colors.error, fontSize: 14 },
  user: { color: colors.secondary, fontSize: 16, alignSelf: 'flex-end', textAlign: 'right' },
  assistant: { color: colors.text, fontSize: 17 },

  row: { flexDirection: 'row', gap: 12 },
  bigButton: { flex: 1, backgroundColor: colors.divider, borderRadius: 16, paddingVertical: 20, alignItems: 'center' },
  primary: { backgroundColor: colors.accent, flex: 2 },
  bigButtonText: { color: colors.text, fontSize: 20, fontWeight: '600' },

  notice: { backgroundColor: colors.warningSurface, borderRadius: 12, padding: 14, gap: 8 },
  noticeTitle: { color: colors.text, fontSize: 16, fontWeight: '600' },
  noticeText: { color: colors.warningText, fontSize: 14 },
  agreeButton: { backgroundColor: colors.accent, borderRadius: 10, paddingVertical: 10, alignItems: 'center', marginTop: 4 },
  agreeText: { color: colors.text, fontSize: 15, fontWeight: '600' },

  // Settings list, laid out like Android's own Settings app: grouped cards of rows.
  sectionTitle: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 20,
    marginBottom: 8,
    marginHorizontal: 20,
  },
  section: { backgroundColor: colors.surface, borderRadius: 16, marginHorizontal: 12, overflow: 'hidden' },
  settingRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, gap: 12 },
  settingDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.divider, marginLeft: 16 },
  settingTitle: { color: colors.text, fontSize: 16 },
  settingSubtitle: { color: colors.secondary, fontSize: 13, marginTop: 2 },
  settingValue: { color: colors.secondary, fontSize: 14 },
  footnote: { color: colors.secondary, fontSize: 13, marginHorizontal: 20, marginTop: 8 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.secondary, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.accent },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent },
  input: { backgroundColor: colors.background, color: colors.text, borderRadius: 10, padding: 12, fontSize: 16, marginTop: 8 },
  inlineButtons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 20, marginTop: 10 },
  inlineButton: { color: colors.accent, fontSize: 15, fontWeight: '600' },
});
