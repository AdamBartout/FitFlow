import { Ionicons } from '@expo/vector-icons';
import { ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { imageUrl, Item } from '@/lib/api';
import { colors, font, MIN_TAP, radius, space, swatch } from '@/lib/theme';

export function Screen({ title, subtitle, right, children, scroll = true }: { title: string; subtitle?: string; right?: ReactNode; children: ReactNode; scroll?: boolean }) {
  const header = (
    <View style={s.header}>
      <View style={{ flex: 1 }}>
        <Text style={s.title} accessibilityRole="header">{title}</Text>
        {subtitle ? <Text style={s.subtitle}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      {scroll ? (
        <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
          {header}
          {children}
        </ScrollView>
      ) : (
        <View style={[s.content, { flex: 1 }]}>
          {header}
          {children}
        </View>
      )}
    </SafeAreaView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Button({ label, onPress, kind = 'primary', icon, busy, disabled, small }: {
  label: string; onPress: () => void; kind?: 'primary' | 'soft' | 'ghost' | 'danger'; icon?: keyof typeof Ionicons.glyphMap; busy?: boolean; disabled?: boolean; small?: boolean;
}) {
  const bg = { primary: colors.accent, soft: colors.accentSoft, ghost: 'transparent', danger: colors.dangerSoft }[kind];
  const fg = { primary: '#fff', soft: colors.accentDark, ghost: colors.accentDark, danger: colors.danger }[kind];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={disabled || busy}
      style={({ pressed }) => [s.btn, small && s.btnSmall, { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }]}>
      {busy ? <ActivityIndicator color={fg} /> : (
        <>
          {icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
          <Text style={[s.btnText, { color: fg }]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Chip({ label, active, onPress, icon, dot }: { label: string; active?: boolean; onPress?: () => void; icon?: keyof typeof Ionicons.glyphMap; dot?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!active }} onPress={onPress}
      style={[s.chip, active && { backgroundColor: colors.accentSoft, borderColor: colors.accent }]}>
      {icon ? <Ionicons name={icon} size={14} color={active ? colors.accentDark : colors.muted} /> : null}
      {dot ? <ColorDot color={dot} size={12} /> : null}
      <Text style={[s.chipText, active && { color: colors.accentDark, fontWeight: '700' }]}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ marginBottom: space(3) }}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor="#9aa3b0" accessibilityLabel={label} {...props} style={[s.input, props.multiline && { minHeight: 80, textAlignVertical: 'top' }, props.style]} />
    </View>
  );
}

export function ToggleRow({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={s.toggleRow}>
      <View style={{ flex: 1, paddingRight: space(3) }}>
        <Text style={s.toggleLabel}>{label}</Text>
        {hint ? <Text style={s.hint}>{hint}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.accent, false: '#cfd5de' }} thumbColor="#fff" accessibilityLabel={label} />
    </View>
  );
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={s.seg}>
      {options.map((o) => (
        <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="button" accessibilityState={{ selected: o.value === value }}
          style={[s.segItem, o.value === value && s.segActive]}>
          <Text style={[s.segText, o.value === value && { color: colors.accentDark, fontWeight: '700' }]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** A small two- or three-way toggle that sits beside a field label (e.g. ft/in | cm). */
export function UnitToggle<T extends string>({ options, value, onChange, label }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <View style={s.unitToggle} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => (
        <Pressable key={o.value} onPress={() => onChange(o.value)} hitSlop={{ top: 8, bottom: 8 }} accessibilityRole="radio" accessibilityState={{ checked: o.value === value }}
          style={[s.unitItem, o.value === value && s.unitActive]}>
          <Text style={[s.unitText, o.value === value && { color: colors.accentDark, fontWeight: '700' }]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** A label row with an optional control on the right, e.g. "Height" ··· [ft/in | cm]. */
export function LabelRow({ label, right }: { label: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6, minHeight: 28 }}>
      <Text style={[s.label, { marginBottom: 0 }]}>{label}</Text>
      {right}
    </View>
  );
}

/** A number box with its unit written inside on the right: [ 5      ft ]. */
export function UnitInput({ unit, ...props }: TextInputProps & { unit: string }) {
  return (
    <View style={[s.input, { flexDirection: 'row', alignItems: 'center', paddingVertical: 0 }]}>
      <TextInput placeholderTextColor="#9aa3b0" keyboardType="decimal-pad" {...props}
        style={{ flex: 1, minWidth: 0, minHeight: MIN_TAP - 2, fontSize: 16, color: colors.ink }} />
      <Text style={{ fontSize: font.sm, color: colors.muted, marginLeft: 6 }}>{unit}</Text>
    </View>
  );
}

export function Banner({ text, kind = 'error' }: { text: string; kind?: 'error' | 'warn' | 'info' }) {
  const bg = { error: colors.dangerSoft, warn: colors.warnSoft, info: colors.accentSoft }[kind];
  const fg = { error: colors.danger, warn: colors.warn, info: colors.accentDark }[kind];
  return <View style={[s.banner, { backgroundColor: bg }]} accessibilityRole="alert"><Text style={{ color: fg, fontSize: font.sm, lineHeight: 19 }}>{text}</Text></View>;
}

export function ColorDot({ color, size = 14 }: { color?: string | null; size?: number }) {
  if (!color) return null;
  return <View accessibilityLabel={`color ${color}`} style={{ width: size, height: size, borderRadius: size, backgroundColor: swatch[color] ?? '#ccc', borderWidth: 1, borderColor: '#0002' }} />;
}

export function ItemThumb({ item, size = 96, onPress, badge }: { item: Item; size?: number; onPress?: () => void; badge?: string }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={item.name} style={{ width: size }}>
      <View style={[s.thumb, { width: size, height: size }]}>
        {item.image_url ? <Image source={{ uri: imageUrl(item.image_url) }} style={{ width: size, height: size }} resizeMode="cover" /> : <Ionicons name="shirt-outline" size={size / 3} color={colors.muted} />}
        {item.status && item.status !== 'clean' ? <View style={s.statusTag}><Text style={s.statusText}>{item.status}</Text></View> : null}
        {item.favorite ? <Ionicons name="heart" size={16} color="#e0567a" style={{ position: 'absolute', top: 6, right: 6 }} /> : null}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}>
        <ColorDot color={item.color} size={10} />
        <Text numberOfLines={1} style={s.thumbName}>{item.name}</Text>
      </View>
      {badge ? <Text style={s.hint}>{badge}</Text> : null}
    </Pressable>
  );
}

export function Empty({ icon, title, text }: { icon: keyof typeof Ionicons.glyphMap; title: string; text: string }) {
  return (
    <View style={{ alignItems: 'center', padding: space(8), gap: space(2) }}>
      <Ionicons name={icon} size={36} color={colors.accent} />
      <Text style={{ fontSize: font.md, fontWeight: '700', color: colors.ink }}>{title}</Text>
      <Text style={{ fontSize: font.sm, color: colors.muted, textAlign: 'center', lineHeight: 20 }}>{text}</Text>
    </View>
  );
}

export const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space(4), paddingBottom: space(10), width: '100%', maxWidth: 980, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: space(4), gap: space(3) },
  title: { fontSize: font.xxl, fontWeight: '800', color: colors.ink, letterSpacing: -0.8 },
  subtitle: { fontSize: font.sm, color: colors.muted, marginTop: 2 },
  card: { backgroundColor: colors.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: space(4), marginBottom: space(3) },
  btn: { minHeight: MIN_TAP, paddingHorizontal: space(4), borderRadius: radius.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space(2) },
  btnSmall: { paddingHorizontal: space(3) },
  btnText: { fontSize: font.md, fontWeight: '700' },
  chip: { minHeight: MIN_TAP, paddingHorizontal: space(3.5), borderRadius: 99, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipText: { fontSize: font.sm, color: colors.muted },
  label: { fontSize: font.xs, fontWeight: '700', color: colors.ink, marginBottom: 6 },
  input: { minHeight: MIN_TAP, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, paddingHorizontal: space(3), paddingVertical: 10, fontSize: 16, color: colors.ink, backgroundColor: colors.panel },
  toggleRow: { flexDirection: 'row', alignItems: 'center', minHeight: 56, borderBottomWidth: 1, borderBottomColor: colors.line, paddingVertical: space(2) },
  toggleLabel: { fontSize: font.md, color: colors.ink, fontWeight: '600' },
  hint: { fontSize: font.xs, color: colors.muted, marginTop: 2, lineHeight: 17 },
  seg: { flexDirection: 'row', backgroundColor: '#eef1f5', borderRadius: radius.sm, padding: 3 },
  segItem: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  segActive: { backgroundColor: colors.panel },
  segText: { fontSize: font.sm, color: colors.muted },
  banner: { borderRadius: radius.sm, padding: space(3), marginBottom: space(3) },
  unitToggle: { flexDirection: 'row', backgroundColor: '#eef1f5', borderRadius: 8, padding: 2 },
  unitItem: { minWidth: 44, height: 28, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
  unitActive: { backgroundColor: colors.panel },
  unitText: { fontSize: font.xs, color: colors.muted },
  thumb: { borderRadius: radius.md, backgroundColor: '#eef1f5', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  thumbName: { flex: 1, fontSize: font.xs, color: colors.ink, fontWeight: '600' },
  statusTag: { position: 'absolute', left: 6, bottom: 6, backgroundColor: '#182230cc', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  statusText: { color: '#fff', fontSize: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(2), flexWrap: 'wrap' },
  h2: { fontSize: font.lg, fontWeight: '800', color: colors.ink, marginBottom: space(2) },
  body: { fontSize: font.md, color: colors.ink, lineHeight: 22 },
  muted: { fontSize: font.sm, color: colors.muted, lineHeight: 19 },
});
