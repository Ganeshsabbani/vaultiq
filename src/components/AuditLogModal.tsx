import React from 'react';
import { Modal, View, Text, StyleSheet, TouchableOpacity, FlatList } from 'react-native';
import { X } from 'lucide-react-native';
import { AuditEntry } from '../database/VectorDatabase';

interface AuditLogModalProps {
  visible: boolean;
  entries: AuditEntry[];
  onClose: () => void;
}

const ACTION_LABELS: Record<string, string> = {
  app_unlocked: 'App unlocked',
  document_saved: 'Document saved to vault',
  document_discarded: 'Scan discarded',
  documents_shared: 'Document(s) shared',
};

export default function AuditLogModal({ visible, entries, onClose }: AuditLogModalProps) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Activity Log</Text>
            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <X size={22} color="#64748B" />
            </TouchableOpacity>
          </View>

          <FlatList
            data={entries}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={<Text style={styles.emptyText}>No activity recorded yet.</Text>}
            renderItem={({ item }) => (
              <View style={styles.entryRow}>
                <View style={styles.entryDot} />
                <View style={styles.entryTextContainer}>
                  <Text style={styles.entryAction}>{ACTION_LABELS[item.action] ?? item.action}</Text>
                  {item.detail ? <Text style={styles.entryDetail}>{item.detail}</Text> : null}
                  <Text style={styles.entryTime}>{new Date(item.createdAt).toLocaleString()}</Text>
                </View>
              </View>
            )}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#F8FAFC',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '80%',
    minHeight: '40%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 18,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  listContent: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    flexGrow: 1,
  },
  emptyText: {
    textAlign: 'center',
    color: '#94A3B8',
    marginTop: 40,
    fontSize: 14,
  },
  entryRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 18,
  },
  entryDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10B981',
    marginTop: 6,
  },
  entryTextContainer: {
    flex: 1,
  },
  entryAction: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  entryDetail: {
    fontSize: 13,
    color: '#475569',
    marginTop: 2,
  },
  entryTime: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 4,
  },
});
