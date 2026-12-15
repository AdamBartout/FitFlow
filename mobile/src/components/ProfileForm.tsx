import { useState } from 'react';
import { Text, View } from 'react-native';
import { api, User } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { space, swatch } from '@/lib/theme';
import { cmToIn, inToCm } from '@/lib/units';
import { Banner, Button, Card, Chip, Field, ToggleRow, s } from './ui';

const STYLES = ['casual', 'smart casual', 'formal', 'sporty', 'streetwear', 'minimal', 'bold', 'modest'];
const COLORS = Object.keys(swatch);
const BRANDS = ['Zara', 'H&M', 'Nike', 'Adidas', 'Uniqlo', "Levi's"];

function toggle(list: string[], v: string) {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

// Stories 3-9, 61, 111: sizes, measurements, styles, brands, budget, colors, accessories, modesty.
export function ProfileForm({ onDone, submitLabel }: { onDone: () => void; submitLabel: string }) {
  const { user, setUser } = useAuth();
  const p = user!.profile ?? {};
  const [name, setName] = useState(user!.name);
  const [city, setCity] = useState(p.city ?? '');
  const inches = user!.prefs.length_unit === 'in';
  const [height, setHeight] = useState(p.height_cm ? String(inches ? cmToIn(p.height_cm) : p.height_cm) : '');
  const [top, setTop] = useState(p.sizes?.top ?? '');
  const [bottom, setBottom] = useState(p.sizes?.bottom ?? '');
  const [shoes, setShoes] = useState(p.sizes?.shoes ?? '');
  const [styles, setStyles] = useState<string[]>(p.styles ?? []);
  const [fav, setFav] = useState<string[]>(user!.prefs.favorite_colors ?? []);
  const [avoid, setAvoid] = useState<string[]>(user!.prefs.avoid_colors ?? []);
  const [brands, setBrands] = useState<string[]>(user!.prefs.brands ?? []);
  const [budget, setBudget] = useState(user!.prefs.budget ? String(user!.prefs.budget) : '');
  const [acc, setAcc] = useState(user!.prefs.accessories ?? true);
  const [notes, setNotes] = useState(p.notes ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const sizes: Record<string, string> = {};
      if (top) sizes.top = top;
      if (bottom) sizes.bottom = bottom;
      if (shoes) sizes.shoes = shoes;
      const u = await api<User>('/me', {
        method: 'PUT',
        body: {
          name, onboarded: true,
          profile: { city: city || null, height_cm: height ? (inches ? inToCm(Number(height)) : Number(height)) : null, sizes, styles, modesty: styles.includes('modest') ? 'modest' : null, notes: notes || null },
          prefs: { favorite_colors: fav, avoid_colors: avoid, brands, budget: budget ? Number(budget) : null, accessories: acc },
        },
      });
      setUser(u);
      onDone();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      {error ? <Banner text={error} /> : null}
      <Card>
        <Text style={s.h2}>About you</Text>
        <Field label="Name" value={name} onChangeText={setName} />
        <Field label="Home city (for weather)" value={city} onChangeText={setCity} placeholder="Chicago" />
        <Field label={inches ? 'Height (inches)' : 'Height (cm)'} value={height} onChangeText={setHeight} keyboardType="numeric" placeholder={inches ? '69' : '175'} />
        <View style={{ flexDirection: 'row', gap: space(2) }}>
          <View style={{ flex: 1 }}><Field label="Top size" value={top} onChangeText={setTop} placeholder="M" /></View>
          <View style={{ flex: 1 }}><Field label="Bottom size" value={bottom} onChangeText={setBottom} placeholder="32" /></View>
          <View style={{ flex: 1 }}><Field label="Shoe size" value={shoes} onChangeText={setShoes} placeholder="10" /></View>
        </View>
      </Card>
      <Card>
        <Text style={s.h2}>Your style</Text>
        <View style={s.row}>{STYLES.map((x) => <Chip key={x} label={x} active={styles.includes(x)} onPress={() => setStyles(toggle(styles, x))} />)}</View>
        <Text style={[s.label, { marginTop: space(4) }]}>Colors you love</Text>
        <View style={s.row}>{COLORS.map((c) => <ColorChip key={c} c={c} active={fav.includes(c)} onPress={() => { setFav(toggle(fav, c)); setAvoid(avoid.filter((x) => x !== c)); }} />)}</View>
        <Text style={[s.label, { marginTop: space(4) }]}>Colors you avoid</Text>
        <View style={s.row}>{COLORS.map((c) => <ColorChip key={c} c={c} active={avoid.includes(c)} onPress={() => { setAvoid(toggle(avoid, c)); setFav(fav.filter((x) => x !== c)); }} />)}</View>
        <View style={{ marginTop: space(3) }}>
          <Field label="Anything FitFlow should respect (culture, modesty, comfort)" value={notes} onChangeText={setNotes} multiline placeholder="e.g. no short sleeves at work, no high heels" />
        </View>
      </Card>
      <Card>
        <Text style={s.h2}>Shopping and accessories</Text>
        <Text style={s.label}>Stores you like</Text>
        <View style={s.row}>{BRANDS.map((b) => <Chip key={b} label={b} active={brands.includes(b)} onPress={() => setBrands(toggle(brands, b))} />)}</View>
        <View style={{ marginTop: space(3) }}><Field label="Budget per item (USD)" value={budget} onChangeText={setBudget} keyboardType="numeric" placeholder="60" /></View>
        <ToggleRow label="Include accessories in outfits" hint="Belts, watches, bags and jewelry. You can change this any time." value={acc} onChange={setAcc} />
      </Card>
      <Button label={submitLabel} onPress={save} busy={busy} disabled={!name.trim()} />
    </View>
  );
}

function ColorChip({ c, active, onPress }: { c: string; active: boolean; onPress: () => void }) {
  return <Chip label={c} dot={c} active={active} onPress={onPress} />;
}
