import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, TextInput, TouchableOpacity, RefreshControl } from 'react-native';
import { Search, User, FileText, ChevronRight } from 'lucide-react-native';
import VectorDatabase, { CustomerSummary } from '../database/VectorDatabase';

interface CustomerListViewProps {
  onSelectCustomer: (customerId: number, customerName: string) => void;
  refreshKey: number;
}

function formatRelativeDate(iso: string | null): string {
  if (!iso) return 'No documents yet';
  const date = new Date(iso);
  const diffMs = Date.now() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;
  return date.toLocaleDateString();
}

export default function CustomerListView({ onSelectCustomer, refreshKey }: CustomerListViewProps) {
  const [query, setQuery] = useState('');
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const loadCustomers = useCallback(async (searchQuery: string) => {
    setIsLoading(true);
    const results = await VectorDatabase.getCustomerSummaries(searchQuery);
    setCustomers(results);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    loadCustomers(query);
  }, [refreshKey]);

  useEffect(() => {
    const timeout = setTimeout(() => loadCustomers(query), 250);
    return () => clearTimeout(timeout);
  }, [query]);

  return (
    <View style={styles.container}>
      <View style={styles.searchContainer}>
        <Search size={18} color="#94A3B8" />
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder="Search customers..."
          placeholderTextColor="#94A3B8"
        />
      </View>

      <FlatList
        data={customers}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={isLoading} onRefresh={() => loadCustomers(query)} tintColor="#10B981" />
        }
        ListEmptyComponent={
          !isLoading ? (
            <View style={styles.emptyContainer}>
              <User size={40} color="#CBD5E1" />
              <Text style={styles.emptyText}>
                {query ? 'No customers match your search.' : 'No customers yet — upload a document to get started.'}
              </Text>
            </View>
          ) : null
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.card}
            activeOpacity={0.7}
            onPress={() => onSelectCustomer(item.id, item.name)}
          >
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{item.name.charAt(0).toUpperCase()}</Text>
            </View>
            <View style={styles.cardContent}>
              <Text style={styles.cardName} numberOfLines={1}>{item.name}</Text>
              <View style={styles.cardMetaRow}>
                <FileText size={13} color="#64748B" />
                <Text style={styles.cardMeta}>
                  {item.documentCount} document{item.documentCount === 1 ? '' : 's'} · {formatRelativeDate(item.lastDocumentAt)}
                </Text>
              </View>
            </View>
            <ChevronRight size={20} color="#CBD5E1" />
          </TouchableOpacity>
        )}
      />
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
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 20,
    marginTop: 20,
    marginBottom: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: '#0F172A',
    padding: 0,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingBottom: 24,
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
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    gap: 12,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#064E3B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#34D399',
    fontSize: 17,
    fontWeight: '700',
  },
  cardContent: {
    flex: 1,
  },
  cardName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
    marginBottom: 4,
  },
  cardMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardMeta: {
    fontSize: 12,
    color: '#64748B',
  },
});
