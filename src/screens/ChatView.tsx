import React, { useState, useCallback } from 'react';
import { StyleSheet, Platform, KeyboardAvoidingView } from 'react-native';
import { GiftedChat, IMessage, Message, Bubble, InputToolbar } from 'react-native-gifted-chat';
import LlamaService from '../services/LlamaService';
import VectorDatabase, { DocumentEntry } from '../database/VectorDatabase';
import ChatDocumentResults from '../components/ChatDocumentResults';

const AI_USER = {
  _id: 2,
  name: 'Vault AI',
  avatar: 'https://ui-avatars.com/api/?name=AI&background=0F172A&color=10B981',
};

// Extends IMessage so a matched-documents result set can ride alongside a
// normal chat message and be rendered as an interactive card instead of text.
interface VaultMessage extends IMessage {
  documents?: DocumentEntry[];
}

export default function ChatView() {
  const [messages, setMessages] = useState<VaultMessage[]>([
    {
      _id: 1,
      text: 'Hello! I am your Secure AI Vault Companion. I can help you search and organize KYC documents instantly. How can I assist you today?',
      createdAt: new Date(),
      user: AI_USER,
    },
  ]);
  const [isGenerating, setIsGenerating] = useState(false);

  const onSend = useCallback(async (newMessages: VaultMessage[] = []) => {
    setMessages(previousMessages => GiftedChat.append(previousMessages, newMessages));

    const userMessage = newMessages[0].text;
    setIsGenerating(true);

    const aiMessageId = Math.random().toString();
    const initialAiMessage: VaultMessage = {
      _id: aiMessageId,
      text: '',
      createdAt: new Date(),
      user: AI_USER,
    };

    setMessages(previousMessages => GiftedChat.append(previousMessages, [initialAiMessage]));

    let currentResponse = '';

    try {
      // 1. Check the message directly against real customer records first —
      // more reliable than the LLM's one-shot extraction, which in testing
      // sometimes missed a name that was plainly stated (returned null for
      // "Show me Vanita documents"). Grounding against actual data sidesteps
      // that inconsistency for the common case of a clear name mention.
      const mentionedCustomers = await VectorDatabase.findCustomersMentionedInText(userMessage);
      console.log('Customers directly matched in message:', mentionedCustomers.map(c => c.name));

      const filter = await LlamaService.parseQueryFilter(userMessage);
      console.log('Chat query filter:', filter);

      let matchedDocs: DocumentEntry[] = [];

      if (mentionedCustomers.length === 1) {
        // Unambiguous — go straight to their real records rather than a
        // name-string search, optionally narrowed by an LLM-extracted type.
        matchedDocs = await VectorDatabase.getDocumentsByCustomer(mentionedCustomers[0].id);
        if (filter.documentType) {
          matchedDocs = matchedDocs.filter(d => d.documentType === filter.documentType);
        }
        console.log(`Direct customer match: ${matchedDocs.length} doc(s) for ${mentionedCustomers[0].name}`);
      } else {
        // Ambiguous (multiple family members share a name token) or nothing
        // directly matched — fall back to the LLM-parsed filter. When the
        // match was ambiguous, don't reuse the raw message text as a name
        // filter (it would just re-introduce the same ambiguity via LIKE).
        const effectiveName = mentionedCustomers.length > 1 ? null : filter.customerName;
        if (effectiveName || filter.documentType) {
          matchedDocs = await VectorDatabase.searchByMetadata({ customerName: effectiveName, documentType: filter.documentType }, 5);
          console.log(`Metadata search for filter matched ${matchedDocs.length} doc(s)`);
        }
      }

      // 2. Fall back to semantic vector search only when nothing else matched.
      if (matchedDocs.length === 0) {
        const queryEmbedding = await LlamaService.generateEmbedding(userMessage);
        matchedDocs = await VectorDatabase.searchSimilarDocuments(queryEmbedding, 2);
        console.log(`Vector search matched ${matchedDocs.length} doc(s)`);
      }

      if (matchedDocs.length > 0) {
        // Retrieval is a deterministic lookup we already trust — routing the
        // confirmation through the LLM's free-text generation is both slower
        // and unreliable: even with an explicit authorization system prompt,
        // this 1B model still sometimes refuses ("I cannot provide access to
        // personal documents") despite the matched context sitting right there.
        // Skip generation entirely for this case and state the result directly;
        // the interactive card below is what actually carries the documents.
        currentResponse = `Found ${matchedDocs.length} document${matchedDocs.length === 1 ? '' : 's'} matching your request:`;
        setMessages(previousMessages =>
          previousMessages.map(msg =>
            msg._id === aiMessageId ? { ...msg, text: currentResponse } : msg
          )
        );

        const resultsMessage: VaultMessage = {
          _id: Math.random().toString(),
          text: '',
          createdAt: new Date(),
          user: AI_USER,
          documents: matchedDocs,
        };
        setMessages(previousMessages => GiftedChat.append(previousMessages, [resultsMessage]));
      } else {
        // No deterministic match — fall back to the LLM for open-ended
        // conversation (general questions, "no results" explanations, etc).
        const systemPrompt =
          'You are an on-device assistant for a banking/loan agent\'s own private document vault, running ' +
          'entirely locally on their phone. No document in the vault matched this request. Let the agent know ' +
          'nothing was found and suggest they check the spelling or upload the document first.';

        await LlamaService.chatCompletion(
          [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userMessage },
          ],
          (token) => {
            currentResponse += token;

            setMessages(previousMessages =>
              previousMessages.map(msg =>
                msg._id === aiMessageId
                  ? { ...msg, text: currentResponse }
                  : msg
              )
            );
          }
        );
      }

    } catch (error) {
      console.error('Generation failed:', error);
      setMessages(previousMessages =>
        previousMessages.map(msg =>
          msg._id === aiMessageId
            ? { ...msg, text: 'Sorry, I encountered an error generating a response.' }
            : msg
        )
      );
    } finally {
      setIsGenerating(false);
    }
  }, []);

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <GiftedChat
        messages={messages}
        onSend={messages => onSend(messages)}
        user={{ _id: 1, name: 'User' }}
        isTyping={isGenerating}
        renderMessage={props => {
          const documents = (props.currentMessage as VaultMessage | undefined)?.documents;
          if (documents && documents.length > 0) {
            return <ChatDocumentResults documents={documents} />;
          }
          return <Message {...props} />;
        }}
        renderBubble={props => (
          <Bubble
            {...props}
            wrapperStyle={{ left: styles.bubbleLeft, right: styles.bubbleRight }}
            textStyle={{ left: styles.bubbleTextLeft, right: styles.bubbleTextRight }}
          />
        )}
        renderInputToolbar={props => (
          <InputToolbar {...props} containerStyle={styles.inputToolbar} />
        )}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  bubbleLeft: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    borderBottomLeftRadius: 4,
    padding: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  bubbleRight: {
    backgroundColor: '#10B981',
    borderRadius: 16,
    borderBottomRightRadius: 4,
    padding: 4,
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  bubbleTextLeft: {
    color: '#334155',
  },
  bubbleTextRight: {
    color: '#FFFFFF',
  },
  inputToolbar: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 4,
    paddingBottom: Platform.OS === 'ios' ? 8 : 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 4,
  },
});
