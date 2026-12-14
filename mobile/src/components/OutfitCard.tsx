import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { Missing, Outfit } from '@/lib/api';
import { colors, font, space } from '@/lib/theme';
import { Button, Card, ItemThumb, s } from './ui';

// Stories 17, 47, 48, 52, 63, 69, 91: pictures of each item, why it works, warnings, with/without accessories.
export function OutfitCard({ outfit, onSave, saved }: { outfit: Outfit; onSave?: () => void; saved?: boolean }) {
  const [withAcc, setWithAcc] = useState(true);
  const shown = withAcc ? [...outfit.items, ...outfit.accessories] : outfit.items;
  return (
    <Card style={{ borderColor: '#d5efe9' }}>
      <View style={[s.row, { justifyContent: 'space-between', marginBottom: space(3) }]}>
        <Text style={{ fontSize: font.md, fontWeight: '800', color: colors.ink }}>{outfit.name}</Text>
        <Text style={{ fontSize: font.xs, color: colors.accentDark, fontWeight: '700' }}>
          <Ionicons name="checkmark-circle" size={13} /> All from your closet
        </Text>
      </View>
      <View style={[s.row, { gap: space(3), alignItems: 'flex-start' }]}>
        {shown.map((it) => <ItemThumb key={it.id} item={it} size={84} badge={it.category} />)}
      </View>
      {outfit.why.length ? (
        <View style={{ marginTop: space(3), gap: 4 }}>
          {outfit.why.slice(0, 4).map((w, i) => <Text key={i} style={s.muted}>• {w}</Text>)}
        </View>
      ) : null}
      {outfit.warnings.length ? (
        <View style={{ marginTop: space(3), backgroundColor: colors.warnSoft, borderRadius: 10, padding: space(3), gap: 4 }}>
          {outfit.warnings.map((w, i) => <Text key={i} style={{ color: colors.warn, fontSize: font.sm, lineHeight: 19 }}>⚠ {w}</Text>)}
        </View>
      ) : null}
      <View style={[s.row, { marginTop: space(3) }]}>
        {onSave ? <Button small kind={saved ? 'ghost' : 'soft'} icon={saved ? 'heart' : 'heart-outline'} label={saved ? 'Saved' : 'Save outfit'} onPress={onSave} disabled={saved} /> : null}
        {outfit.accessories.length ? <Button small kind="ghost" label={withAcc ? 'Hide accessories' : 'Show accessories'} onPress={() => setWithAcc(!withAcc)} /> : null}
      </View>
    </Card>
  );
}

// Stories 76-78, 84: say what is missing, then where to look.
export function MissingCard({ missing }: { missing: Missing[] }) {
  if (!missing.length) return null;
  return (
    <Card>
      <Text style={s.h2}>Missing from your closet</Text>
      {missing.map((m) => (
        <View key={m.slot} style={{ marginBottom: space(3) }}>
          <Text style={s.body}>{m.suggestion} <Text style={s.muted}>({m.slot})</Text></Text>
          <View style={[s.row, { marginTop: 6 }]}>
            {m.shop_links.map((l) => <Button key={l.store} small kind="ghost" icon="open-outline" label={l.store} onPress={() => Linking.openURL(l.url)} />)}
          </View>
        </View>
      ))}
    </Card>
  );
}
