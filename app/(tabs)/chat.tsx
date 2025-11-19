import React, { useCallback, useState } from 'react';
import {
  StyleSheet,
  View,
  TextInput,
  ScrollView,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import EventSource from 'react-native-sse';

interface Message {
  id: string;
  text: string;
  sender: 'user' | 'bot';
  timestamp: Date;
}

export default function ChatScreen() {
  const colorScheme = useColorScheme();

  // Persist a threadId for the session to satisfy AG-UI RunAgentInput
  const [threadId] = useState(
    () => `thread-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );

  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      text: 'Hello! How can I help you today?',
      sender: 'bot',
      timestamp: new Date(),
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);

  const handleSend = useCallback(async () => {
    const trimmed = inputText.trim();
    if (!trimmed || isSending) return;

    // Append the user's message immediately
    const userMsgId = `user-${Date.now()}`;
    setMessages(prev => [
      ...prev,
      { id: userMsgId, text: trimmed, sender: 'user', timestamp: new Date() },
    ]);
    setInputText('');
    setIsSending(true);

    const url = 'http://localhost:8000/ag-ui'; // change to your LAN IP when testing on a device
    
    const runInput = {
      threadId,
      runId: `run-${Date.now()}`,
      messages: [
        {
          id: `msg-${Date.now()}`,
          role: 'user',
          content: trimmed,
        },
      ],
      state: { document: '' },
      tools: [],
      context: [],
      forwardedProps: {},
    };

    let assistantMessageId = 'assistant-message';
    let botText = '';

    try {
      const es = new EventSource(url, {
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        method: 'POST',
        body: JSON.stringify(runInput),
      });

      es.addEventListener('open', () => {
        console.log('Connection opened');
      });

      es.addEventListener('message', (event) => {
        console.log("event: ", event)
        if (!event.data) return;
        try {
          const parsed = JSON.parse(event.data);
          
          switch (parsed.type) {
            case 'TEXT_MESSAGE_START': {
              assistantMessageId = parsed.messageId || 'assistant-message';
              botText = '';
              const newId = assistantMessageId;
              setMessages(prev => [
                ...prev,
                { id: newId, text: '', sender: 'bot', timestamp: new Date() },
              ]);
              break;
            }
            case 'TEXT_MESSAGE_CONTENT': {
              if (!parsed.messageId) break;
              const delta: string | undefined = parsed.delta;
              if (!delta) break;
              botText += delta;
              const targetId = parsed.messageId;
              setMessages(prev => {
                const index = prev.findIndex(m => m.id === targetId && m.sender === 'bot');
                if (index === -1) {
                  return [
                    ...prev,
                    { id: targetId, text: botText, sender: 'bot', timestamp: new Date() },
                  ];
                }
                const updated = [...prev];
                updated[index] = { ...updated[index], text: botText };
                return updated;
              });
              break;
            }
            case 'TEXT_MESSAGE_END': {
              es.close();
              setIsSending(false);
              break;
            }
            case 'error': {
              console.error('Stream error event:', parsed);
              es.close();
              setIsSending(false);
              break;
            }
            default: {
              break;
            }
          }
        } catch (e) {
          console.error('Failed to parse event data:', e);
        }
      });

      es.addEventListener('error', (event) => {
        console.error('EventSource error:', event);
        if (event.type === 'error') {
           es.close();
           setIsSending(false);
        }
      });

    } catch (err) {
      setMessages(prev => [
        ...prev,
        { id: `err-${Date.now()}`, text: String(err), sender: 'bot', timestamp: new Date() },
      ]);
      setIsSending(false);
    }
  }, [inputText, isSending, threadId]);

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}>
        {/* Header */}
        <ThemedView style={styles.header}>
          <ThemedText type="title" style={styles.headerTitle}>
            Chat
          </ThemedText>
          <ThemedText style={styles.headerSubtitle}>AI Assistant</ThemedText>
        </ThemedView>

        {/* Messages */}
        <ScrollView
          style={styles.messagesContainer}
          contentContainerStyle={styles.messagesContent}>
          {messages.map((message) => (
            <View
              key={message.id}
              style={[
                styles.messageBubble,
                message.sender === 'user'
                  ? styles.userMessage
                  : styles.botMessage,
                {
                  backgroundColor:
                    message.sender === 'user'
                      ? Colors[colorScheme ?? 'light'].tint
                      : Colors[colorScheme ?? 'light'].background,
                  borderColor: Colors[colorScheme ?? 'light'].text,
                },
              ]}>
              <ThemedText
                style={[
                  styles.messageText,
                  message.sender === 'user' && styles.userMessageText,
                ]}>
                {message.text}
              </ThemedText>
              <ThemedText
                style={[
                  styles.timestamp,
                  message.sender === 'user' && styles.userTimestamp,
                ]}>
                {message.timestamp.toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </ThemedText>
            </View>
          ))}
        </ScrollView>

        {/* Input */}
        <ThemedView style={styles.inputContainer}>
          <TextInput
            style={[
              styles.input,
              {
                color: Colors[colorScheme ?? 'light'].text,
                backgroundColor: Colors[colorScheme ?? 'light'].background,
                borderColor: Colors[colorScheme ?? 'light'].text + '30',
              },
            ]}
            value={inputText}
            onChangeText={setInputText}
            placeholder="Type a message..."
            placeholderTextColor={Colors[colorScheme ?? 'light'].text + '60'}
            multiline
            maxLength={500}
          />
          <TouchableOpacity
            style={[
              styles.sendButton,
              { backgroundColor: Colors[colorScheme ?? 'light'].tint },
            ]}
            onPress={handleSend}
            disabled={!inputText.trim() || isSending}>
            <IconSymbol
              name="paperplane.fill"
              size={24}
              color="#fff"
            />
          </TouchableOpacity>
        </ThemedView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  keyboardView: {
    flex: 1,
  },
  header: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: 'bold',
  },
  headerSubtitle: {
    fontSize: 14,
    opacity: 0.6,
    marginTop: 4,
  },
  messagesContainer: {
    flex: 1,
  },
  messagesContent: {
    padding: 16,
    gap: 12,
  },
  messageBubble: {
    maxWidth: '80%',
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    marginVertical: 4,
  },
  userMessage: {
    alignSelf: 'flex-end',
    borderBottomRightRadius: 4,
  },
  botMessage: {
    alignSelf: 'flex-start',
    borderBottomLeftRadius: 4,
  },
  messageText: {
    fontSize: 16,
    lineHeight: 22,
  },
  userMessageText: {
    color: '#fff',
  },
  timestamp: {
    fontSize: 11,
    opacity: 0.6,
    marginTop: 4,
  },
  userTimestamp: {
    color: '#fff',
  },
  inputContainer: {
    flexDirection: 'row',
    padding: 12,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
    alignItems: 'flex-end',
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 100,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
