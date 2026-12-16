import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { LocationField } from '@/components/LocationField';
import { Banner, Button, Card, Chip, Screen, Segmented, ToggleRow, s } from '@/components/ui';
import { api, API_URL, Prefs, User } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { confirm } from '@/lib/confirm';
import { space } from '@/lib/theme';

const ACC = ['belt', 'watch', 'bag', 'scarf', 'hat', 'jewelry'];

// Stories 8-11, 54, 60, 74-75, 90, 94, 110, 116: account and all the optional styling controls.
export default function Settings() {
  const { user, setUser, signOut } = useAuth();
  const [health, setHealth] = useState<{ ai: string; chat_model: string; embedding: string; database: string; vector_search: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api('/health').then(setHealth).catch(() => {}); }, []);
  if (!user) return null;
  const p = user.prefs;

  // Story 118: every change saves right away.
  const update = async (patch: Partial<Prefs>) => {
    setUser({ ...user, prefs: { ...p, ...patch } });
    try {
      setUser(await api<User>('/me', { method: 'PUT', body: { prefs: patch } }));
    } catch (e: any) {
      setError(e.message);
    }
  };

  return (
    <Screen title="Settings" subtitle={`${user.name} · ${user.email}`}>
      {error ? <Banner text={error} /> : null}
      <Card>
        <Text style={s.h2}>Account</Text>
        <View style={s.row}>
          <Button kind="soft" icon="person-outline" label="Edit profile and sizes" onPress={() => router.push('/profile')} />
          <Button kind="ghost" icon="log-out-outline" label="Sign out" onPress={signOut} />
        </View>
      </Card>
      <Card>
        <Text style={s.h2}>Location</Text>
        <Text style={[s.muted, { marginBottom: space(3) }]}>Used for the weather when an event has no place of its own.</Text>
        <LocationField autoSave value={{ city: user.profile.city ?? null, lat: user.profile.lat ?? null, lon: user.profile.lon ?? null }}
          onChange={async (pl) => {
            try {
              setUser(await api<User>('/me', { method: 'PUT', body: { profile: { city: pl.city, lat: pl.lat, lon: pl.lon } } }));
            } catch (e: any) {
              setError(e.message);
            }
          }} />
      </Card>
      <Card>
        <Text style={s.h2}>Styling advice</Text>
        <Text style={[s.muted, { marginBottom: space(2) }]}>These are suggestions, not rules. Turn off anything you don't want.</Text>
        <ToggleRow label="Weather" hint="Check the forecast for each event." value={p.use_weather} onChange={(v) => update({ use_weather: v })} />
        <ToggleRow label="Fabric and material tips" hint="E.g. linen in heat, no suede in rain." value={p.use_fabric} onChange={(v) => update({ use_fabric: v })} />
        <ToggleRow label="Color coordination" value={p.use_color} onChange={(v) => update({ use_color: v })} />
        <ToggleRow label="Dark colors and heat" hint="Mention that black absorbs more heat in direct sun." value={p.use_color_heat} onChange={(v) => update({ use_color_heat: v })} />
        <ToggleRow label="Fashion trends" hint="Off by default. Your own style comes first." value={p.use_trends} onChange={(v) => update({ use_trends: v })} />
        <Text style={[s.label, { marginTop: space(4) }]}>Color rules</Text>
        <Segmented value={p.color_mode} onChange={(v) => update({ color_mode: v })} options={[{ value: 'gentle', label: 'Gentle suggestion' }, { value: 'strict', label: 'Strict guide' }]} />
        <Text style={[s.label, { marginTop: space(4) }]}>What matters most</Text>
        <Segmented value={p.priority} onChange={(v) => update({ priority: v })} options={[{ value: 'comfort', label: 'Comfort' }, { value: 'balance', label: 'Balance' }, { value: 'appearance', label: 'Appearance' }]} />
      </Card>
      <Card>
        <Text style={s.h2}>Units</Text>
        <Text style={[s.label, { marginTop: space(1) }]}>Temperature</Text>
        <Segmented value={p.temp_unit} onChange={(v) => update({ temp_unit: v })} options={[{ value: 'F', label: 'Fahrenheit (°F)' }, { value: 'C', label: 'Celsius (°C)' }]} />
        <Text style={[s.label, { marginTop: space(4) }]}>Wind speed</Text>
        <Segmented value={p.speed_unit} onChange={(v) => update({ speed_unit: v })} options={[{ value: 'mph', label: 'mph' }, { value: 'kmh', label: 'km/h' }]} />
        <Text style={[s.label, { marginTop: space(4) }]}>Time</Text>
        <Segmented value={p.time_format} onChange={(v) => update({ time_format: v })} options={[{ value: '12h', label: '12-hour (6:30 PM)' }, { value: '24h', label: '24-hour (18:30)' }]} />
        <Text style={[s.label, { marginTop: space(4) }]}>Height</Text>
        <Segmented value={p.length_unit} onChange={(v) => update({ length_unit: v })} options={[{ value: 'in', label: 'Inches' }, { value: 'cm', label: 'Centimeters' }]} />
      </Card>
      <Card>
        <Text style={s.h2}>Accessories</Text>
        <ToggleRow label="Include accessories" hint="When off, FitFlow never adds or asks about them." value={p.accessories} onChange={(v) => update({ accessories: v })} />
        {p.accessories ? (
          <>
            <Text style={[s.label, { marginTop: space(3) }]}>Only suggest these (none selected = all)</Text>
            <View style={s.row}>
              {ACC.map((a) => <Chip key={a} label={a} active={p.accessory_types.includes(a)}
                onPress={() => update({ accessory_types: p.accessory_types.includes(a) ? p.accessory_types.filter((x) => x !== a) : [...p.accessory_types, a] })} />)}
            </View>
          </>
        ) : null}
      </Card>
      <Card>
        <Text style={s.h2}>Privacy</Text>
        <Text style={[s.muted, { marginBottom: space(3) }]}>
          Your photos and measurements are used only to style you. Photos are sent to Google Gemini to recognize clothing.
          {health?.ai === 'gemini' ? ' This server uses Gemini\'s free tier, where Google may use inputs to improve its products; use test photos for demos.' : ''}
        </Text>
        <Button kind="danger" icon="trash-outline" label="Delete my account and data" onPress={async () => {
          if (await confirm('Delete your account?', 'Your closet, photos, events, outfits and chats are deleted for good.', 'Delete everything')) {
            await api('/me', { method: 'DELETE' });
            signOut();
          }
        }} />
      </Card>
      <Text style={s.hint}>Server {API_URL}{health ? ` · AI: ${health.chat_model} · embeddings: ${health.embedding} · database: ${health.database} · vector search: ${health.vector_search}` : ''}</Text>
    </Screen>
  );
}
