import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useT } from '../i18n/LanguageContext';
import Sheet from '../ui/Modal';
import { Text } from '../ui/Text';
import { Button } from '../ui/kit';

interface PauseModalProps {
  visible: boolean;
  /** true dès qu'au moins un événement a été joué (« Terminer » a alors un sens). */
  canFinish?: boolean;
  /** Défi du jour : pas de nouvelle partie, mais on pourra le reprendre là où on l'a laissé. */
  resumable?: boolean;
  onResume: () => void;
  onRestart: () => void;
  onHome: () => void;
  onFinish?: () => void;
}

/** Menu pause. Les confirmations s'affichent dans la même fenêtre. */
export default function PauseModal({
  visible, canFinish = false, resumable = false, onResume, onRestart, onHome, onFinish,
}: PauseModalProps) {
  const { colors } = useTheme();
  const t = useT();
  const [pending, setPending] = useState<'restart' | 'home' | null>(null);
  const close = () => { setPending(null); onResume(); };
  const run = (fn: () => void) => { setPending(null); fn(); };

  return (
    <Sheet visible={visible} onClose={close}>
      <View style={styles.inner}>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
          {pending ? t(pending === 'restart' ? 'pause.restart' : 'pause.home') : t('pause.title')}
        </Text>
        {pending ? (
          <>
            <Text style={[styles.message, { color: colors.text }]}>
              {pending === 'restart' ? t('pause.confirmRestart') : t(resumable ? 'pause.confirmHomeDaily' : 'pause.confirmHome')}
            </Text>
            <View style={styles.row}>
              <Button kind="soft" label={t('common.cancel')} onPress={() => setPending(null)} style={styles.flex} />
              <Button label={t('common.confirm')} onPress={() => run(pending === 'restart' ? onRestart : onHome)} style={styles.flex} />
            </View>
          </>
        ) : (
          <>
            <Button label={t('pause.resume')} onPress={close} />
            {canFinish && onFinish && <Button kind="soft" label={t('pause.finish')} onPress={() => run(onFinish)} />}
            {!resumable && <Button kind="soft" label={t('pause.restart')} onPress={() => setPending('restart')} />}
            <Button kind="soft" label={t('pause.home')} onPress={() => setPending('home')} />
          </>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  inner: { padding: 20, gap: 10 },
  title: { fontSize: 26, fontWeight: '900', marginBottom: 4 },
  message: { fontSize: 15.5, lineHeight: 22, marginBottom: 6 },
  row: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
});
