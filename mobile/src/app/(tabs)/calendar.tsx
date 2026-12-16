import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, Text, View } from 'react-native';
import { Banner, Button, Card, Chip, Empty, Field, Screen, Segmented, s } from '@/components/ui';
import { api, EventT, Prefs, Weather } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { clock, parseClock, speed, tempRange } from '@/lib/units';
import { confirm, notify } from '@/lib/confirm';
import { colors, font, space } from '@/lib/theme';

type Range = 'day' | 'week' | 'month' | 'past';
const CODES = ['casual', 'smart casual', 'business casual', 'semi-formal', 'formal', 'athletic'];
const pad = (n: number) => String(n).padStart(2, '0');
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localIso = (d: Date) => `${isoDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`; // the API stores local wall-clock times

function rangeFor(r: Range): { start: Date; end: Date } {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (r === 'past') return { start: new Date(start.getTime() - 60 * 864e5), end: now };
  const days = { day: 1, week: 7, month: 31 }[r];
  return { start, end: new Date(start.getTime() + days * 864e5) };
}

// Demo step 5 (link a calendar) + 6 (weather), stories 20-29.
export default function Calendar() {
  const { user } = useAuth();
  const units = user?.prefs;
  const [range, setRange] = useState<Range>('week');
  const [events, setEvents] = useState<EventT[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<EventT | 'new' | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);

  const load = useCallback(async (r: Range = range) => {
    setError(null);
    const { start, end } = rangeFor(r);
    try {
      const q = `?start=${encodeURIComponent(localIso(start))}&end=${encodeURIComponent(localIso(end))}&weather=${r !== 'past'}`;
      setEvents(await api<EventT[]>(`/events${q}`));
    } catch (e: any) {
      setError(e.message);
      setEvents([]);
    }
  }, [range]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const suggest = (e: EventT) => router.push({ pathname: '/', params: { event: e.id, ask: `What should I wear to ${e.title}?`, t: String(Date.now()) } });

  const groups: Record<string, EventT[]> = {};
  (events ?? []).forEach((e) => {
    const k = new Date(e.start).toDateString();
    (groups[k] ??= []).push(e);
  });

  return (
    <Screen title="Calendar" subtitle="Your plans, the forecast, and what to wear."
      right={<Button small icon="add" label="Event" onPress={() => setEditing('new')} />}>
      <Segmented value={range} onChange={(r) => { setRange(r); load(r); }}
        options={[{ value: 'day', label: 'Today' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }, { value: 'past', label: 'Past' }]} />
      <View style={{ height: space(3) }} />
      {error ? <Banner text={error} /> : null}
      <Card style={{ backgroundColor: colors.accentSoft, borderColor: '#bfe9e1' }}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <View style={{ flex: 1, minWidth: 200 }}>
            <Text style={[s.body, { fontWeight: '700' }]}>Link Outlook, Teams, Google or Apple Calendar</Text>
            <Text style={s.muted}>Paste your calendar's ICS link and FitFlow adds your events and guesses each dress code.</Text>
          </View>
          <Button small kind="primary" icon="link" label="Link calendar" onPress={() => setLinkOpen(true)} />
        </View>
      </Card>
      {events === null ? <ActivityIndicator color={colors.accent} /> : events.length === 0 ? (
        <Empty icon="calendar-outline" title={range === 'past' ? 'No past events' : 'Nothing planned'} text="Add an event or link your calendar, and FitFlow will suggest an outfit for each one." />
      ) : Object.entries(groups).map(([day, evs]) => (
        <View key={day}>
          <Text style={[s.label, { marginTop: space(2), marginBottom: space(2), color: colors.muted }]}>{day.toUpperCase()}</Text>
          {evs.map((e) => (
            <Card key={e.id}>
              <View style={{ flexDirection: 'row', gap: space(3) }}>
                <View style={{ width: 52, height: 56, borderRadius: 12, backgroundColor: '#eef1f5', alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontSize: 20, fontWeight: '800', color: colors.ink }}>{new Date(e.start).getDate()}</Text>
                  <Text style={{ fontSize: 12, color: colors.muted }}>{new Date(e.start).toLocaleString(undefined, { month: 'short' })}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[s.body, { fontWeight: '700' }]}>{e.title}</Text>
                  <Text style={s.muted}>
                    {clock(new Date(e.start), units)}
                    {e.location ? ` · ${e.location}` : ''} · {e.dress_code}{e.source === 'ics' ? ' · linked calendar' : ''}
                  </Text>
                  <WeatherLine w={e.weather} hasPlace={!!e.location || !!e.weather_at_home} atHome={!!e.weather_at_home} past={range === 'past'} units={units} />
                  {e.outfit_id ? <Text style={[s.hint, { color: colors.accentDark }]}><Ionicons name="checkmark-circle" /> Outfit planned (see History)</Text> : null}
                </View>
              </View>
              <View style={[s.row, { marginTop: space(3) }]}>
                {range !== 'past' ? <Button small kind="soft" icon="sparkles-outline" label="Suggest an outfit" onPress={() => suggest(e)} /> : null}
                <Button small kind="ghost" label="Edit" onPress={() => setEditing(e)} />
                <Button small kind="ghost" label="Delete" onPress={async () => {
                  if (await confirm('Delete event?', e.title)) { await api(`/events/${e.id}`, { method: 'DELETE' }); load(); }
                }} />
              </View>
            </Card>
          ))}
        </View>
      ))}
      <EventForm value={editing} units={units} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
      <LinkCalendar open={linkOpen} onClose={() => setLinkOpen(false)} onDone={() => { setLinkOpen(false); load(); }} />
    </Screen>
  );
}

function WeatherLine({ w, hasPlace, atHome, past, units }: { w?: Weather | null; hasPlace: boolean; atHome?: boolean; past: boolean; units?: Prefs }) {
  if (past) return null;
  if (!hasPlace) return <Text style={s.hint}>Add a place to the event, or set your location in Settings, to see the forecast.</Text>;
  if (!w) return <Text style={s.hint}>Forecast appears within 16 days of the event.</Text>;
  const icon = w.precip_prob >= 50 ? 'rainy-outline' : w.summary.includes('clear') ? 'sunny-outline' : 'partly-sunny-outline';
  return (
    <Text style={{ fontSize: font.sm, color: colors.ink, marginTop: 4 }}>
      <Ionicons name={icon} size={14} color={colors.accentDark} /> {tempRange(w.temp_min_c, w.temp_max_c, units)} · {w.summary} · {w.precip_prob}% rain · wind {speed(w.wind_kmh, units)}{atHome ? ` · at ${w.place}` : ''}
    </Text>
  );
}

function EventForm({ value, units, onClose, onSaved }: { value: EventT | 'new' | null; units?: Prefs; onClose: () => void; onSaved: () => void }) {
  const editing = value && value !== 'new' ? value : null;
  const start = editing ? new Date(editing.start) : new Date(Date.now() + 864e5);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [location, setLocation] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const key = editing ? editing.id : value ? 'new' : null;
  if (key !== opened) {
    setOpened(key);
    setTitle(editing?.title ?? '');
    setDate(isoDate(start));
    setTime(clock(editing ? start : new Date(2000, 0, 1, 18, 0), units));
    setLocation(editing?.location ?? '');
    setCode(editing?.dress_code ?? null);
    setError(null);
  }
  const save = async () => {
    setError(null);
    const hm = parseClock(time);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !hm) return setError(`Use a date like 2026-12-18 and a time like ${units?.time_format === '12h' ? '6:30 PM' : '18:30'}.`);
    const [hh, mm] = hm;
    setBusy(true);
    try {
      const body = { title, start: `${date}T${pad(hh)}:${pad(mm)}:00`, location: location || null, dress_code: code };
      await api(editing ? `/events/${editing.id}` : '/events', { method: editing ? 'PATCH' : 'POST', body });
      onSaved();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const quick = (days: number) => setDate(isoDate(new Date(Date.now() + days * 864e5)));
  return (
    <Modal visible={!!value} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#0006', justifyContent: 'flex-end' }}>
        <ScrollView style={{ maxHeight: '92%' }} contentContainerStyle={{ backgroundColor: colors.panel, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: space(5), width: '100%', maxWidth: 640, alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
          <View style={[s.row, { justifyContent: 'space-between', marginBottom: space(3) }]}>
            <Text style={s.h2}>{editing ? 'Edit event' : 'New event'}</Text>
            <Button small kind="ghost" label="Cancel" onPress={onClose} />
          </View>
          {error ? <Banner text={error} /> : null}
          <Field label="What is it?" value={title} onChangeText={setTitle} placeholder="Job interview, wedding, class…" />
          <View style={[s.row, { marginBottom: space(2) }]}>
            <Chip label="Today" onPress={() => quick(0)} /><Chip label="Tomorrow" onPress={() => quick(1)} /><Chip label="In a week" onPress={() => quick(7)} />
          </View>
          <View style={{ flexDirection: 'row', gap: space(2) }}>
            <View style={{ flex: 3 }}><Field label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} /></View>
            <View style={{ flex: 2 }}><Field label={units?.time_format === '12h' ? 'Time (e.g. 6:30 PM)' : 'Time (24h)'} value={time} onChangeText={setTime} /></View>
          </View>
          <Field label="Location (city, for the forecast)" value={location} onChangeText={setLocation} placeholder="Chicago" />
          <Text style={s.label}>Dress code</Text>
          <View style={[s.row, { marginBottom: space(4) }]}>
            <Chip label="Let FitFlow guess" active={!code} onPress={() => setCode(null)} />
            {CODES.map((c) => <Chip key={c} label={c} active={code === c} onPress={() => setCode(c)} />)}
          </View>
          <Button label={editing ? 'Save changes' : 'Add event'} onPress={save} busy={busy} disabled={!title.trim()} />
        </ScrollView>
      </View>
    </Modal>
  );
}

function LinkCalendar({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const link = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ added: number; updated: number }>('/calendar/link', { body: { url } });
      notify('Calendar linked', `${r.added} new and ${r.updated} updated events.`);
      setUrl('');
      onDone();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#0006', justifyContent: 'flex-end' }}>
        <ScrollView style={{ maxHeight: '92%' }} contentContainerStyle={{ backgroundColor: colors.panel, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: space(5), width: '100%', maxWidth: 640, alignSelf: 'center' }}>
          <View style={[s.row, { justifyContent: 'space-between', marginBottom: space(3) }]}>
            <Text style={s.h2}>Link a calendar</Text>
            <Button small kind="ghost" label="Cancel" onPress={onClose} />
          </View>
          {error ? <Banner text={error} /> : null}
          <Text style={[s.body, { fontWeight: '700' }]}>Outlook and Teams</Text>
          <Text style={[s.muted, { marginBottom: space(3) }]}>Teams meetings live in your Outlook calendar. In Outlook on the web: Settings → Calendar → Shared calendars → Publish a calendar → choose "Can view all details" → copy the ICS link.</Text>
          <Text style={[s.body, { fontWeight: '700' }]}>Google Calendar</Text>
          <Text style={[s.muted, { marginBottom: space(3) }]}>Settings → your calendar → Integrate calendar → copy "Secret address in iCal format".</Text>
          <Text style={[s.body, { fontWeight: '700' }]}>Apple Calendar</Text>
          <Text style={[s.muted, { marginBottom: space(4) }]}>In iCloud Calendar, share the calendar as a Public Calendar and copy the webcal:// link.</Text>
          <Field label="Calendar ICS link" value={url} onChangeText={setUrl} autoCapitalize="none" placeholder="https://outlook.office365.com/owa/calendar/…/calendar.ics" />
          <Text style={[s.hint, { marginBottom: space(3) }]}>Anyone with this link can see the calendar, so keep it private. FitFlow imports events from the past 30 days and next 90 days.</Text>
          <Button label="Import events" icon="link" onPress={link} busy={busy} disabled={!url.trim()} />
        </ScrollView>
      </View>
    </Modal>
  );
}
