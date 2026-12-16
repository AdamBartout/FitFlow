import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MissingCard, OutfitCard } from '@/components/OutfitCard';
import { Banner, Button, Chip, ItemThumb, s } from '@/components/ui';
import { api, ChatReply, Item, uploadPhoto } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors, font, MIN_TAP, radius, space } from '@/lib/theme';

type Msg =
  | { id: string; role: 'user'; text: string }
  | { id: string; role: 'assistant'; text: string; reply?: ChatReply }
  | { id: string; role: 'upload'; item: Item };

const STARTERS = ['What should I wear to my interview on Friday?', 'Something casual for class tomorrow', 'Dinner date tonight, smart casual', 'Outfit for a rainy day'];
const FOLLOWUPS = ['Swap the shoes', 'Make it dressier', 'More casual', 'No accessories'];

// Demo step 4 (I/O text) and stories 15-19: chat with the stylist, upload a photo in the chat, adjust by replying.
export default function Chat() {
  const { user } = useAuth();
  const params = useLocalSearchParams<{ event?: string; ask?: string; t?: string }>();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conversation, setConversation] = useState<string | undefined>();
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  const [historyOpen, setHistoryOpen] = useState(false);
  const list = useRef<FlatList<Msg>>(null);
  const lastAsk = useRef<string | undefined>(undefined);

  const send = useCallback(async (message: string, eventId?: string) => {
    if (!message.trim() || busy) return;
    setError(null);
    setText('');
    setMsgs((m) => [...m, { id: `u${Date.now()}`, role: 'user', text: message }]);
    setBusy(true);
    try {
      const r = await api<ChatReply>('/chat', { body: { message, conversation_id: conversation, event_id: eventId }, timeoutMs: 120_000 });
      setConversation(r.conversation_id);
      setMsgs((m) => [...m, { id: `a${Date.now()}`, role: 'assistant', text: r.reply, reply: r }]);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }, [busy, conversation]);

  // Opened from Calendar's "Suggest an outfit": start a fresh conversation about that event.
  useEffect(() => {
    const key = `${params.ask}|${params.t}`;
    if (params.ask && key !== lastAsk.current) {
      lastAsk.current = key;
      setConversation(undefined);
      setMsgs([]);
      setTimeout(() => send(params.ask!, params.event), 0);
    }
  }, [params.ask, params.event, params.t]);

  const attach = async () => {
    setError(null);
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (r.canceled || !r.assets?.length) return;
    setBusy(true);
    try {
      const item = await uploadPhoto(r.assets[0]);
      setMsgs((m) => [...m, { id: `p${Date.now()}`, role: 'upload', item }]);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const save = async (key: string, o: ChatReply['outfits'][number], eventId?: string) => {
    try {
      await api('/outfits', { body: { name: o.name, item_ids: o.item_ids, accessory_ids: o.accessory_ids, why: o.why, event_id: eventId } });
      setSaved((x) => ({ ...x, [key]: true }));
    } catch (e: any) {
      setError(e.message);
    }
  };

  const openChat = async (id: string) => {
    setHistoryOpen(false);
    try {
      const c = await api<{ messages: any[] }>(`/chats/${id}`);
      setConversation(id);
      setMsgs(c.messages.map((m, i) => m.role === 'user'
        ? { id: `h${i}`, role: 'user', text: m.text }
        : { id: `h${i}`, role: 'assistant', text: m.text, reply: { outfits: m.outfits ?? [], missing: m.missing ?? [], weather: m.weather } as any }));
    } catch (e: any) {
      setError(e.message);
    }
  };

  const render = ({ item: m }: { item: Msg }) => {
    if (m.role === 'user') return <View style={st.userBubble}><Text style={{ color: '#fff', fontSize: font.md, lineHeight: 21 }}>{m.text}</Text></View>;
    if (m.role === 'upload') {
      return (
        <View style={st.botRow}>
          <View style={st.botMark}><Text style={{ color: colors.accentDark }}>✦</Text></View>
          <View style={[st.botBubble, { flexDirection: 'row', gap: space(3), alignItems: 'center' }]}>
            <ItemThumb item={m.item} size={72} />
            <View style={{ flex: 1 }}>
              <Text style={s.body}>Added <Text style={{ fontWeight: '700' }}>{m.item.name}</Text> to your closet.</Text>
              <Text style={s.muted}>{m.item.category} · {m.item.color}{m.item.material ? ` · looks like ${m.item.material} (${m.item.material_confidence} confidence)` : ''}. You can correct any detail in Closet.</Text>
            </View>
          </View>
        </View>
      );
    }
    const r = m.reply;
    return (
      <View>
        <View style={st.botRow}>
          <View style={st.botMark}><Text style={{ color: colors.accentDark }}>✦</Text></View>
          <View style={st.botBubble}><Text style={s.body}>{m.text}</Text></View>
        </View>
        {r?.outfits?.map((o, i) => (
          <View key={i} style={{ marginLeft: 40 }}>
            <OutfitCard outfit={o} saved={saved[`${m.id}-${i}`]} onSave={() => save(`${m.id}-${i}`, o, r.event?.id)} />
          </View>
        ))}
        {r?.missing?.length ? <View style={{ marginLeft: 40 }}><MissingCard missing={r.missing} /></View> : null}
        {r?.outfits?.length ? (
          <View style={[s.row, { marginLeft: 40, marginBottom: space(4) }]}>
            {FOLLOWUPS.map((f) => <Chip key={f} label={f} onPress={() => send(f)} />)}
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={st.wrap}>
          <View style={[s.header, { marginBottom: space(2) }]}>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>Stylist</Text>
              <Text style={s.subtitle}>Your closet comes first.</Text>
            </View>
            <Button small kind="ghost" icon="time-outline" label="Chats" onPress={() => setHistoryOpen(true)} />
            <Button small kind="ghost" icon="create-outline" label="New" onPress={() => { setMsgs([]); setConversation(undefined); }} />
          </View>
          {error ? <Banner text={error} /> : null}
          <FlatList
            ref={list}
            data={msgs}
            keyExtractor={(m) => m.id}
            renderItem={render}
            onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
            contentContainerStyle={{ paddingBottom: space(4), flexGrow: 1 }}
            ListEmptyComponent={
              <View style={{ paddingTop: space(6) }}>
                <Text style={[s.h2, { fontSize: 22 }]}>Hi {user?.name}, what are we dressing for?</Text>
                <Text style={[s.muted, { marginBottom: space(4) }]}>Tell me the occasion, the day and the place. I'll check the weather and build outfits from your closet.</Text>
                <View style={{ gap: space(2) }}>
                  {STARTERS.map((q) => (
                    <Pressable key={q} onPress={() => send(q)} style={st.starter} accessibilityRole="button">
                      <Ionicons name="sparkles-outline" size={16} color={colors.accentDark} />
                      <Text style={{ fontSize: font.md, color: colors.ink, flex: 1 }}>{q}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            }
          />
          {busy ? <View style={[s.row, { paddingBottom: space(2) }]}><ActivityIndicator color={colors.accent} /><Text style={s.muted}>FitFlow is thinking…</Text></View> : null}
          <View style={st.composer}>
            <Pressable onPress={attach} style={st.iconBtn} accessibilityRole="button" accessibilityLabel="Add a clothing photo">
              <Ionicons name="camera-outline" size={22} color={colors.accentDark} />
            </Pressable>
            <TextInput value={text} onChangeText={setText} placeholder="Ask your stylist anything…" placeholderTextColor="#9aa3b0"
              style={st.input} onSubmitEditing={() => send(text)} returnKeyType="send" accessibilityLabel="Message" multiline={false} />
            <Pressable onPress={() => send(text)} disabled={!text.trim() || busy} style={[st.send, (!text.trim() || busy) && { opacity: 0.5 }]} accessibilityRole="button" accessibilityLabel="Send">
              <Ionicons name="arrow-up" size={20} color="#fff" />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
      <ChatHistory open={historyOpen} onClose={() => setHistoryOpen(false)} onPick={openChat} />
    </SafeAreaView>
  );
}

// Story 19: previous conversations.
function ChatHistory({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (id: string) => void }) {
  const [chats, setChats] = useState<{ id: string; title: string; updated_at: string }[] | null>(null);
  useEffect(() => {
    if (open) api('/chats').then(setChats).catch(() => setChats([]));
  }, [open]);
  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#0006', justifyContent: 'flex-end' }}>
        <View style={{ backgroundColor: colors.panel, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: space(5), maxHeight: '70%', width: '100%', maxWidth: 640, alignSelf: 'center' }}>
          <View style={[s.row, { justifyContent: 'space-between', marginBottom: space(3) }]}>
            <Text style={s.h2}>Previous chats</Text>
            <Button small kind="ghost" label="Close" onPress={onClose} />
          </View>
          {chats === null ? <ActivityIndicator color={colors.accent} /> : chats.length === 0 ? <Text style={s.muted}>No chats yet.</Text> : (
            <FlatList data={chats} keyExtractor={(c) => c.id} renderItem={({ item: c }) => (
              <Pressable onPress={() => onPick(c.id)} style={{ minHeight: MIN_TAP, paddingVertical: space(3), borderBottomWidth: 1, borderBottomColor: colors.line }} accessibilityRole="button">
                <Text style={s.body} numberOfLines={1}>{c.title}</Text>
                <Text style={s.hint}>{new Date(c.updated_at).toLocaleString()}</Text>
              </Pressable>
            )} />
          )}
        </View>
      </View>
    </Modal>
  );
}

const st = {
  wrap: { flex: 1, padding: space(4), paddingBottom: space(2), width: '100%', maxWidth: 860, alignSelf: 'center' } as const,
  userBubble: { alignSelf: 'flex-end', backgroundColor: colors.accent, borderRadius: radius.lg, borderBottomRightRadius: 6, paddingHorizontal: space(4), paddingVertical: space(3), marginVertical: space(2), maxWidth: '85%' } as const,
  botRow: { flexDirection: 'row', gap: space(2), alignItems: 'flex-start', marginVertical: space(2) } as const,
  botMark: { width: 32, height: 32, borderRadius: 10, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' } as const,
  botBubble: { flex: 1, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, borderTopLeftRadius: 6, padding: space(3) } as const,
  starter: { flexDirection: 'row', alignItems: 'center', gap: space(3), minHeight: 52, paddingHorizontal: space(4), borderRadius: radius.md, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line } as const,
  composer: { flexDirection: 'row', alignItems: 'center', gap: space(2), backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: 6 } as const,
  iconBtn: { width: MIN_TAP, height: MIN_TAP, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentSoft } as const,
  input: { flex: 1, minHeight: MIN_TAP, fontSize: 16, color: colors.ink, paddingHorizontal: space(2) } as const,
  send: { width: MIN_TAP, height: MIN_TAP, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent } as const,
};
