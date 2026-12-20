import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, ActivityIndicator,
  KeyboardAvoidingView, Platform, StatusBar,
} from 'react-native';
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

import AppIcon, { IconBadge, type IconName } from '../components/AppIcon';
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
    dialog.show({ icon: 'alert-circle', title: t('account.errorTitle'), message: t(`account.errors.${code}`) });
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
        dialog.show({ icon: 'alert-circle', title: t('account.errorTitle'), message: t('account.passwordMismatch') });
        return;
      }
      run(async () => {
        const result = await addPasswordToAccount(password);
        closeForm();
        if (result === 'email-sent') {
          dialog.show({
            icon: 'mail-unread-outline',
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
        dialog.show({ icon: 'alert-circle', title: t('account.errorTitle'), message: t('account.passwordMismatch') });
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
      icon: 'log-out',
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
      icon: 'trash', title: t('account.delete'), message: t('account.deleteBody'),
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

  const Btn = ({ label, onPress, kind = 'primary', icon }: {
    label: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'danger'; icon?: IconName;
  }) => (
    <TouchableOpacity
      style={[
        styles.btn,
        kind === 'primary' && { backgroundColor: colors.primaryFill, borderColor: colors.primary },
        kind === 'secondary' && { backgroundColor: colors.surface, borderColor: colors.border },
        kind === 'danger' && { backgroundColor: colors.surface, borderColor: '#C5391E' },
      ]}
      onPress={onPress}
      disabled={busy}
      activeOpacity={0.8}
      accessibilityRole="button"
    >
      <View style={styles.btnRow}>
        {icon ? (
          <AppIcon
            name={icon}
            size={18}
            color={kind === 'primary' ? '#fff' : kind === 'danger' ? colors.danger : colors.primary}
          />
        ) : null}
        <Text style={[
          styles.btnTxt,
          { color: kind === 'primary' ? '#fff' : kind === 'danger' ? colors.danger : colors.text },
        ]}>
          {label}
        </Text>
      </View>
    </TouchableOpacity>
  );

  return (
    <KeyboardAvoidingView style={[styles.safe, { backgroundColor: colors.background }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar barStyle="light-content" backgroundColor={colors.primaryFill} />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">

        <View style={[styles.statusCard, { backgroundColor: colors.surface, borderColor: info.isGuest ? colors.border : colors.primary }]}>
          <IconBadge
            name={info.isGuest ? 'phone-portrait-outline' : 'cloud-done-outline'}
            color={colors.primary}
            size={60}
            style={styles.statusIcon}
          />
          <Text style={[styles.statusTitle, { color: colors.text }]}>
            {info.isGuest ? t('account.guestTitle') : t('account.linkedTitle')}
          </Text>
          {!info.isGuest && info.email ? (
            <Text style={[styles.statusEmail, { color: colors.primary }]}>{info.email}</Text>
          ) : null}
          <Text style={[styles.statusDesc, { color: colors.textDim }]}>
            {info.isGuest ? t('account.guestDesc') : t('account.linkedDesc')}
          </Text>
          {!info.isGuest && (
            <View style={styles.chips}>
              {info.hasGoogle && <Text style={[styles.chip, { borderColor: colors.border, color: colors.text }]}>Google</Text>}
              {info.hasPassword && <Text style={[styles.chip, { borderColor: colors.border, color: colors.text }]}>{t('account.emailMethod')}</Text>}
            </View>
          )}
          {!info.isGuest && info.hasPassword && !info.emailVerified && (
            <View style={styles.verifyBox}>
              <Text style={[styles.verifyTxt, { color: colors.warn }]}>{t('account.unverified')}</Text>
              <TouchableOpacity
                onPress={() => run(sendVerificationEmail, 'account.verificationSent')}
                accessibilityRole="button"
                hitSlop={8}
              >
                <Text style={[styles.verifyLink, { color: colors.primary }]}>{t('account.resendVerification')}</Text>
              </TouchableOpacity>
            </View>
          )}
          {!info.isGuest && (
            <Text style={[styles.lastBackup, { color: colors.textDim }]}>
              {t('account.lastBackup', { date: lastBackupLabel })}
            </Text>
          )}
        </View>

        {!ready ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} />
        ) : form ? (
          <View style={[styles.formCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.formTitle, { color: colors.text }]}>
              {form === 'delete'
                ? t('account.delete')
                : form === 'password'
                ? t('account.addPassword')
                : form === 'create' ? (info.isGuest ? t('account.createEmail') : t('account.addEmail')) : t('account.haveAccount')}
            </Text>
            {form === 'password' && (
              <Text style={[styles.formHint, { color: colors.textDim }]}>
                {t('account.addPasswordHint', { email: info.email ?? '' })}
              </Text>
            )}
            {form === 'delete' && (
              <Text style={[styles.formHint, { color: colors.textDim }]}>{t('account.deletePasswordHint')}</Text>
            )}
            {form === 'signin' && info.isGuest && (
              <Text style={[styles.formHint, { color: colors.textDim }]}>{t('account.mergeHint')}</Text>
            )}
            <TextInput
              value={form === 'password' || form === 'delete' ? (info.email ?? '') : email}
              onChangeText={setEmail}
              editable={form !== 'password' && form !== 'delete'}
              accessibilityLabel={t('account.emailPlaceholder')}
              placeholder={t('account.emailPlaceholder')}
              placeholderTextColor={colors.textDim}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
              style={[
                styles.input,
                { color: colors.text, borderColor: colors.border, backgroundColor: colors.background },
                (form === 'password' || form === 'delete') && { opacity: 0.7 },
              ]}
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
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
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
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
              />
            )}
            <View style={styles.formBtns}>
              <View style={styles.flex}><Btn label={t('common.cancel')} kind="secondary" onPress={closeForm} /></View>
              <View style={styles.flex}>
                <Btn
                  kind={form === 'delete' ? 'danger' : 'primary'}
                  label={form === 'delete' ? t('common.delete') : form === 'password' ? t('account.addPasswordBtn') : form === 'create' ? t('account.createBtn') : t('account.signInBtn')}
                  onPress={submitForm}
                />
              </View>
            </View>
            {form === 'signin' && (
              <TouchableOpacity onPress={onForgot} style={styles.link} accessibilityRole="button">
                <Text style={{ color: colors.primary, fontWeight: '600' }}>{t('account.forgot')}</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : info.isGuest ? (
          <View style={styles.actions}>
            <Text style={[styles.sectionLabel, { color: colors.textDim }]}>{t('account.saveSection').toUpperCase()}</Text>
            {googleAvailable && <Btn icon="logo-google" label={t('account.continueGoogle')} onPress={() => run(continueWithGoogle, 'account.linkedToast')} />}
            <Btn icon="mail-outline" label={t('account.createEmail')} kind={googleAvailable ? 'secondary' : 'primary'} onPress={() => setForm('create')} />
            <Text style={[styles.note, { color: colors.textDim }]}>{t('account.keepProgressNote')}</Text>

            <Text style={[styles.sectionLabel, { color: colors.textDim, marginTop: 18 }]}>{t('account.restoreSection').toUpperCase()}</Text>
            <Btn icon="key-outline" label={t('account.haveAccount')} kind="secondary" onPress={() => setForm('signin')} />
            <Text style={[styles.note, { color: colors.textDim }]}>{t('account.mergeHint')}</Text>
          </View>
        ) : (
          <View style={styles.actions}>
            <Btn icon="sync-outline" label={t('account.syncNow')} onPress={onSyncNow} />
            {!info.hasGoogle && googleAvailable && (
              <Btn icon="logo-google" label={t('account.addGoogle')} kind="secondary" onPress={() => run(continueWithGoogle, 'account.linkedToast')} />
            )}
            {!info.hasPassword && (
              info.hasGoogle && info.email
                // Compte Google : même adresse, on ajoute seulement un mot de passe.
                ? <Btn icon="key-outline" label={t('account.addPassword')} kind="secondary" onPress={() => setForm('password')} />
                : <Btn icon="mail-outline" label={t('account.addEmail')} kind="secondary" onPress={() => { setEmail(info.email ?? ''); setForm('create'); }} />
            )}
            <Btn icon="log-out-outline" label={t('account.signOut')} kind="secondary" onPress={onSignOut} />
            <Btn icon="trash-outline" label={t('account.delete')} kind="danger" onPress={onDelete} />
          </View>
        )}

        <Text style={[styles.privacy, { color: colors.textDim }]}>{t('account.privacy')}</Text>
      </ScrollView>

      {busy && (
        <View style={styles.busy} pointerEvents="auto">
          <ActivityIndicator size="large" color="#fff" />
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 48 },
  statusCard: { borderRadius: 16, borderWidth: 1.5, padding: 18, alignItems: 'center' },
  statusIcon: { marginBottom: 8 },
  statusTitle: { fontSize: 19, fontWeight: '800', textAlign: 'center' },
  statusEmail: { fontSize: 14, fontWeight: '700', marginTop: 4 },
  statusDesc: { fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 8 },
  chips: { flexDirection: 'row', gap: 8, marginTop: 10 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, fontSize: 12, fontWeight: '600' },
  lastBackup: { fontSize: 12, marginTop: 10 },
  verifyBox: { alignItems: 'center', marginTop: 10, gap: 4 },
  verifyTxt: { fontSize: 12, fontWeight: '600', textAlign: 'center' },
  verifyLink: { fontSize: 13, fontWeight: '700', textAlign: 'center' },
  actions: { marginTop: 20, gap: 10 },
  sectionLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8 },
  note: { fontSize: 12, lineHeight: 17 },
  btn: { borderRadius: 12, borderWidth: 1.5, paddingVertical: 14, paddingHorizontal: 16, alignItems: 'center' },
  btnTxt: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  btnRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  formCard: { marginTop: 20, borderRadius: 16, borderWidth: 1, padding: 16, gap: 10 },
  formTitle: { fontSize: 17, fontWeight: '800' },
  formHint: { fontSize: 12, lineHeight: 17 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, fontSize: 16 },
  formBtns: { flexDirection: 'row', gap: 10, marginTop: 4 },
  link: { alignSelf: 'center', paddingVertical: 6 },
  privacy: { fontSize: 11, lineHeight: 16, textAlign: 'center', marginTop: 24 },
  busy: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' },
});
