import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Banner, Button, Card, Empty, ItemThumb, Screen, s } from '@/components/ui';
import { api, Item } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { colors, space } from '@/lib/theme';

type Saved = { id: string; name: string; rating?: number | null; worn_at?: string | null; created_at: string; items: Item[]; accessories: Item[]; why: string[] };

// Stories 96-104: saved outfits, rate, mark worn, delete.
export default function History() {
  const [outfits, setOutfits] = useState<Saved[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api<Saved[]>('/outfits').then(setOutfits).catch((e) => { setError(e.message); setOutfits([]); });
  }, []);
  useFocusEffect(load);

  const patch = async (id: string, body: object) => {
    try {
      const o = await api<Saved>(`/outfits/${id}`, { method: 'PATCH', body });
      setOutfits((list) => list?.map((x) => (x.id === id ? o : x)) ?? null);
    } catch (e: any) {
      setError(e.message);
    }
  };

  return (
    <Screen title="Outfit history" subtitle="Saved looks, what you wore, and how you rated them.">
      {error ? <Banner text={error} /> : null}
      {outfits === null ? <ActivityIndicator color={colors.accent} /> : outfits.length === 0 ? (
        <Empty icon="heart-outline" title="No saved outfits yet" text="Tap “Save outfit” on any suggestion in Chat and it will show up here." />
      ) : outfits.map((o) => (
        <Card key={o.id}>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Text style={[s.body, { fontWeight: '800' }]}>{o.name}</Text>
            <Text style={s.hint}>{o.worn_at ? `Worn ${new Date(o.worn_at).toLocaleDateString()}` : `Saved ${new Date(o.created_at).toLocaleDateString()}`}</Text>
          </View>
          <View style={[s.row, { gap: space(3), marginVertical: space(3), alignItems: 'flex-start' }]}>
            {[...o.items, ...o.accessories].map((it) => <ItemThumb key={it.id} item={it} size={72} />)}
          </View>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <View style={s.row} accessibilityLabel={`Rating ${o.rating ?? 0} of 5`}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Pressable key={n} onPress={() => patch(o.id, { rating: n })} accessibilityRole="button" accessibilityLabel={`Rate ${n}`}
                  style={{ width: 36, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={(o.rating ?? 0) >= n ? 'star' : 'star-outline'} size={22} color={(o.rating ?? 0) >= n ? '#e3a008' : colors.muted} />
                </Pressable>
              ))}
            </View>
            <View style={s.row}>
              <Button small kind="soft" icon="checkmark" label="Wore it today" onPress={() => patch(o.id, { worn: true })} />
              <Button small kind="ghost" label="Delete" onPress={async () => {
                if (await confirm('Delete outfit?', o.name)) { await api(`/outfits/${o.id}`, { method: 'DELETE' }); load(); }
              }} />
            </View>
          </View>
        </Card>
      ))}
    </Screen>
  );
}
