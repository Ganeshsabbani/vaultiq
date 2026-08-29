import React from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { TriangleAlert, X, Check, UserCheck } from 'lucide-react-native';
import { ExtractedDocument } from '../services/LlamaService';
import { Customer } from '../database/VectorDatabase';

interface DocumentReviewModalProps {
  visible: boolean;
  fields: ExtractedDocument;
  onChangeField: (field: keyof ExtractedDocument, value: string) => void;
  customerSuggestions: Customer[];
  selectedCustomerId: number | null;
  onSelectCustomer: (customer: Customer | null) => void;
  duplicateWarning: string | null;
  lowConfidenceWarning: string | null;
  onSave: () => void;
  onDiscard: () => void;
  isSaving: boolean;
}

function FormField({
  label,
  value,
  onChangeText,
  placeholder,
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
}) {
  return (
    <View style={styles.fieldContainer}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={styles.fieldInput}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#94A3B8"
      />
    </View>
  );
}

export default function DocumentReviewModal({
  visible,
  fields,
  onChangeField,
  customerSuggestions,
  selectedCustomerId,
  onSelectCustomer,
  duplicateWarning,
  lowConfidenceWarning,
  onSave,
  onDiscard,
  isSaving,
}: DocumentReviewModalProps) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onDiscard}>
      <View style={styles.overlay}>
        <KeyboardAvoidingView
          style={styles.sheet}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Review Document</Text>
            <TouchableOpacity onPress={onDiscard} hitSlop={8}>
              <X size={22} color="#64748B" />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} keyboardShouldPersistTaps="handled">
            {lowConfidenceWarning && (
              <View style={[styles.warningBanner, styles.warningBannerAmber]}>
                <TriangleAlert size={18} color="#B45309" />
                <Text style={styles.warningTextAmber}>{lowConfidenceWarning}</Text>
              </View>
            )}
            {duplicateWarning && (
              <View style={[styles.warningBanner, styles.warningBannerRed]}>
                <TriangleAlert size={18} color="#B91C1C" />
                <Text style={styles.warningTextRed}>{duplicateWarning}</Text>
              </View>
            )}

            <FormField
              label="Document Type"
              value={fields.documentType}
              onChangeText={(v) => onChangeField('documentType', v)}
              placeholder="e.g. PAN Card"
            />
            <FormField
              label="Customer Name"
              value={fields.customerName}
              onChangeText={(v) => onChangeField('customerName', v)}
              placeholder="Full name"
            />

            {selectedCustomerId ? (
              <TouchableOpacity
                style={styles.linkedBanner}
                onPress={() => onSelectCustomer(null)}
                activeOpacity={0.7}
              >
                <UserCheck size={16} color="#047857" />
                <Text style={styles.linkedBannerText}>
                  Linked to existing customer — tap to unlink and create a new one instead
                </Text>
              </TouchableOpacity>
            ) : (
              customerSuggestions.length > 0 && (
                <View style={styles.suggestionsContainer}>
                  <Text style={styles.suggestionsLabel}>Possible existing matches — tap to link instead of creating a duplicate</Text>
                  <View style={styles.suggestionChips}>
                    {customerSuggestions.map((c) => (
                      <TouchableOpacity
                        key={c.id}
                        style={styles.chip}
                        onPress={() => onSelectCustomer(c)}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.chipText}>{c.name}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              )
            )}

            <FormField
              label="Document Number"
              value={fields.documentNumber ?? ''}
              onChangeText={(v) => onChangeField('documentNumber', v)}
              placeholder="e.g. INKPS9575P"
            />
            <FormField
              label="Father's / Spouse's Name"
              value={fields.fatherOrSpouseName ?? ''}
              onChangeText={(v) => onChangeField('fatherOrSpouseName', v)}
              placeholder="Optional"
            />
            <FormField
              label="Date of Birth"
              value={fields.dateOfBirth ?? ''}
              onChangeText={(v) => onChangeField('dateOfBirth', v)}
              placeholder="DD/MM/YYYY"
            />
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity style={styles.discardButton} onPress={onDiscard} disabled={isSaving}>
              <Text style={styles.discardButtonText}>Discard</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.saveButton} onPress={onSave} disabled={isSaving}>
              <Check size={18} color="#FFFFFF" />
              <Text style={styles.saveButtonText}>{isSaving ? 'Saving...' : 'Save to Vault'}</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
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
    maxHeight: '85%',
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
  body: {
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
  },
  warningBannerAmber: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  warningBannerRed: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  warningTextAmber: {
    flex: 1,
    color: '#92400E',
    fontSize: 13,
    lineHeight: 18,
  },
  warningTextRed: {
    flex: 1,
    color: '#991B1B',
    fontSize: 13,
    lineHeight: 18,
  },
  linkedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 10,
    padding: 10,
    marginTop: -8,
    marginBottom: 16,
  },
  linkedBannerText: {
    flex: 1,
    color: '#047857',
    fontSize: 12,
    lineHeight: 16,
  },
  suggestionsContainer: {
    marginTop: -8,
    marginBottom: 16,
  },
  suggestionsLabel: {
    fontSize: 12,
    color: '#64748B',
    marginBottom: 8,
  },
  suggestionChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  chipText: {
    fontSize: 13,
    color: '#334155',
    fontWeight: '500',
  },
  fieldContainer: {
    marginBottom: 16,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
    marginBottom: 6,
  },
  fieldInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: '#0F172A',
  },
  footer: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  discardButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  discardButtonText: {
    color: '#475569',
    fontWeight: '600',
    fontSize: 15,
  },
  saveButton: {
    flex: 2,
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: '#10B981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
});
