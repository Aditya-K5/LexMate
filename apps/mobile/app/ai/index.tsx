import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../src/theme/useTheme';
import { ScreenHeader } from '../../src/components/ui/ScreenHeader';
import { StatusBadge } from '../../src/components/ui/StatusBadge';
import { localDb } from '../../src/lib/local-storage';
import { formatCaseCurrency, formatCaseDate } from '../../src/services/cases.service';
import { printReport } from '../../src/utils/print';

const SUGGESTIONS = [
  'Summarize my active cases',
  'What are my upcoming hearings?',
  'Show open tasks and deadlines',
  'What fees or invoices are pending?',
];

interface ChatMessage {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  timestamp: string;
}

export default function AiScreen() {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  const buildLocalPracticeReply = async (queryText: string): Promise<string> => {
    const db = await localDb.load();
    const q = queryText.toLowerCase();
    const cases = Object.values(db.cases);
    const hearings = Object.values(db.hearings).sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
    );
    const tasks = Object.values(db.tasks);
    const payments = Object.values(db.payments);
    const docs = Object.values(db.documents);

    const matchingDocs = docs.filter(
      (d) =>
        d.fileName.toLowerCase().includes(q) ||
        (d.summary ?? '').toLowerCase().includes(q) ||
        (d.category ?? '').toLowerCase().includes(q),
    );
    const matchingCases = cases.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.caseNumber.toLowerCase().includes(q) ||
        c.court.toLowerCase().includes(q),
    );

    if (q.includes('hearing') || q.includes('schedule') || q.includes('court')) {
      const scheduled = hearings.filter((h) => h.status === 'SCHEDULED').slice(0, 5);
      if (scheduled.length === 0) {
        return `You have ${hearings.length} recorded hearing(s) and no upcoming scheduled hearings in local cache.`;
      }
      const lines = scheduled.map(
        (h) => `• ${h.title} — ${formatCaseDate(h.date)} (${h.court})`,
      );
      return `Upcoming Scheduled Hearings (${scheduled.length}):\n\n${lines.join('\n')}`;
    }

    if (q.includes('task') || q.includes('deadline') || q.includes('todo')) {
      const openTasks = tasks.filter(
        (t) => t.status === 'PENDING' || t.status === 'IN_PROGRESS',
      );
      if (openTasks.length === 0) {
        return 'No pending or in-progress tasks are currently saved on your device.';
      }
      const lines = openTasks.slice(0, 6).map(
        (t) => `• [${t.priority}] ${t.title}${t.dueDate ? ` (Due ${formatCaseDate(t.dueDate)})` : ''}`,
      );
      return `Open Tasks & Deadlines (${openTasks.length}):\n\n${lines.join('\n')}`;
    }

    if (q.includes('fee') || q.includes('payment') || q.includes('invoice') || q.includes('pending')) {
      const total = payments.reduce((sum, p) => sum + (p.amount || 0), 0);
      const paid = payments.reduce((sum, p) => sum + (p.paidAmount || 0), 0);
      const pending = Math.max(0, total - paid);
      return `Billing Summary (${payments.length} invoices):\n• Total Billed: ${formatCaseCurrency(total)}\n• Collected: ${formatCaseCurrency(paid)}\n• Outstanding Pending: ${formatCaseCurrency(pending)}`;
    }

    if (q.includes('doc') || q.includes('file') || matchingDocs.length > 0) {
      const targetDocs = matchingDocs.length > 0 ? matchingDocs : docs.slice(0, 5);
      if (targetDocs.length === 0) {
        return 'No matching documents found in your local vault yet.';
      }
      return `Documents (${targetDocs.length} matched):\n\n${targetDocs
        .slice(0, 6)
        .map((d) => `• ${d.fileName} (${d.category ?? 'File'})`)
        .join('\n')}`;
    }

    if (matchingCases.length > 0) {
      return `Matching Cases (${matchingCases.length}):\n\n${matchingCases
        .slice(0, 5)
        .map((c) => `• ${c.title} [${c.caseNumber}] — ${c.court} (${c.status})`)
        .join('\n')}`;
    }

    const activeCases = cases.filter((c) => c.status === 'ACTIVE');
    return `Practice Snapshot (${cases.length} cases, ${activeCases.length} active):\n• Scheduled Hearings: ${hearings.filter((h) => h.status === 'SCHEDULED').length}\n• Open Tasks: ${tasks.filter((t) => t.status === 'PENDING' || t.status === 'IN_PROGRESS').length}\n• Documents Cached: ${docs.length}${
      activeCases.length > 0
        ? `\n\nRecent Active Matters:\n${activeCases
            .slice(0, 4)
            .map((c) => `• ${c.title} (${c.caseNumber})`)
            .join('\n')}`
        : ''
    }`;
  };

  const handleSend = async (textToSend?: string) => {
    const q = (textToSend || prompt).trim();
    if (!q || loading) return;

    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      sender: 'user',
      text: q,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setPrompt('');
    setLoading(true);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);

    try {
      const reply = await buildLocalPracticeReply(q);
      const aiMsg: ChatMessage = {
        id: (Date.now() + 1).toString(),
        sender: 'ai',
        text: reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, aiMsg]);
    } finally {
      setLoading(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
    }
  };

  const handleHelp = () => {
    Alert.alert(
      'KanoonDeck AI Assistant (PRO)',
      'KanoonDeck AI indexes your case pleadings, hearing notices, and orders to give instant citations and legal summaries.',
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Header */}
        <ScreenHeader
          title="AI Assistant"
          centeredTitle
          showBack
          badge={<StatusBadge label="PRO" variant="PRO" />}
          rightAction={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              {messages.length > 0 && (
                <TouchableOpacity
                  onPress={() =>
                    void printReport({
                      title: 'KanoonDeck AI Assistant Transcript',
                      subtitle: `${messages.length} message${messages.length === 1 ? '' : 's'}`,
                      sections: [
                        {
                          heading: 'Conversation',
                          table: {
                            headers: ['Sender', 'Time', 'Message'],
                            rows: messages.map((m) => [
                              m.sender === 'user' ? 'Advocate' : 'KanoonDeck AI',
                              m.timestamp,
                              m.text,
                            ]),
                          },
                        },
                      ],
                    })
                  }
                  accessibilityLabel="Print AI Transcript"
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons name="print-outline" size={21} color={colors.textPrimary} />
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={handleHelp} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Ionicons name="help-circle-outline" size={24} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>
          }
        />

        <ScrollView
          ref={scrollRef}
          style={styles.scrollArea}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {messages.length === 0 ? (
            <>
              {/* Hero Icon */}
              <View style={styles.heroSection}>
                <View style={styles.iconCircle}>
                  <MaterialCommunityIcons name="chip" size={34} color={colors.blue} />
                </View>
                <Text style={styles.title}>Ask KanoonDeck AI</Text>
                <Text style={styles.subtitle}>
                  Get instant answers, summaries, and insights from your case documents.
                </Text>
              </View>

              {/* Try Asking Section */}
              <View style={styles.suggestionsContainer}>
                <Text style={styles.tryAskingLabel}>TRY ASKING:</Text>
                {SUGGESTIONS.map((item) => (
                  <TouchableOpacity
                    key={item}
                    style={styles.suggestionCard}
                    onPress={() => handleSend(item)}
                    activeOpacity={0.7}
                  >
                    <Ionicons
                      name="chatbubble-outline"
                      size={16}
                      color={colors.blue}
                      style={styles.suggestionIcon}
                    />
                    <Text style={styles.suggestionText}>{item}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : (
            <View style={styles.chatList}>
              {messages.map((m) => (
                <View
                  key={m.id}
                  style={[
                    styles.messageBubble,
                    m.sender === 'user' ? styles.userBubble : styles.aiBubble,
                  ]}
                >
                  <Text
                    style={[
                      styles.messageText,
                      m.sender === 'user' ? styles.userMessageText : styles.aiMessageText,
                    ]}
                  >
                    {m.text}
                  </Text>
                  <Text
                    style={[
                      styles.timestampText,
                      m.sender === 'user' ? styles.userTimestamp : styles.aiTimestamp,
                    ]}
                  >
                    {m.timestamp}
                  </Text>
                </View>
              ))}

              {loading && (
                <View style={styles.loadingBubble}>
                  <ActivityIndicator size="small" color={colors.blue} />
                  <Text style={styles.loadingText}>KanoonDeck AI is drafting reply...</Text>
                </View>
              )}
            </View>
          )}
        </ScrollView>

        {/* Bottom Input Field */}
        <View style={styles.inputContainer}>
          <TextInput
            style={styles.textInput}
            placeholder="Ask anything about your cases..."
            placeholderTextColor={colors.textMuted}
            value={prompt}
            onChangeText={setPrompt}
            onSubmitEditing={() => handleSend()}
            returnKeyType="send"
          />
          <TouchableOpacity
            style={styles.sendButton}
            onPress={() => handleSend()}
            activeOpacity={0.8}
            disabled={loading}
          >
            <Ionicons name="send" size={16} color={colors.onPrimary} />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (COLORS: ThemeColors) => ({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  container: {
    flex: 1,
    paddingHorizontal: SPACING.lg,
  },
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: SPACING.xl,
  },
  heroSection: {
    alignItems: 'center' as const,
    marginVertical: SPACING.xl,
    paddingHorizontal: SPACING.md,
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.blueLight,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginBottom: SPACING.lg,
  },
  title: {
    fontSize: 22,
    fontWeight: '800' as const,
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs,
  },
  subtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center' as const,
    lineHeight: 18,
    maxWidth: 280,
  },
  suggestionsContainer: {
    marginTop: SPACING.md,
  },
  tryAskingLabel: {
    fontSize: 11,
    fontWeight: '700' as const,
    color: COLORS.textSecondary,
    letterSpacing: 0.5,
    marginBottom: SPACING.sm,
  },
  suggestionCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  suggestionIcon: {
    marginRight: SPACING.md,
  },
  suggestionText: {
    fontSize: 13,
    fontWeight: '600' as const,
    color: COLORS.textPrimary,
    flex: 1,
  },
  chatList: {
    paddingVertical: SPACING.md,
    gap: SPACING.sm,
  },
  messageBubble: {
    maxWidth: '85%' as const,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
  },
  userBubble: {
    alignSelf: 'flex-end' as const,
    backgroundColor: COLORS.primary,
    borderBottomRightRadius: 2,
  },
  aiBubble: {
    alignSelf: 'flex-start' as const,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderBottomLeftRadius: 2,
  },
  messageText: {
    fontSize: 14,
    lineHeight: 20,
  },
  userMessageText: {
    color: COLORS.onPrimary,
  },
  aiMessageText: {
    color: COLORS.textPrimary,
  },
  timestampText: {
    fontSize: 10,
    marginTop: 4,
    alignSelf: 'flex-end' as const,
  },
  userTimestamp: {
    color: COLORS.textMuted,
  },
  aiTimestamp: {
    color: COLORS.textSecondary,
  },
  loadingBubble: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    alignSelf: 'flex-start' as const,
    backgroundColor: COLORS.surface,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.sm,
  },
  loadingText: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  inputContainer: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    height: 52,
    marginBottom: SPACING.md,
  },
  textInput: {
    flex: 1,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  sendButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.primary,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginLeft: SPACING.sm,
  },
});
