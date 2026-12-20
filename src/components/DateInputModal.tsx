import React, { useEffect, useState } from 'react';
import { Modal, View, TextInput, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { START_YEAR, END_YEAR, formatYear } from '../constants/game';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import { Text, FONT } from '../ui/Text';
import { Button, Segmented } from '../ui/kit';

/**
 * Saisie d'une année au clavier, quand on la connaît. L'année choisie se place
 * sous le repère : on peut encore l'ajuster avant de tamponner.
 */
export default function DateInputModal({ visible, initialYear, onConfirm, onClose }: {
  visible: boolean;
  /** Année affichée en exemple. */
  initialYear?: number;
  /** Année signée (négative : avant notre ère). */
  onConfirm: (year: number) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const t = useT();
  const [text, setText] = useState('');
  const [era, setEra] = useState<'ad' | 'bc'>('ad');

  useEffect(() => {
    if (!visible) return;
    setText('');
    setEra((initialYear ?? 1) < 0 ? 'bc' : 'ad');
    // L'époque affichée au moment de l'ouverture sert de point de départ.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const n = Number.parseInt(text, 10);
  const year = Number.isFinite(n) && n > 0 ? (era === 'bc' ? -n : n) : null;
  const valid = year !== null && year >= START_YEAR && year <= END_YEAR;
  const submit = () => { if (valid) onConfirm(year); };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: colors.background }]} accessibilityViewIsModal>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">{t('game.enterDate.title')}</Text>
          <TextInput
            value={text}
            onChangeText={(v) => setText(v.replace(/[^0-9]/g, '').slice(0, 4))}
            keyboardType="number-pad"
            autoFocus
            maxLength={4}
            returnKeyType="done"
            onSubmitEditing={submit}
            placeholder={String(Math.abs(initialYear ?? 1789))}
            placeholderTextColor={`${colors.textDim}77`}
            accessibilityLabel={t('game.enterDate.title')}
            style={[styles.input, { color: colors.text, borderColor: text && !valid ? colors.danger : colors.text }]}
          />
          <Segmented
            options={[{ key: 'bc', label: t('common.bc') }, { key: 'ad', label: t('common.ad') }]}
            value={era}
            onChange={setEra}
          />
          <Text style={[styles.help, { color: text && !valid ? colors.danger : colors.textDim }]}>
            {t('game.enterDate.helperRange', { min: formatYear(START_YEAR), max: formatYear(END_YEAR) })}
          </Text>
          <View style={styles.btns}>
            <Button kind="soft" label={t('common.cancel')} onPress={onClose} style={styles.flex} />
            <Button label={t('game.enterDate.confirm')} onPress={submit} disabled={!valid} style={styles.flex} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 22 },
  card: { width: '100%', maxWidth: 380, borderRadius: 6, padding: 20, gap: 14 },
  title: { fontSize: 22, fontWeight: '800' },
  input: {
    borderBottomWidth: 4, fontSize: 60, textAlign: 'center', paddingVertical: 4, fontFamily: FONT.black, includeFontPadding: false,
  },
  help: { fontSize: 13.5, textAlign: 'center' },
  btns: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
});
