import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Text, View } from 'react-native';
import { Banner, Button, Card, Chip, Field, ItemThumb, Screen, Segmented, ToggleRow, s } from '@/components/ui';
import { api, imageUrl, Item } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { colors, radius, space, swatch } from '@/lib/theme';

const CATS = ['top', 'bottom', 'dress', 'outerwear', 'shoes', 'accessory'];
const MATERIALS = ['cotton', 'linen', 'wool', 'denim', 'leather', 'suede', 'polyester', 'knit', 'silk', 'synthetic'];
type Status = 'clean' | 'dirty' | 'laundry' | 'unavailable';

// Stories 36-40, 58, 115: correct the AI, notes, favorite, laundry status, color pairings, remove.
export default function ItemDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [item, setItem] = useState<Item | null>(null);
  const [pairs, setPairs] = useState<{ explanation: string; owned_matches: Item[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Item>(`/closet/${id}`).then(setItem).catch((e) => setError(e.message));
    api(`/closet/${id}/pairs`).then(setPairs).catch(() => {});
  }, [id]);

  const set = (patch: Partial<Item>) => setItem((i) => (i ? { ...i, ...patch } : i));
  const save = async () => {
    if (!item) return;
    setBusy(true);
    setError(null);
    try {
      const { name, category, type, color, material, brand, size, notes, favorite, status, waterproof } = item;
      await api(`/closet/${id}`, { method: 'PATCH', body: { name, category, type, color, material: material || undefined, brand, size, notes, favorite, status, waterproof } });
      router.back();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (archive: boolean) => {
    if (!(await confirm(archive ? 'Archive this item?' : 'Delete this item?', archive ? 'It leaves your closet and outfits but you can restore it later.' : 'The photo and details are deleted for good.', archive ? 'Archive' : 'Delete'))) return;
    if (archive) await api(`/closet/${id}`, { method: 'PATCH', body: { status: 'archived' } });
    else await api(`/closet/${id}`, { method: 'DELETE' });
    router.back();
  };

  if (!item) return <Screen title="Item">{error ? <Banner text={error} /> : <ActivityIndicator color={colors.accent} />}</Screen>;
  return (
    <Screen title="Item details" right={<Button small kind="ghost" label="Close" onPress={() => router.back()} />}>
      {error ? <Banner text={error} /> : null}
      <View style={{ flexDirection: 'row', gap: space(4), flexWrap: 'wrap', marginBottom: space(3) }}>
        {item.image_url ? <Image source={{ uri: imageUrl(item.image_url) }} style={{ width: 160, height: 160, borderRadius: radius.lg, backgroundColor: '#eef1f5' }} /> : null}
        <View style={{ flex: 1, minWidth: 200 }}>
          <Text style={s.h2}>{item.name}</Text>
          <Text style={s.muted}>{item.ai === 'offline' ? 'Colors detected from the photo. Add the type and material below.' : item.ai === 'demo' ? 'Demo item.' : `Tagged by ${item.ai}. Check anything that looks wrong.`}</Text>
          {item.material_confidence && item.material_confidence !== 'confirmed' && item.material ? (
            <Banner kind="warn" text={`Material "${item.material}" is an estimate (${item.material_confidence} confidence). Pick the right one below to confirm.`} />
          ) : null}
        </View>
      </View>
      <Card>
        <Field label="Name" value={item.name} onChangeText={(v) => set({ name: v })} />
        <Text style={s.label}>Category</Text>
        <View style={[s.row, { marginBottom: space(3) }]}>{CATS.map((c) => <Chip key={c} label={c} active={item.category === c} onPress={() => set({ category: c })} />)}</View>
        <Field label="Type (e.g. jeans, loafers, blazer)" value={item.type ?? ''} onChangeText={(v) => set({ type: v })} />
        <Text style={s.label}>Main color</Text>
        <View style={[s.row, { marginBottom: space(3) }]}>{Object.keys(swatch).map((c) => <Chip key={c} label={c} dot={c} active={item.color === c} onPress={() => set({ color: c })} />)}</View>
        <Text style={s.label}>Material</Text>
        <View style={[s.row, { marginBottom: space(3) }]}>{MATERIALS.map((m) => <Chip key={m} label={m} active={item.material === m} onPress={() => set({ material: m })} />)}</View>
        <View style={{ flexDirection: 'row', gap: space(2) }}>
          <View style={{ flex: 1 }}><Field label="Brand" value={item.brand ?? ''} onChangeText={(v) => set({ brand: v })} /></View>
          <View style={{ flex: 1 }}><Field label="Size" value={item.size ?? ''} onChangeText={(v) => set({ size: v })} /></View>
        </View>
        <Field label="Notes (tight, delicate, special occasions only…)" value={item.notes ?? ''} onChangeText={(v) => set({ notes: v })} multiline />
        <ToggleRow label="Favorite" hint="FitFlow uses favorites more often." value={!!item.favorite} onChange={(v) => set({ favorite: v })} />
        <ToggleRow label="Waterproof" hint="Used for rain advice." value={!!item.waterproof} onChange={(v) => set({ waterproof: v })} />
        <Text style={[s.label, { marginTop: space(3) }]}>Ready to wear?</Text>
        <Segmented<Status> value={(item.status as Status) ?? 'clean'} onChange={(v) => set({ status: v })}
          options={[{ value: 'clean', label: 'Clean' }, { value: 'dirty', label: 'Dirty' }, { value: 'laundry', label: 'Laundry' }, { value: 'unavailable', label: 'Away' }]} />
      </Card>
      {pairs ? (
        <Card>
          <Text style={s.h2}>Goes well with</Text>
          <Text style={[s.muted, { marginBottom: space(3) }]}>{pairs.explanation}</Text>
          <View style={[s.row, { gap: space(3) }]}>{pairs.owned_matches.slice(0, 6).map((m) => <ItemThumb key={m.id} item={m} size={72} />)}</View>
        </Card>
      ) : null}
      <View style={[s.row, { marginBottom: space(4) }]}>
        <Button label="Save" onPress={save} busy={busy} />
        <Button kind="ghost" label="Archive" onPress={() => remove(true)} />
        <Button kind="danger" label="Delete" onPress={() => remove(false)} />
      </View>
    </Screen>
  );
}
