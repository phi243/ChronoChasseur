/**
 * src/components/DateInputModal.tsx — L15-HF4
 *
 * Modal de saisie directe d'une année par le clavier.
 *
 * Pourquoi ?
 *   - Sur de petits écrans, le drag-and-drop sur la frise peut manquer de
 *     précision. Pouvoir taper l'année au clavier donne une vraie alternative.
 *
 * Fonctionnement :
 *   - TextInput numérique (1 à 4 chiffres).
 *   - Toggle « av. J.-C. » pour saisir une date négative (le jeu va jusqu'à
 *     -3000 environ).
 *   - Validation : l'année doit être ∈ [minYear, maxYear] (après application
 *     du signe). Sinon, le bouton « Placer » est désactivé et un message
 *     d'aide indique les bornes acceptées.
 *   - Bouton « Annuler » ferme sans rien faire.
 *
 * Réutilisé dans :
 *   - GameScreen (mode solo) — convertit en estimatedYear + passage en
 *     `gameState='confirming'`, ce qui permet à l'utilisateur de valider ou
 *     de retoucher avant le placement final.
 *   - MultiplayerGameScreen (mode duel) — soumet directement le placement
 *     via `submitPlacement()` puisqu'il n'y a pas d'étape de confirmation
 *     en multijoueur (chacun joue à son tour, pas d'aller-retour).
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal, View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, Switch,
} from 'react-native';
import type { ThemeColors } from '../theme/ThemeContext';

interface Props {
  visible: boolean;
  /** Année minimale acceptée (peut être négative). */
  minYear: number;
  /** Année maximale acceptée. */
  maxYear: number;
  /** Couleur d'accent (ex. config.color pour respecter le thème du mode). */
  accent: string;
  /** Palette de thème active. */
  colors: ThemeColors;
  /** Fonction de traduction (passée par le parent pour éviter le couplage). */
  t: (key: string, params?: Record<string, string | number>) => string;
  /** Appelé avec l'année signée (positive = AD, négative = av. J.-C.). */
  onConfirm: (year: number) => void;
  onClose: () => void;
}

export default function DateInputModal({
  visible, minYear, maxYear, accent, colors, t, onConfirm, onClose,
}: Props) {
  // L'utilisateur saisit toujours un nombre POSITIF (ex. "1492") et coche
  // le toggle s'il veut une date av. J.-C. On combine les deux à la fin.
  const [text, setText]   = useState<string>('');
  const [isBC, setIsBC]   = useState<boolean>(false);

  // Reset à chaque ouverture pour éviter l'état rémanent.
  useEffect(() => {
    if (visible) {
      setText('');
      setIsBC(false);
    }
  }, [visible]);

  const minAbsBC = useMemo(() => (minYear < 0 ? Math.abs(minYear) : 0), [minYear]);

  const signedYear: number | null = useMemo(() => {
    const cleaned = text.replace(/[^0-9]/g, '');
    if (!cleaned) return null;
    const raw = parseInt(cleaned, 10);
    if (Number.isNaN(raw) || raw <= 0) return null;
    return isBC ? -raw : raw;
  }, [text, isBC]);

  const isValid = useMemo(() => {
    if (signedYear === null) return false;
    return signedYear >= minYear && signedYear <= maxYear;
  }, [signedYear, minYear, maxYear]);

  const helperText = useMemo(() => {
    if (signedYear === null) {
      // Pas encore saisi : on affiche les bornes valides comme aide.
      return t('game.enterDate.helperRange', {
        min: minYear < 0
          ? `${Math.abs(minYear)} ${t('common.bc')}`
          : String(minYear),
        max: maxYear < 0
          ? `${Math.abs(maxYear)} ${t('common.bc')}`
          : String(maxYear),
      });
    }
    if (!isValid) return t('game.enterDate.helperOutOfRange');
    return t('game.enterDate.helperOk', {
      year: signedYear < 0
        ? `${Math.abs(signedYear)} ${t('common.bc')}`
        : String(signedYear),
    });
  }, [signedYear, isValid, minYear, maxYear, t]);

  const onSubmit = () => {
    if (!isValid || signedYear === null) return;
    onConfirm(signedYear);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.backdrop}
      >
        <View style={[styles.card, {
          backgroundColor: colors.surface, borderColor: colors.border,
        }]}>
          <Text style={[styles.title, { color: colors.text }]}>
            {t('game.enterDate.title')}
          </Text>
          <Text style={[styles.subtitle, { color: colors.textDim }]}>
            {t('game.enterDate.subtitle')}
          </Text>

          <TextInput
            value={text}
            onChangeText={(s) => setText(s.replace(/[^0-9]/g, '').slice(0, 4))}
            placeholder={isBC ? String(Math.min(3000, minAbsBC || 3000)) : '1492'}
            placeholderTextColor={colors.textDim}
            keyboardType="number-pad"
            inputMode="numeric"
            maxLength={4}
            autoFocus
            returnKeyType="go"
            onSubmitEditing={onSubmit}
            style={[styles.input, {
              color: colors.text,
              borderColor: isValid ? accent : colors.border,
              backgroundColor: colors.background,
            }]}
          />

          <View style={styles.row}>
            <Text style={[styles.bcLabel, { color: colors.text }]}>
              {t('game.enterDate.bcToggle')}
            </Text>
            <Switch
              value={isBC}
              onValueChange={setIsBC}
              trackColor={{ false: colors.border, true: accent }}
              thumbColor="#FFFFFF"
            />
          </View>

          <Text style={[styles.helper, {
            color: signedYear !== null && !isValid ? colors.alert : colors.textDim,
          }]}>
            {helperText}
          </Text>

          <View style={styles.btnRow}>
            <TouchableOpacity
              style={[styles.btnCancel, {
                backgroundColor: colors.background, borderColor: colors.border,
              }]}
              onPress={onClose}
              activeOpacity={0.7}
              accessibilityRole="button"
            >
              <Text style={[styles.btnCancelTxt, { color: colors.text }]}>
                {t('common.cancel')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.btnConfirm, {
                backgroundColor: isValid ? accent : colors.border,
              }]}
              onPress={onSubmit}
              disabled={!isValid}
              activeOpacity={0.85}
              accessibilityRole="button"
            >
              <Text style={styles.btnConfirmTxt}>
                {t('game.enterDate.place')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 14,
    borderWidth: 1,
    padding: 20,
  },
  title:    { fontSize: 18, fontWeight: '800', marginBottom: 4 },
  subtitle: { fontSize: 13, marginBottom: 14, lineHeight: 18 },
  input: {
    borderWidth: 2,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 28,
    fontWeight: '700',
    textAlign: 'center',
    letterSpacing: 2,
    marginBottom: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  bcLabel:  { fontSize: 14, fontWeight: '600' },
  helper:   { fontSize: 12, marginBottom: 16, lineHeight: 16 },
  btnRow:   { flexDirection: 'row', gap: 10 },
  btnCancel: {
    flex: 1, paddingVertical: 12, borderRadius: 8,
    alignItems: 'center', borderWidth: 1,
  },
  btnCancelTxt: { fontSize: 14, fontWeight: '700' },
  btnConfirm: {
    flex: 1, paddingVertical: 12, borderRadius: 8,
    alignItems: 'center',
  },
  btnConfirmTxt: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
});
