import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Banner, Button, Card, Field, Segmented, s } from '@/components/ui';
import { API_URL } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors, font, space } from '@/lib/theme';

// Stories 1-2: create an account, sign in.
export default function SignIn() {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (mode === 'up' && password.length < 8) return setError('Use at least 8 characters for your password.');
    setBusy(true);
    try {
      if (mode === 'in') await signIn(email.trim(), password);
      else await signUp(name.trim(), email.trim(), password);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={s.safe}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: space(5), maxWidth: 460, width: '100%', alignSelf: 'center', flexGrow: 1, justifyContent: 'center' }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: space(6) }}>
            <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontSize: 20 }}>✦</Text>
            </View>
            <Text style={{ fontSize: 26, fontWeight: '800', color: colors.ink, letterSpacing: -0.8 }}>FitFlow</Text>
          </View>
          <Text style={[s.title, { marginBottom: 6 }]}>{mode === 'in' ? 'Welcome back' : 'Create your account'}</Text>
          <Text style={[s.muted, { marginBottom: space(5), fontSize: font.md }]}>Outfits from the clothes you already own.</Text>
          <Card>
            <View style={{ marginBottom: space(4) }}>
              <Segmented value={mode} onChange={(m) => { setMode(m); setError(null); }} options={[{ value: 'in', label: 'Sign in' }, { value: 'up', label: 'Create account' }]} />
            </View>
            {error ? <Banner text={error} /> : null}
            {mode === 'up' ? <Field label="First name" value={name} onChangeText={setName} autoComplete="given-name" placeholder="Alex" /> : null}
            <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" placeholder="you@example.com" />
            <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
              placeholder={mode === 'up' ? 'At least 8 characters' : 'Your password'} onSubmitEditing={submit} />
            <Button label={mode === 'in' ? 'Sign in' : 'Create account'} onPress={submit} busy={busy} disabled={!email || !password || (mode === 'up' && !name)} />
          </Card>
          <Text style={[s.hint, { textAlign: 'center' }]}>Demo account: demo@fitflow.app / fitflow-demo{'\n'}Server: {API_URL}</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
