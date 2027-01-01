import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { errorText } from '@/lib/api';
import { Markdown } from '@/lib/markdown';
import { colors, radius, space } from '@/lib/theme';
import { fonts } from '@/lib/fonts';

export type ChatReply = { answer: string; used?: string[]; chat_id?: string; failed?: boolean; suggest_human?: boolean };
type Msg = { role: 'user' | 'assistant'; content: string; used?: string[]; human?: boolean };

// A chat with Fair Central's assistant (or its help center): type a question,
// get an answer with the lookups it used. Answers are markdown; links go to
// onLink. Follow-ups carry the conversation id, so it remembers the thread.
export function AssistantChat({ greeting, examples = [], send, onLink, onHuman, footer }: {
  greeting: string;
  examples?: string[];
  send: (message: string, chatId: string | null, history: { role: 'user' | 'assistant'; content: string }[]) => Promise<ChatReply>;
  onLink: (href: string) => void;
  /** "Talk to a person": shown under answers that suggest it, and in the footer. */
  onHuman?: (transcript: string) => void;
  footer?: string;
}) {
  const insets = useSafeAreaInsets();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [chatId, setChatId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    const t = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 60);
    return () => clearTimeout(t);
  }, [messages, busy]);

  const ask = async (preset?: string) => {
    const text = (preset ?? input).trim();
    if (!text || busy) return;
    const history = messages.map(({ role, content }) => ({ role, content }));
    setMessages((m) => [...m, { role: 'user', content: text }]);
    setInput('');
    setBusy(true);
    try {
      const r = await send(text, chatId, [...history, { role: 'user', content: text }]);
      if (r.chat_id) setChatId(r.chat_id);
      setMessages((m) => [...m, { role: 'assistant', content: r.answer, used: r.used, human: !!(r.failed || r.suggest_human) }]);
    } catch (e) {
      setMessages((m) => [...m, { role: 'assistant', content: errorText(e), human: true }]);
    }
    setBusy(false);
  };

  const reset = () => { setMessages([]); setChatId(null); setInput(''); };
  const transcript = () => messages.map((m) => `${m.role === 'user' ? 'Me' : 'Assistant'}: ${m.content}`).join('\n\n');
  const shown: Msg[] = messages.length ? messages : [{ role: 'assistant', content: greeting }];

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
      <ScrollView ref={scroll} contentContainerStyle={{ padding: space.lg, gap: space.md, alignItems: 'center' }} keyboardShouldPersistTaps="handled">
        <View style={{ width: '100%', maxWidth: 720, gap: space.md }}>
          {shown.map((m, i) => (
            <View key={i} style={[s.row, m.role === 'user' ? s.right : s.left]}>
              <View style={[s.bubble, m.role === 'user' ? s.mine : s.theirs]}>
                {m.role === 'user' ? (
                  <Text style={[s.text, { color: '#fff' }]}>{m.content}</Text>
                ) : (
                  <Markdown text={m.content} style={s.text} linkColor={colors.blue} onLink={onLink} />
                )}
                {m.used?.length ? (
                  <View style={s.used}>
                    <Ionicons name="search" size={12} color={colors.muted} />
                    <Text style={s.usedText}>Looked at: {m.used.join(' · ')}</Text>
                  </View>
                ) : null}
                {m.human && onHuman && i === shown.length - 1 ? (
                  <Pressable onPress={() => onHuman(transcript())} style={s.human} accessibilityRole="button">
                    <Ionicons name="person-circle-outline" size={16} color={colors.navy} />
                    <Text style={s.humanText}>Talk to a person</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ))}
          {!messages.length && examples.length ? (
            <View style={s.examples}>
              {examples.map((q) => (
                <Pressable key={q} onPress={() => ask(q)} style={s.example} accessibilityRole="button">
                  <Text style={s.exampleText}>{q}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {busy ? (
            <View style={[s.row, s.left]}>
              <View style={[s.bubble, s.theirs, { flexDirection: 'row', gap: 8, alignItems: 'center' }]}>
                <ActivityIndicator size="small" color={colors.muted} />
                <Text style={[s.text, { color: colors.muted }]}>Looking that up…</Text>
              </View>
            </View>
          ) : null}
        </View>
      </ScrollView>
      <View style={[s.bar, { paddingBottom: insets.bottom + space.sm }]}>
        <View style={s.inputRow}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Ask a question…"
            placeholderTextColor={colors.faint}
            multiline
            maxLength={2000}
            style={s.input}
            accessibilityLabel="Your question"
          />
          <Pressable onPress={() => ask()} disabled={!input.trim() || busy} style={[s.send, (!input.trim() || busy) && { opacity: 0.45 }]} accessibilityRole="button" accessibilityLabel="Send">
            <Ionicons name="send" size={18} color="#fff" />
          </Pressable>
        </View>
        <View style={s.footRow}>
          {onHuman ? <Text style={s.footLink} onPress={() => onHuman(transcript())}>Talk to a person</Text> : <View />}
          {messages.length ? <Text style={s.footLink} onPress={reset}>Start over</Text> : null}
        </View>
        {footer ? <Text style={s.foot}>{footer}</Text> : null}
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row' },
  left: { justifyContent: 'flex-start' },
  right: { justifyContent: 'flex-end' },
  bubble: { maxWidth: '88%', borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 10, gap: 6 },
  mine: { backgroundColor: colors.blue },
  theirs: { backgroundColor: '#fff', borderWidth: 1, borderColor: colors.line },
  text: { fontSize: 16, lineHeight: 22, color: colors.text },
  used: { flexDirection: 'row', alignItems: 'center', gap: 4, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 6 },
  usedText: { fontSize: 12, color: colors.muted, flex: 1 },
  human: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: colors.bg, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 6 },
  humanText: { fontSize: 13, fontFamily: fonts.heading, color: colors.navy },
  examples: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  example: { borderWidth: 1, borderColor: '#B9CDE8', backgroundColor: '#fff', borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8 },
  exampleText: { fontSize: 14, color: colors.navy },
  bar: { backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: space.lg, paddingTop: space.sm, gap: 6 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, paddingHorizontal: space.md, paddingVertical: 10, fontSize: 16, color: colors.text },
  send: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center' },
  footRow: { flexDirection: 'row', justifyContent: 'space-between' },
  footLink: { fontSize: 13, fontFamily: fonts.bold, color: colors.blue },
  foot: { fontSize: 12, color: colors.muted },
});
