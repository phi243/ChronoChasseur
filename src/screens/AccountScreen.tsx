import React, { useCallback, useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView, TextInput, ActivityIndicator, KeyboardAvoidingView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { useTheme } from '../theme/ThemeContext';
import { useT, useLanguage } from '../i18n/LanguageContext';
import { useDialog } from '../components/AppDialog';
import {
  AccountInfo, AccountServiceError, describeAccount, createEmailAccount, signInWithEmail,
  sendPasswordReset, continueWithGoogle, isGoogleAvailable, signOutAccount, deleteAccount,
  addPasswordToAccount, reloadAccount, sendVerificationEmail,
} from '../services/accountService';
import { syncNow, getLastBackup } from '../services/cloudSyncService';
import { initFirebase, ensureAnonymousAuth, subscribeAuth } from '../services/firebaseClient';

import { Text, FONT } from '../ui/Text';
import { Button, Heading, TextLink } from '../ui/kit';

type FormMode = 'create' | 'signin' | 'password' | 'delete' | null;

/** Longueur minimale d'un NOUVEAU mot de passe (la connexion accepte les anciens). */
const MIN_PASSWORD = 8;

/**
 * Compte & sauvegarde en ligne.
 *
 * Un invité peut créer un compte (Google et/ou e-mail) SANS perdre sa
 * progression : elle est reliée au compte puis sauvegardée. Sur un nouveau
 * téléphone, « J'ai déjà un compte » récupère et fusionne la progression.
 */
export default function AccountScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const t = useT();
  const { language } = useLanguage();
  const dialog = useDialog();

  const [info, setInfo] = useState<AccountInfo>(describeAccount());
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const [form, setForm] = useState<FormMode>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');

  const refresh = useCallback(async () => {
    setInfo(describeAccount());
    setLastBackup(await getLastBackup());
    // Relit le compte sur le serveur (adresse vérifiée depuis l'e-mail, etc.).
    setInfo(await reloadAccount());
  }, []);

  useEffect(() => {
    let unsub = () => {};
    (async () => {
      await initFirebase();
      await ensureAnonymousAuth();
      unsub = subscribeAuth(() => { refresh(); });
      await refresh();
      setReady(true);
    })();
    return () => unsub();
  }, [refresh]);

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  const showError = (err: unknown) => {
    const code = err instanceof AccountServiceError ? err.code : 'unknown';
    if (code === 'cancelled') return;
    dialog.show({ title: t('account.errorTitle'), message: t(`account.errors.${code}`) });
  };

  const run = async (fn: () => Promise<unknown>, successKey?: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await fn();
      await refresh();
      // Connecté, mais le réseau a lâché avant la fusion : elle se fera plus tard.
      const notSynced = (result as AccountInfo | undefined)?.synced === false;
      if (notSynced) dialog.toast(t('account.syncFailedToast'));
      else if (successKey) dialog.toast(t(successKey));
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const closeForm = () => { setForm(null); setPassword(''); setConfirm(''); };

  const submitForm = () => {
    if (form === 'delete') {
      if (!password) return;
      run(async () => { await deleteAccount(password); closeForm(); }, 'account.deletedToast');
      return;
    }
    if (form === 'password') {
      // Compte Google : mot de passe pour la MÊME adresse.
      if (!password) return;
      if (password.length < MIN_PASSWORD) { showError(new AccountServiceError('weak-password')); return; }
      if (password !== confirm) {
        dialog.show({ title: t('account.errorTitle'), message: t('account.passwordMismatch') });
        return;
      }
      run(async () => {
        const result = await addPasswordToAccount(password);
        closeForm();
        if (result === 'email-sent') {
          dialog.show({
            title: t('account.passwordEmailTitle'),
            message: t('account.passwordEmailBody', { email: info.email ?? '' }),
          });
        } else {
          dialog.toast(t('account.passwordAddedToast'));
        }
      });
      return;
    }
    if (!email.trim() || !password) return;
    if (form === 'create') {
      if (password.length < MIN_PASSWORD) { showError(new AccountServiceError('weak-password')); return; }
      if (password !== confirm) {
        dialog.show({ title: t('account.errorTitle'), message: t('account.passwordMismatch') });
        return;
      }
      run(async () => { const r = await createEmailAccount(email, password); closeForm(); return r; }, 'account.linkedToast');
    } else {
      run(async () => { const r = await signInWithEmail(email, password); closeForm(); return r; }, 'account.signedInToast');
    }
  };

  const onForgot = () => {
    if (!email.trim()) {
      dialog.show({ title: t('account.forgotTitle'), message: t('account.forgotNeedEmail') });
      return;
    }
    run(() => sendPasswordReset(email), 'account.forgotSent');
  };

  // Déconnexion : garder la progression sur ce téléphone, ou l'effacer
  // (appareil prêté ou partagé). Le compte en ligne n'est jamais touché.
  const onSignOut = () => {
    dialog.show({
      title: t('account.signOut'),
      message: t('account.signOutBody'),
      buttons: [
        { text: t('account.signOutKeep'), onPress: () => run(() => signOutAccount(false), 'account.signedOutToast') },
        { text: t('account.signOutErase'), style: 'destructive', onPress: () => run(() => signOutAccount(true), 'account.signedOutErasedToast') },
        { text: t('common.cancel'), style: 'cancel' },
      ],
    });
  };

  const onDelete = async () => {
    const ok = await dialog.confirm({
      title: t('account.delete'), message: t('account.deleteBody'),
      confirmText: t('common.delete'), destructive: true,
    });
    if (!ok) return;
    // Compte e-mail : on redemande le mot de passe avant d'effacer quoi que ce soit.
    if (info.hasPassword) { setPassword(''); setForm('delete'); }
    else run(() => deleteAccount(), 'account.deletedToast');
  };

  const onSyncNow = () => run(async () => {
    if (!(await syncNow())) throw new AccountServiceError('network');
  }, 'account.syncedToast');

  const lastBackupLabel = lastBackup
    ? new Date(lastBackup).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' })
    : t('account.never');

  const googleAvailable = isGoogleAvailable();

  const field = [styles.input, { color: colors.text, backgroundColor: colors.surface }];
  const fixedMail = form === 'password' || form === 'delete';
  const formTitle = form === 'delete' ? t('account.delete')
    : form === 'password' ? t('account.addPassword')
      : form === 'create' ? t(info.isGuest ? 'account.createEmail' : 'account.addEmail') : t('account.haveAccount');
  const formHint = form === 'password' ? t('account.addPasswordHint', { email: info.email ?? '' })
    : form === 'delete' ? t('account.deletePasswordHint')
      : info.isGuest ? t(form === 'signin' ? 'account.mergeHint' : 'account.keepProgressNote') : null;

  return (
    <KeyboardAvoidingView style={[styles.flex, { backgroundColor: colors.background }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 28 }]} keyboardShouldPersistTaps="handled">
        <View style={[styles.status, { backgroundColor: colors.surface }]}>
          <Text style={[styles.statusTitle, { color: colors.text }]} accessibilityRole="header">{info.isGuest ? t('account.guestTitle') : t('account.linkedTitle')}</Text>
          {!info.isGuest && info.email ? <Text style={[styles.strong, { color: colors.text }]}>{info.email}</Text> : null}
          <Text style={[styles.body, { color: colors.text }]}>{info.isGuest ? t('account.guestDesc') : t('account.linkedDesc')}</Text>
          {!info.isGuest && (info.hasGoogle || info.hasPassword) && (
            <Text style={[styles.strong, { color: colors.text }]}>{[info.hasGoogle && 'Google', info.hasPassword && t('account.emailMethod')].filter(Boolean).join(', ')}</Text>
          )}
          {!info.isGuest && info.hasPassword && !info.emailVerified && (
            <>
              <Text style={[styles.strong, { color: colors.warn }]}>{t('account.unverified')}</Text>
              <TextLink label={t('account.resendVerification')} onPress={() => run(sendVerificationEmail, 'account.verificationSent')} />
            </>
          )}
          {!info.isGuest && <Text style={[styles.small, { color: colors.textDim }]}>{t('account.lastBackup', { date: lastBackupLabel })}</Text>}
        </View>

        {!ready ? <ActivityIndicator color={colors.text} style={styles.wait} /> : form ? (
          <View style={styles.actions}>
            <Heading>{formTitle}</Heading>
            {formHint && <Text style={[styles.body, { color: colors.text }]}>{formHint}</Text>}
            <TextInput
              value={fixedMail ? (info.email ?? '') : email}
              onChangeText={setEmail}
              editable={!fixedMail}
              accessibilityLabel={t('account.emailPlaceholder')}
              placeholder={t('account.emailPlaceholder')}
              placeholderTextColor={colors.textDim}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
              style={field}
            />
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder={form === 'create' || form === 'password' ? t('account.passwordPlaceholder') : t('account.currentPassword')}
              accessibilityLabel={t('account.currentPassword')}
              placeholderTextColor={colors.textDim}
              secureTextEntry
              autoCapitalize="none"
              autoComplete={form === 'signin' || form === 'delete' ? 'current-password' : 'new-password'}
              textContentType={form === 'signin' || form === 'delete' ? 'password' : 'newPassword'}
              style={field}
            />
            {form !== 'signin' && form !== 'delete' && (
              <TextInput
                value={confirm}
                onChangeText={setConfirm}
                placeholder={t('account.confirmPlaceholder')}
                accessibilityLabel={t('account.confirmPlaceholder')}
                placeholderTextColor={colors.textDim}
                secureTextEntry
                autoCapitalize="none"
                style={field}
              />
            )}
            <View style={styles.row}>
              <Button kind="soft" label={t('common.cancel')} onPress={closeForm} disabled={busy} style={styles.flex} />
              <Button
                kind={form === 'delete' ? 'danger' : 'main'}
                label={form === 'delete' ? t('common.delete') : form === 'password' ? t('account.addPasswordBtn') : form === 'create' ? t('account.createBtn') : t('account.signInBtn')}
                onPress={submitForm}
                disabled={busy}
                style={styles.flex}
              />
            </View>
            {form === 'signin' && <TextLink label={t('account.forgot')} onPress={onForgot} />}
          </View>
        ) : info.isGuest ? (
          <View style={styles.actions}>
            {googleAvailable && <Button label={t('account.continueGoogle')} onPress={() => run(continueWithGoogle, 'account.linkedToast')} disabled={busy} />}
            <Button kind={googleAvailable ? 'soft' : 'main'} label={t('account.createEmail')} onPress={() => setForm('create')} disabled={busy} />
            <Heading style={styles.gap}>{t('account.restoreSection')}</Heading>
            <Button kind="soft" label={t('account.haveAccount')} onPress={() => setForm('signin')} disabled={busy} />
          </View>
        ) : (
          <View style={styles.actions}>
            <Button label={t('account.syncNow')} onPress={onSyncNow} disabled={busy} />
            {!info.hasGoogle && googleAvailable && (
              <Button kind="soft" label={t('account.addGoogle')} onPress={() => run(continueWithGoogle, 'account.linkedToast')} disabled={busy} />
            )}
            {!info.hasPassword && (
              info.hasGoogle && info.email
                // Compte Google : même adresse, on ajoute seulement un mot de passe.
                ? <Button kind="soft" label={t('account.addPassword')} onPress={() => setForm('password')} disabled={busy} />
                : <Button kind="soft" label={t('account.addEmail')} onPress={() => { setEmail(info.email ?? ''); setForm('create'); }} disabled={busy} />
            )}
            <Button kind="soft" label={t('account.signOut')} onPress={onSignOut} disabled={busy} />
            <TextLink label={t('account.delete')} color={colors.danger} onPress={onDelete} style={styles.delete} />
          </View>
        )}

        <Text style={[styles.small, styles.privacy, { color: colors.textDim }]}>{t('account.privacy')}</Text>
      </ScrollView>

      {busy && <View style={styles.busy} pointerEvents="auto"><ActivityIndicator size="large" color="#FFFFFF" /></View>}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { paddingHorizontal: 18, paddingTop: 8, width: '100%', maxWidth: 720, alignSelf: 'center' },
  status: { borderRadius: 4, padding: 16, gap: 8 },
  statusTitle: { fontSize: 23, lineHeight: 28, fontWeight: '800' },
  strong: { fontSize: 16, lineHeight: 21, fontWeight: '700' },
  body: { fontSize: 15.5, lineHeight: 22 },
  small: { fontSize: 14, lineHeight: 19 },
  wait: { marginTop: 28 },
  actions: { marginTop: 22, gap: 10 },
  gap: { marginTop: 20 },
  row: { flexDirection: 'row', gap: 10, marginTop: 4 },
  input: { borderRadius: 4, paddingHorizontal: 14, minHeight: 50, fontSize: 16.5, fontFamily: FONT.medium },
  delete: { alignSelf: 'center', marginTop: 12 },
  privacy: { marginTop: 26 },
  busy: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
});
