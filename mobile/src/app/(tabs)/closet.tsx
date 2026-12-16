import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Platform, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Banner, Button, Chip, Empty, ItemThumb, Screen, s } from '@/components/ui';
import { api, Item, uploadPhoto } from '@/lib/api';
import { colors, font, MIN_TAP, radius, space } from '@/lib/theme';

const CATS = [{ v: '', l: 'All' }, { v: 'top', l: 'Tops' }, { v: 'bottom', l: 'Bottoms' }, { v: 'dress', l: 'Dresses' },
  { v: 'outerwear', l: 'Outerwear' }, { v: 'shoes', l: 'Shoes' }, { v: 'accessory', l: 'Accessories' }];
const HINTS = ['t-shirt', 'shirt', 'sweater', 'jeans', 'trousers', 'skirt', 'dress', 'jacket', 'sneakers', 'boots', 'bag', 'watch'];

// Demo step 2 (user uploads) + 3 (Gemini tags them), stories 30-41.
export default function Closet() {
  const { width } = useWindowDimensions();
  const [items, setItems] = useState<Item[] | null>(null);
  const [cat, setCat] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'' | 'laundry'>('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [last, setLast] = useState<Item | null>(null);

  const load = useCallback(async (c = cat, query = q, st = status) => {
    setError(null);
    const p = new URLSearchParams();
    if (c) p.set('category', c);
    if (query.trim()) p.set('q', query.trim());
    if (st) p.set('status', st);
    try {
      setItems(await api<Item[]>(`/closet?${p.toString()}`));
    } catch (e: any) {
      setError(e.message);
      setItems([]);
    }
  }, [cat, q, status]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const add = async (camera: boolean) => {
    setError(null);
    if (camera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return setError('FitFlow needs camera access to photograph clothes. You can allow it in Settings, or pick a photo instead.');
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8 };
    const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (r.canceled || !r.assets?.length) return;
    setBusy(true);
    try {
      const item = await uploadPhoto(r.assets[0], hint ?? undefined);
      setLast(item);
      load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const cols = width >= 1100 ? 6 : width >= 700 ? 4 : 3;
  const contentWidth = Math.min(width, 980) - space(8) - (width >= 900 ? 100 : 0);
  const size = Math.floor((contentWidth - (cols - 1) * space(3)) / cols);

  return (
    <Screen title="Closet" subtitle={items ? `${items.length} item${items.length === 1 ? '' : 's'}` : undefined}>
      {error ? <Banner text={error} /> : null}
      <View style={{ backgroundColor: colors.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: space(4), marginBottom: space(4) }}>
        <Text style={[s.body, { fontWeight: '700' }]}>Add clothing</Text>
        <Text style={[s.muted, { marginBottom: space(3) }]}>Photograph one item on a plain background. FitFlow's AI fills in the type, colors and likely material; you can correct anything.</Text>
        <Text style={s.label}>What is it? (optional, helps the AI)</Text>
        <View style={[s.row, { marginBottom: space(3) }]}>{HINTS.map((h) => <Chip key={h} label={h} active={hint === h} onPress={() => setHint(hint === h ? null : h)} />)}</View>
        <View style={s.row}>
          {Platform.OS !== 'web' ? <Button icon="camera" label="Take photo" onPress={() => add(true)} busy={busy} /> : null}
          <Button kind={Platform.OS === 'web' ? 'primary' : 'soft'} icon="images-outline" label={Platform.OS === 'web' ? 'Upload photo' : 'From library'} onPress={() => add(false)} busy={busy} />
        </View>
        {last ? (
          <View style={[s.row, { marginTop: space(3), backgroundColor: colors.accentSoft, borderRadius: radius.sm, padding: space(3) }]}>
            <ItemThumb item={last} size={56} />
            <View style={{ flex: 1, minWidth: 160 }}>
              <Text style={s.body}>Added <Text style={{ fontWeight: '700' }}>{last.name}</Text></Text>
              <Text style={s.muted}>{last.category} · {last.color}{last.material ? ` · ${last.material} (${last.material_confidence})` : ' · material unknown'}</Text>
              <View style={{ alignSelf: 'flex-start', marginTop: 4, marginLeft: -12 }}>
                <Button small kind="ghost" label="Check details" onPress={() => router.push(`/item/${last.id}`)} />
              </View>
            </View>
          </View>
        ) : null}
      </View>

      <View style={{ flexDirection: 'row', gap: space(2), marginBottom: space(3) }}>
        <TextInput value={q} onChangeText={setQ} onSubmitEditing={() => load()} returnKeyType="search" placeholder="Search: 'warm and waterproof', 'navy'…"
          placeholderTextColor="#9aa3b0" accessibilityLabel="Search closet"
          style={{ flex: 1, minWidth: 0, minHeight: MIN_TAP, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, paddingHorizontal: space(3), fontSize: 16, backgroundColor: colors.panel, color: colors.ink }} />
        <Button kind="soft" icon="search" label="Search" onPress={() => load()} />
      </View>
      <View style={[s.row, { marginBottom: space(4) }]}>
        {CATS.map((c) => <Chip key={c.v} label={c.l} active={cat === c.v} onPress={() => { setCat(c.v); load(c.v); }} />)}
        <Chip label="In laundry" icon="water-outline" active={status === 'laundry'} onPress={() => { const n = status ? '' : 'laundry'; setStatus(n); load(cat, q, n); }} />
      </View>
      {items === null ? <ActivityIndicator color={colors.accent} /> : items.length === 0 ? (
        <Empty icon="shirt-outline" title={q || cat || status ? 'No matches' : 'Your closet is empty'} text={q || cat || status ? 'Try another search or filter.' : 'Add a few tops, bottoms and shoes to get your first outfits.'} />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(3) }}>
          {items.map((it) => <ItemThumb key={it.id} item={it} size={size} onPress={() => router.push(`/item/${it.id}`)} badge={it.match !== undefined ? `match ${Math.round(it.match * 100)}%` : undefined} />)}
        </View>
      )}
      <Text style={[s.hint, { marginTop: space(4), fontSize: font.xs }]}>Items marked dirty, in laundry or unavailable are skipped in outfits until you mark them clean.</Text>
    </Screen>
  );
}
