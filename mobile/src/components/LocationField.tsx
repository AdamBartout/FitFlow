import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useState } from 'react';
import { Platform, Text, TextInput, View } from 'react-native';
import { colors, font, MIN_TAP, radius, space } from '@/lib/theme';
import { Button, s } from './ui';

export type Place = { city: string | null; lat: number | null; lon: number | null };

/** Home location for weather: the phone's location or a typed city. Used in Create profile and Settings. */
export function LocationField({ value, onChange, autoSave }: { value: Place; onChange: (p: Place) => void; autoSave?: boolean }) {
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState(value.city ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const useDevice = async () => {
    setError(null);
    setBusy(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        setError('Location is off for FitFlow. Turn it on in your phone settings, or type your city instead.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const lat = Math.round(pos.coords.latitude * 1000) / 1000; // about 100 m: enough for weather, kinder to privacy
      const lon = Math.round(pos.coords.longitude * 1000) / 1000;
      let city: string | null = null;
      if (Platform.OS !== 'web') {
        try {
          const [a] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lon });
          city = [a?.city ?? a?.subregion, a?.region].filter(Boolean).join(', ') || null;
        } catch {}
      }
      const next = { city: city ?? 'Current location', lat, lon };
      setText(next.city);
      setTyping(false);
      onChange(next);
    } catch {
      setError("Couldn't get your location. Check that location services are on, or type your city.");
    } finally {
      setBusy(false);
    }
  };

  const saveTyped = () => {
    const city = text.trim();
    if (!city) return;
    setTyping(false);
    onChange({ city, lat: null, lon: null }); // the server looks the city up
  };

  const hasPlace = !!value.city || value.lat != null;
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), minHeight: MIN_TAP, marginBottom: space(2) }}>
        <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={value.lat != null ? 'navigate' : 'location-outline'} size={18} color={colors.accentDark} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[s.body, { fontWeight: '700' }]}>{hasPlace ? value.city ?? 'Current location' : 'No location set'}</Text>
          <Text style={s.hint}>{value.lat != null ? 'From your phone · used for weather' : hasPlace ? 'Typed city · used for weather' : 'Add one to get weather-aware outfits'}</Text>
        </View>
      </View>
      {typing ? (
        <View style={{ flexDirection: 'row', gap: space(2) }}>
          <TextInput value={text} onChangeText={setText} placeholder="City, e.g. Maryville, MO" placeholderTextColor="#9aa3b0" autoFocus
            onSubmitEditing={saveTyped} returnKeyType="done" accessibilityLabel="City"
            style={{ flex: 1, minWidth: 0, minHeight: MIN_TAP, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, paddingHorizontal: space(3), fontSize: 16, color: colors.ink, backgroundColor: colors.panel }} />
          <Button small label={autoSave ? 'Save' : 'Done'} onPress={saveTyped} disabled={!text.trim()} />
        </View>
      ) : (
        <View style={s.row}>
          <Button small kind="soft" icon="navigate-outline" label="Use my current location" onPress={useDevice} busy={busy} />
          <Button small kind="ghost" icon="create-outline" label={hasPlace ? 'Type a city' : 'Type a city instead'} onPress={() => setTyping(true)} />
        </View>
      )}
      {error ? <Text style={{ color: colors.danger, fontSize: font.sm, marginTop: space(2), lineHeight: 19 }}>{error}</Text> : null}
    </View>
  );
}
