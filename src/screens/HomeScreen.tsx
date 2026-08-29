import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, SafeAreaView, TouchableOpacity, Alert } from 'react-native';
import { Bot, ShieldCheck, ScrollText } from 'lucide-react-native';
import LlamaService, { ExtractedDocument } from '../services/LlamaService';
import ModelManager, { LOCAL_MODEL_PATH, LOCAL_EMBEDDING_MODEL_PATH } from '../services/ModelManager';
import { DocumentService } from '../services/DocumentService';
import { OCRService } from '../services/OCRService';
import VectorDatabase, { AuditEntry, Customer } from '../database/VectorDatabase';
import DocumentReviewModal from '../components/DocumentReviewModal';
import AuditLogModal from '../components/AuditLogModal';
import BottomNavBar, { NavTab } from '../components/BottomNavBar';
import CustomerListView from './CustomerListView';
import CustomerDetailView from './CustomerDetailView';
import ChatView from './ChatView';

type HomeSubView = 'list' | 'detail';

interface PendingReview {
  uri: string;
  rawText: string;
  embedding: number[];
  fields: ExtractedDocument;
  duplicateWarning: string | null;
  customerSuggestions: Customer[];
  selectedCustomerId: number | null;
}

interface SelectedCustomer {
  id: number;
  name: string;
}

export default function HomeScreen() {
  const [isInitializing, setIsInitializing] = useState(true);
  const [isExtracting, setIsExtracting] = useState(false);
  const [status, setStatus] = useState('Initializing Vault...');
  const [pendingReview, setPendingReview] = useState<PendingReview | null>(null);
  const [isSavingReview, setIsSavingReview] = useState(false);
  const [showAuditLog, setShowAuditLog] = useState(false);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [homeSubView, setHomeSubView] = useState<HomeSubView>('list');
  const [selectedCustomer, setSelectedCustomer] = useState<SelectedCustomer | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    setupModel();

    return () => {
      LlamaService.cleanup();
    };
  }, []);

  const setupModel = async () => {
    try {
      setIsInitializing(true);

      const chatExists = await ModelManager.isModelDownloaded(LOCAL_MODEL_PATH);
      const embedExists = await ModelManager.isModelDownloaded(LOCAL_EMBEDDING_MODEL_PATH);

      if (!chatExists || !embedExists) {
        setIsExtracting(true);
        setStatus('Extracting AI Models from Bundle...');
        await ModelManager.extractAllModels();
        setIsExtracting(false);
      }

      setStatus('Initializing Database...');
      await VectorDatabase.init();

      setStatus('Loading AI Models into Memory...');
      await LlamaService.initChat(LOCAL_MODEL_PATH);
      await LlamaService.initEmbedding(LOCAL_EMBEDDING_MODEL_PATH);

      setStatus('AI Model Ready');
      setIsInitializing(false);
    } catch (error) {
      console.error('Setup failed:', error);
      setStatus('Initialization Failed');
      setIsInitializing(false);
    }
  };

  if (isInitializing || isExtracting) {
    return (
      <View style={styles.loadingContainer}>
        <ShieldCheck size={64} color="#10B981" style={{ marginBottom: 20 }} />
        <ActivityIndicator size="large" color="#10B981" />
        <Text style={styles.loadingText}>{status}</Text>
        {isExtracting && (
          <Text style={styles.progressText}>This might take a few moments...</Text>
        )}
      </View>
    );
  }

  const handleUploadDocument = async () => {
    try {
      const uri = await DocumentService.selectFromGallery();
      if (!uri) return;

      setStatus('Extracting Text via OCR...');
      setIsInitializing(true);

      const rawText = await OCRService.extractText(uri);

      setStatus('Understanding Document...');
      const fields = await LlamaService.extractDocumentMetadata(rawText);

      setStatus('Generating Embeddings...');
      const embedding = await LlamaService.generateEmbedding(rawText);

      // A KYC document number attached to the wrong or garbled record is a real
      // compliance problem, so surface it for the agent to check before saving —
      // never insert automatically here.
      let duplicateWarning: string | null = null;
      if (fields.documentNumber) {
        const existing = await VectorDatabase.findByDocumentNumber(fields.documentNumber);
        if (existing) {
          duplicateWarning = `A document with number "${fields.documentNumber}" already exists for ${existing.customerName}. Saving again will create a duplicate record.`;
        }
      }

      // Suggest existing customers this document might belong to, instead of
      // silently creating a new customer record for every scan of the same person.
      const customerSuggestions = await VectorDatabase.searchCustomers(fields.customerName);
      const exactMatch = customerSuggestions.find(
        c => c.name.toLowerCase() === fields.customerName.trim().toLowerCase()
      );

      setPendingReview({
        uri,
        rawText,
        embedding,
        fields,
        duplicateWarning,
        customerSuggestions,
        selectedCustomerId: exactMatch ? exactMatch.id : null,
      });
    } catch (error) {
      console.error('Upload failed', error);
      Alert.alert('Error', 'Failed to upload and process document.');
    } finally {
      setIsInitializing(false);
      setStatus('Initializing Vault...');
    }
  };

  const handleReviewFieldChange = (field: keyof ExtractedDocument, value: string) => {
    setPendingReview(prev => {
      if (!prev) return prev;
      const next = { ...prev, fields: { ...prev.fields, [field]: value } };
      // Editing the name after linking to a suggestion means they no longer
      // intend to use that link — fall back to create-a-new-customer on save.
      if (field === 'customerName') {
        next.selectedCustomerId = null;
      }
      return next;
    });
  };

  const handleSelectCustomer = (customer: Customer | null) => {
    setPendingReview(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        selectedCustomerId: customer ? customer.id : null,
        fields: customer ? { ...prev.fields, customerName: customer.name } : prev.fields,
      };
    });
  };

  const handleDiscardReview = () => {
    if (pendingReview) {
      VectorDatabase.logAudit(
        'document_discarded',
        `${pendingReview.fields.documentType} for ${pendingReview.fields.customerName}`
      ).catch(() => {});
    }
    setPendingReview(null);
  };

  const handleOpenAuditLog = async () => {
    const entries = await VectorDatabase.getAuditLog();
    setAuditEntries(entries);
    setShowAuditLog(true);
  };

  const handleConfirmSave = async () => {
    if (!pendingReview) return;

    setIsSavingReview(true);
    try {
      const { uri, rawText, embedding, fields, selectedCustomerId } = pendingReview;
      const customerName = fields.customerName.trim() || 'Unknown Customer';

      // Reuse the explicitly linked customer if the agent picked one; otherwise
      // resolve by exact name match, creating a new customer record if needed.
      const customerId = selectedCustomerId
        ?? (await VectorDatabase.findOrCreateCustomer(customerName)).id;

      await VectorDatabase.insertDocument({
        customerId,
        customerName,
        documentType: fields.documentType.trim() || 'Unknown',
        documentNumber: fields.documentNumber?.trim() || null,
        metadataJson: JSON.stringify(fields),
        rawText,
        fileUri: uri,
        createdAt: new Date().toISOString(),
      }, embedding);

      await VectorDatabase.logAudit('document_saved', `${fields.documentType} for ${fields.customerName}`);

      Alert.alert('Success', `Vault saved: ${fields.documentType} for ${fields.customerName}`);
      setPendingReview(null);
      setRefreshKey(k => k + 1);
    } catch (error) {
      console.error('Save failed', error);
      Alert.alert('Error', 'Failed to save document to the vault.');
    } finally {
      setIsSavingReview(false);
    }
  };

  const handleSelectCustomerFromList = (customerId: number, customerName: string) => {
    setSelectedCustomer({ id: customerId, name: customerName });
    setHomeSubView('detail');
  };

  const handleSelectTab = (tab: NavTab) => {
    setActiveTab(tab);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <View style={styles.headerTitleContainer}>
          <Bot size={24} color="#10B981" />
          <Text style={styles.headerTitle}>VaultIQ</Text>
        </View>
        <TouchableOpacity onPress={handleOpenAuditLog} hitSlop={8} style={styles.auditButton}>
          <ScrollText size={20} color="#94A3B8" />
        </TouchableOpacity>
      </View>

      <View style={styles.body}>
        {activeTab === 'home' && homeSubView === 'list' && (
          <CustomerListView
            refreshKey={refreshKey}
            onSelectCustomer={handleSelectCustomerFromList}
          />
        )}
        {activeTab === 'home' && homeSubView === 'detail' && selectedCustomer && (
          <CustomerDetailView
            customerId={selectedCustomer.id}
            customerName={selectedCustomer.name}
            refreshKey={refreshKey}
            onBack={() => setHomeSubView('list')}
          />
        )}
        {activeTab === 'chat' && <ChatView />}
      </View>

      <BottomNavBar activeTab={activeTab} onSelectTab={handleSelectTab} onUpload={handleUploadDocument} />

      {pendingReview && (
        <DocumentReviewModal
          visible
          fields={pendingReview.fields}
          onChangeField={handleReviewFieldChange}
          customerSuggestions={pendingReview.customerSuggestions}
          selectedCustomerId={pendingReview.selectedCustomerId}
          onSelectCustomer={handleSelectCustomer}
          duplicateWarning={pendingReview.duplicateWarning}
          lowConfidenceWarning={
            pendingReview.fields.documentType === 'Unknown' || pendingReview.fields.customerName === 'Unknown Customer'
              ? 'Some fields could not be reliably read from the document — please verify before saving.'
              : null
          }
          onSave={handleConfirmSave}
          onDiscard={handleDiscardReview}
          isSaving={isSavingReview}
        />
      )}

      <AuditLogModal
        visible={showAuditLog}
        entries={auditEntries}
        onClose={() => setShowAuditLog(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0F172A', // Slate 900
  },
  body: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#0F172A',
    padding: 20,
  },
  loadingText: {
    marginTop: 20,
    fontSize: 18,
    color: '#F8FAFC',
    textAlign: 'center',
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  progressText: {
    marginTop: 12,
    fontSize: 14,
    color: '#94A3B8',
    fontWeight: '500',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 20,
    backgroundColor: '#0F172A',
  },
  headerTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerTitle: {
    color: '#F8FAFC',
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  auditButton: {
    padding: 4,
  },
});
