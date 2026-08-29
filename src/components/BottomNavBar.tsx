import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { House, MessageCircle, FolderOpen } from 'lucide-react-native';

export type NavTab = 'home' | 'chat';

interface BottomNavBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onUpload: () => void;
}

export default function BottomNavBar({ activeTab, onSelectTab, onUpload }: BottomNavBarProps) {
  return (
    <View style={styles.container}>
      <TouchableOpacity style={styles.item} onPress={() => onSelectTab('home')} activeOpacity={0.7}>
        <House size={22} color={activeTab === 'home' ? '#10B981' : '#94A3B8'} />
        <Text style={[styles.label, activeTab === 'home' && styles.labelActive]}>Home</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.uploadItem} onPress={onUpload} activeOpacity={0.85}>
        <View style={styles.uploadIconCircle}>
          <FolderOpen size={22} color="#FFFFFF" />
        </View>
        <Text style={styles.uploadLabel}>Upload KYC</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.item} onPress={() => onSelectTab('chat')} activeOpacity={0.7}>
        <MessageCircle size={22} color={activeTab === 'chat' ? '#10B981' : '#94A3B8'} />
        <Text style={[styles.label, activeTab === 'chat' && styles.labelActive]}>Chat</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-around',
    backgroundColor: '#0F172A',
    paddingTop: 10,
    paddingBottom: 22,
    paddingHorizontal: 16,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  item: {
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    minWidth: 64,
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    color: '#94A3B8',
  },
  labelActive: {
    color: '#10B981',
  },
  uploadItem: {
    alignItems: 'center',
    gap: 4,
    marginTop: -22,
  },
  uploadIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#10B981',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: '#0F172A',
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
    elevation: 6,
  },
  uploadLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#10B981',
  },
});
