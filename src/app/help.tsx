import { useQuery } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Text, View } from 'react-native';

import { AssistantChat, type ChatReply } from '@/components/AssistantChat';
import { Button, Card, Field, Loading, Muted, Notice } from '@/components/ui';
import { call, errorText } from '@/lib/api';
import { WEB_URL } from '@/lib/config';
import { colors, space } from '@/lib/theme';
import { fonts } from '@/lib/fonts';

// Help inside the app. Fair staff (when Fair Central has turned it on for
// them) get the assistant, which also looks up their fair's records; everyone
// else gets answers from the help center. "Talk to a person" sends a support
// request; Fair Central replies by email.
const APP = 'mylivestockshow';
const APP_NAME = 'MyLivestockShow app';
const PORTAL_URL = 'https://portal.faircentral.app';

type Mode = { kind: 'assistant'; fair: string; testing?: boolean } | { kind: 'help' } | { kind: 'none' };

export default function Help() {
  const mode = useQuery({
    queryKey: ['help-mode'],
    queryFn: async (): Promise<Mode> => {
      const a = await call<{ enabled: boolean; fair?: string; testing?: boolean }>('adminAssistant', { action: 'status', app: APP }).catch(() => null);
      if (a?.enabled) return { kind: 'assistant', fair: a.fair || 'your fair', testing: a.testing };
      const h = await call<{ enabled: boolean }>('helpCenter', { action: 'chatStatus' }).catch(() => null);
      return h?.enabled ? { kind: 'help' } : { kind: 'none' };
    },
  });
  const [handoff, setHandoff] = useState<string | null>(null);

  const open = (href: string) => {
    const base = href.startsWith('/help') ? WEB_URL : PORTAL_URL;
    const url = href.startsWith('/') ? `${base}${href}` : href;
    if (/^https:\/\//.test(url)) WebBrowser.openBrowserAsync(url).catch(() => null);
  };

  if (mode.isLoading) return <Loading />;
  const m = mode.data || { kind: 'none' };

  const sendHelp = async (_message: string, _chatId: string | null, history: { role: 'user' | 'assistant'; content: string }[]): Promise<ChatReply> => {
    const r = await call<{ answer: string; articles?: { slug: string; title: string }[]; suggest_human?: boolean }>('helpCenter', {
      action: 'ask', messages: history.slice(-12), page: { path: 'app', title: APP_NAME },
    });
    const links = (r.articles || []).map((a) => `- [${a.title}](/help/${a.slug})`).join('\n');
    return { answer: links ? `${r.answer}\n\n${links}` : r.answer, suggest_human: r.suggest_human };
  };
  const sendAssistant = (message: string, chatId: string | null) =>
    call<ChatReply>('adminAssistant', { action: 'ask', message, chat_id: chatId, app: APP });

  return (
    <View style={{ flex: 1 }}>
      {m.kind === 'none' ? (
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
          <Card>
            <Text style={{ fontSize: 17, fontFamily: fonts.heading, color: colors.navy }}>How can we help?</Text>
            <Muted>Read the help center, or send us a message and Fair Central will reply by email.</Muted>
            <Button title="Open the help center" icon="book-outline" variant="secondary" onPress={() => open('/help')} />
            <Button title="Talk to a person" icon="person-circle-outline" onPress={() => setHandoff('')} />
          </Card>
          <Muted>Questions about your entries or the show itself? Message the show office from Me → Messages.</Muted>
        </ScrollView>
      ) : (
        <AssistantChat
          greeting={m.kind === 'assistant'
            ? `Hi! Ask me how to do something in Fair Central, or about ${m.fair}: entries, payments, classes or what's left on a show's checklist. I can look things up, but I don't change anything.`
            : "Hi! Ask me how to do something in Fair Central, or tell me what's going wrong. If I can't help, I'll pass it to our team."}
          examples={m.kind === 'assistant'
            ? ['How many entries do we have this year?', "What's left to do before entries open?"]
            : ['How do I enter a show?', 'How do I submit a weight?', 'Where are my tickets?']}
          send={m.kind === 'assistant' ? sendAssistant : sendHelp}
          onLink={open}
          onHuman={(t) => setHandoff(t)}
          footer={m.kind === 'assistant' && m.testing ? 'Testing: only Fair Central platform admins see the assistant for now.' : undefined}
        />
      )}
      <Handoff transcript={handoff} onClose={() => setHandoff(null)} />
    </View>
  );
}

// "Talk to a person": a support request with the chat attached.
function Handoff({ transcript, onClose }: { transcript: string | null; onClose: () => void }) {
  const [subject, setSubject] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const open = transcript !== null;

  const close = () => { setSubject(''); setNote(''); setError(''); setDone(null); onClose(); };
  const send = async () => {
    setBusy(true);
    setError('');
    try {
      const description = [note.trim(), transcript ? `--- Chat in the ${APP_NAME} ---\n${transcript}` : ''].filter(Boolean).join('\n\n') || subject;
      const r = await call<{ ticket_number: string }>('support', {
        action: 'create', subject: subject.trim().slice(0, 200), description: description.slice(0, 8000),
        category: 'Question', priority: 'normal', product: APP_NAME, page_url: APP_NAME,
      });
      setDone(r.ticket_number || 'your request');
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  };

  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }} keyboardShouldPersistTaps="handled">
          <Text style={{ fontSize: 22, fontFamily: fonts.heading, color: colors.navy }}>Send this to our team</Text>
          {done ? (
            <>
              <Notice tone="success">Sent as {done}. Someone from Fair Central will reply by email.</Notice>
              <Button title="Done" onPress={close} />
            </>
          ) : (
            <>
              <Muted>We&apos;ll reply by email{transcript ? ' and include this chat' : ''}.</Muted>
              <Card>
                <Field label="Subject" value={subject} onChangeText={setSubject} maxLength={200} />
                <Field label="Anything else we should know? (optional)" value={note} onChangeText={setNote} multiline style={{ minHeight: 90, textAlignVertical: 'top' }} />
              </Card>
              {error ? <Notice tone="error">{error}</Notice> : null}
              <Button title="Send to support" icon="send" onPress={send} loading={busy} disabled={subject.trim().length < 3 || (!transcript && note.trim().length < 5)} />
              <Button title="Cancel" variant="ghost" onPress={close} />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
