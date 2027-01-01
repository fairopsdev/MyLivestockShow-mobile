import { Fragment, type ReactNode } from 'react';
import { Text, View, type TextStyle } from 'react-native';
import { fonts } from '@/lib/fonts';

// A small renderer for the assistant's answers: paragraphs, bulleted and
// numbered lists, **bold**, `code` and [links](...). Links call onLink.

type Props = { text: string; style?: TextStyle; linkColor: string; onLink: (href: string) => void };

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;

function inline(text: string, p: Props, key: string): ReactNode[] {
  return text.split(INLINE).filter(Boolean).map((part, i) => {
    const k = `${key}-${i}`;
    if (part.startsWith('**') && part.endsWith('**')) return <Text key={k} style={{ fontFamily: fonts.heading }}>{part.slice(2, -2)}</Text>;
    if (part.startsWith('`') && part.endsWith('`')) return <Text key={k} style={{ fontFamily: 'Courier' }}>{part.slice(1, -1)}</Text>;
    const m = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (m) {
      return (
        <Text key={k} style={{ color: p.linkColor, fontFamily: fonts.bold, textDecorationLine: 'underline' }} onPress={() => p.onLink(m[2])} accessibilityRole="link">
          {m[1]}
        </Text>
      );
    }
    return <Fragment key={k}>{part}</Fragment>;
  });
}

export function Markdown(p: Props) {
  const blocks: ReactNode[] = [];
  const lines = String(p.text || '').replace(/\r/g, '').split('\n');
  let para: string[] = [];
  const flush = () => {
    if (!para.length) return;
    const k = `p${blocks.length}`;
    blocks.push(<Text key={k} style={p.style}>{inline(para.join(' '), p, k)}</Text>);
    para = [];
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    const bullet = /^[-*•]\s+(.*)$/.exec(line);
    const num = /^(\d+)[.)]\s+(.*)$/.exec(line);
    const head = /^#{1,6}\s+(.*)$/.exec(line);
    if (bullet || num) {
      flush();
      const k = `l${blocks.length}`;
      blocks.push(
        <View key={k} style={{ flexDirection: 'row', gap: 6, paddingLeft: 4 }}>
          <Text style={p.style}>{bullet ? '•' : `${num![1]}.`}</Text>
          <Text style={[p.style, { flex: 1 }]}>{inline(bullet ? bullet[1] : num![2], p, k)}</Text>
        </View>,
      );
    } else if (head) {
      flush();
      const k = `h${blocks.length}`;
      blocks.push(<Text key={k} style={[p.style, { fontFamily: fonts.heading }]}>{inline(head[1], p, k)}</Text>);
    } else {
      para.push(line);
    }
  }
  flush();
  return <View style={{ gap: 6 }}>{blocks}</View>;
}
