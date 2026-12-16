import { useState } from 'react';
import { Text, View } from 'react-native';
import { api, User } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { space, swatch } from '@/lib/theme';
import { cmToFtIn, ftInToCm, prefersImperial } from '@/lib/units';
import { LocationField, Place } from './LocationField';
import { Banner, Button, Card, Chip, Field, LabelRow, ToggleRow, UnitInput, UnitToggle, s } from './ui';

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
  const [place, setPlace] = useState<Place>({ city: p.city ?? null, lat: p.lat ?? null, lon: p.lon ?? null });
  // New accounts in the US start in feet and US shoe sizes; anyone can switch with the small toggles.
  const firstTime = !user!.onboarded;
  const [hUnit, setHUnit] = useState<'in' | 'cm'>(firstTime && prefersImperial() ? 'in' : user!.prefs.length_unit === 'in' ? 'in' : 'cm');
  const [ft0, in0] = p.height_cm ? cmToFtIn(p.height_cm) : [0, 0];
  const [feet, setFeet] = useState(p.height_cm ? String(ft0) : '');
  const [inches, setInches] = useState(p.height_cm ? String(in0) : '');
  const [cm, setCm] = useState(p.height_cm ? String(Math.round(p.height_cm)) : '');
  const [top, setTop] = useState(p.sizes?.top ?? '');
  const [bottom, setBottom] = useState(p.sizes?.bottom ?? '');
  const [shoes, setShoes] = useState(p.sizes?.shoes ?? '');
  const [shoeSystem, setShoeSystem] = useState<'US' | 'EU' | 'UK'>((p.sizes?.shoe_system as 'US' | 'EU' | 'UK') ?? (firstTime && !prefersImperial() ? 'EU' : 'US'));

  // Switching units converts what's already typed instead of clearing it.
  const switchHeight = (u: 'in' | 'cm') => {
    if (u === hUnit) return;
    if (u === 'cm' && (feet || inches)) setCm(String(Math.round(ftInToCm(Number(feet) || 0, Number(inches) || 0))));
    if (u === 'in' && cm) { const [f, i] = cmToFtIn(Number(cm)); setFeet(String(f)); setInches(String(i)); }
    setHUnit(u);
  };
  const heightCm = (): number | null => {
    if (hUnit === 'cm') return cm ? Number(cm) : null;
    if (!feet && !inches) return null;
    return ftInToCm(Number(feet) || 0, Number(inches) || 0);
  };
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
      const h = heightCm();
      if (h !== null && (isNaN(h) || h < 90 || h > 250)) {
        setError(hUnit === 'in' ? 'Check your height, e.g. 5 ft 10 in.' : 'Check your height, e.g. 178 cm.');
        return;
      }
      const sizes: Record<string, string> = {};
      if (top) sizes.top = top;
      if (bottom) sizes.bottom = bottom;
      if (shoes) { sizes.shoes = shoes; sizes.shoe_system = shoeSystem; }
      const u = await api<User>('/me', {
        method: 'PUT',
        body: {
          name, onboarded: true,
          profile: { city: place.city, lat: place.lat, lon: place.lon, height_cm: heightCm(), sizes, styles, modesty: styles.includes('modest') ? 'modest' : null, notes: notes || null },
          prefs: { favorite_colors: fav, avoid_colors: avoid, brands, budget: budget ? Number(budget) : null, accessories: acc, length_unit: hUnit,
                   ...(firstTime && prefersImperial() ? { temp_unit: 'F', speed_unit: 'mph', time_format: '12h' } : {}) },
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
        <View style={{ marginBottom: space(3) }}>
          <LabelRow label="Height" right={<UnitToggle label="Height units" value={hUnit} onChange={switchHeight} options={[{ value: 'in', label: 'ft / in' }, { value: 'cm', label: 'cm' }]} />} />
          {hUnit === 'in' ? (
            <View style={{ flexDirection: 'row', gap: space(2) }}>
              <View style={{ flex: 1 }}><UnitInput unit="ft" value={feet} onChangeText={setFeet} placeholder="5" keyboardType="number-pad" maxLength={1} accessibilityLabel="Height, feet" /></View>
              <View style={{ flex: 1 }}><UnitInput unit="in" value={inches} onChangeText={setInches} placeholder="10" keyboardType="number-pad" maxLength={2} accessibilityLabel="Height, inches" /></View>
            </View>
          ) : (
            <UnitInput unit="cm" value={cm} onChangeText={setCm} placeholder="178" keyboardType="number-pad" maxLength={3} accessibilityLabel="Height, centimeters" />
          )}
        </View>
        <View style={{ flexDirection: 'row', gap: space(2) }}>
          <View style={{ flex: 1 }}><Field label="Top size" value={top} onChangeText={setTop} placeholder="M" /></View>
          <View style={{ flex: 1 }}><Field label="Bottom size" value={bottom} onChangeText={setBottom} placeholder="32" /></View>
        </View>
        <View>
          <LabelRow label="Shoe size" right={<UnitToggle label="Shoe size system" value={shoeSystem} onChange={setShoeSystem} options={[{ value: 'US', label: 'US' }, { value: 'EU', label: 'EU' }, { value: 'UK', label: 'UK' }]} />} />
          <UnitInput unit={shoeSystem} value={shoes} onChangeText={setShoes} placeholder={shoeSystem === 'EU' ? '43' : shoeSystem === 'UK' ? '9' : '10'} maxLength={4} accessibilityLabel={`Shoe size, ${shoeSystem}`} />
        </View>
      </Card>
      <Card>
        <Text style={s.h2}>Location</Text>
        <Text style={[s.muted, { marginBottom: space(3) }]}>Used only for the weather, so outfits fit the forecast. Change it any time in Settings.</Text>
        <LocationField value={place} onChange={setPlace} />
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
