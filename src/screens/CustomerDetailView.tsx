import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Image, Alert } from 'react-native';
import { ChevronLeft, Square, SquareCheck, Share2, FileText } from 'lucide-react-native';
import VectorDatabase, { DocumentEntry } from '../database/VectorDatabase';
import { shareDocuments } from '../utils/shareDocuments';

interface CustomerDetailViewProps {
  customerId: number;
  customerName: string;
  onBack: () => void;
  refreshKey: number;
}

export default function CustomerDetailView({ customerId, customerName, onBack, refreshKey }: CustomerDetailViewProps) {
  const [documents, setDocuments] = useState<DocumentEntry[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  const loadDocuments = useCallback(async () => {
    const docs = await VectorDatabase.getDocumentsByCustomer(customerId);
    setDocuments(docs);
  }, [customerId]);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments, refreshKey]);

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

  const handleShare = async (docs: DocumentEntry[]) => {
    const ok = await shareDocuments(docs, `for ${customerName}`);
    if (!ok && docs.length > 0) {
      Alert.alert('Error', 'Failed to share the selected document(s).');
    }
  };

  const handleShareSelected = () => {
    const selectedDocs = documents.filter(d => d.id !== undefined && selectedIds.has(d.id));
    handleShare(selectedDocs);
  };

  const handleShareOne = (doc: DocumentEntry) => {
    handleShare([doc]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.subHeader}>
        <TouchableOpacity onPress={onBack} hitSlop={8} style={styles.backButton}>
          <ChevronLeft size={22} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.subHeaderTitle} numberOfLines={1}>{customerName}</Text>
      </View>

      <FlatList
        data={documents}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <FileText size={40} color="#CBD5E1" />
            <Text style={styles.emptyText}>No documents for this customer yet.</Text>
          </View>
        }
        renderItem={({ item }) => {
          const isSelected = item.id !== undefined && selectedIds.has(item.id);
          return (
            <View style={styles.docRow}>
              <TouchableOpacity
                onPress={() => item.id !== undefined && toggleSelected(item.id)}
                hitSlop={8}
                style={styles.checkbox}
              >
                {isSelected ? <SquareCheck size={22} color="#10B981" /> : <Square size={22} color="#CBD5E1" />}
              </TouchableOpacity>

              <Image source={{ uri: item.fileUri }} style={styles.thumbnail} />

              <View style={styles.docInfo}>
                <Text style={styles.docType} numberOfLines={1}>{item.documentType}</Text>
                {item.documentNumber ? (
                  <Text style={styles.docNumber} numberOfLines={1}>{item.documentNumber}</Text>
                ) : null}
                <Text style={styles.docDate}>{new Date(item.createdAt).toLocaleDateString()}</Text>
              </View>

              <TouchableOpacity onPress={() => handleShareOne(item)} hitSlop={8} style={styles.shareIconButton}>
                <Share2 size={18} color="#64748B" />
              </TouchableOpacity>
            </View>
          );
        }}
      />

      {selectedIds.size > 0 && (
        <View style={styles.shareBar}>
          <Text style={styles.shareBarText}>{selectedIds.size} selected</Text>
          <TouchableOpacity style={styles.shareBarButton} onPress={handleShareSelected} activeOpacity={0.85}>
            <Share2 size={16} color="#FFFFFF" />
            <Text style={styles.shareBarButtonText}>Share Selected</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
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
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 12,
  },
  backButton: {
    padding: 4,
  },
  subHeaderTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 100,
    flexGrow: 1,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 60,
    gap: 12,
  },
  emptyText: {
    color: '#94A3B8',
    fontSize: 14,
    textAlign: 'center',
    paddingHorizontal: 40,
  },
  docRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    padding: 10,
    marginBottom: 10,
    gap: 10,
  },
  checkbox: {
    padding: 2,
  },
  thumbnail: {
    width: 48,
    height: 48,
    borderRadius: 8,
    backgroundColor: '#E2E8F0',
  },
  docInfo: {
    flex: 1,
  },
  docType: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  docNumber: {
    fontSize: 12,
    color: '#475569',
    marginTop: 2,
  },
  docDate: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 2,
  },
  shareIconButton: {
    padding: 6,
  },
  shareBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#0F172A',
    paddingHorizontal: 20,
    paddingVertical: 14,
    paddingBottom: 20,
  },
  shareBarText: {
    color: '#F8FAFC',
    fontWeight: '600',
    fontSize: 14,
  },
  shareBarButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#10B981',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  shareBarButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
});
