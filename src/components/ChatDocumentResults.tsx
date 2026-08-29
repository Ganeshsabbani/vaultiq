import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image } from 'react-native';
import { Square, SquareCheck, Share2 } from 'lucide-react-native';
import { DocumentEntry } from '../database/VectorDatabase';
import { shareDocuments } from '../utils/shareDocuments';

interface ChatDocumentResultsProps {
  documents: DocumentEntry[];
}

export default function ChatDocumentResults({ documents }: ChatDocumentResultsProps) {
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  const toggleSelected = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleShareSelected = () => {
    const selectedDocs = documents.filter(d => d.id !== undefined && selectedIds.has(d.id));
    shareDocuments(selectedDocs, 'from chat');
  };

  return (
    <View style={styles.container}>
      <Text style={styles.header}>
        Found {documents.length} document{documents.length === 1 ? '' : 's'}
      </Text>

      {documents.map((doc) => {
        const isSelected = doc.id !== undefined && selectedIds.has(doc.id);
        return (
          <TouchableOpacity
            key={doc.id}
            style={styles.docRow}
            activeOpacity={0.7}
            onPress={() => doc.id !== undefined && toggleSelected(doc.id)}
          >
            {isSelected ? <SquareCheck size={20} color="#10B981" /> : <Square size={20} color="#CBD5E1" />}
            <Image source={{ uri: doc.fileUri }} style={styles.thumbnail} />
            <View style={styles.docInfo}>
              <Text style={styles.docType} numberOfLines={1}>{doc.documentType}</Text>
              <Text style={styles.docCustomer} numberOfLines={1}>{doc.customerName}</Text>
            </View>
          </TouchableOpacity>
        );
      })}

      {selectedIds.size > 0 && (
        <TouchableOpacity style={styles.shareButton} onPress={handleShareSelected} activeOpacity={0.85}>
          <Share2 size={16} color="#FFFFFF" />
          <Text style={styles.shareButtonText}>Share {selectedIds.size} Selected</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    borderBottomLeftRadius: 4,
    padding: 12,
    marginLeft: 8,
    marginBottom: 8,
    maxWidth: '82%',
    alignSelf: 'flex-start',
  },
  header: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
    marginBottom: 8,
  },
  docRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  thumbnail: {
    width: 36,
    height: 36,
    borderRadius: 6,
    backgroundColor: '#E2E8F0',
  },
  docInfo: {
    flex: 1,
  },
  docType: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  docCustomer: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  shareButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#10B981',
    borderRadius: 10,
    paddingVertical: 9,
    marginTop: 8,
  },
  shareButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
});
