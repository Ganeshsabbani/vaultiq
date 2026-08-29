import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Lock } from 'lucide-react-native';
import SecurityService from '../services/SecurityService';

interface LockScreenProps {
  mode: 'setup' | 'unlock';
  onUnlock: () => void;
}

export default function LockScreen({ mode, onUnlock }: LockScreenProps) {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [step, setStep] = useState<'enter' | 'confirm'>('enter');
  const [error, setError] = useState('');

  const handleSubmit = async () => {
    setError('');

    if (mode === 'unlock') {
      const ok = await SecurityService.verifyPin(pin);
      if (ok) {
        onUnlock();
      } else {
        setError('Incorrect PIN. Try again.');
        setPin('');
      }
      return;
    }

    // Setup flow
    if (step === 'enter') {
      if (pin.length < 4) {
        setError('PIN must be at least 4 digits.');
        return;
      }
      setStep('confirm');
      return;
    }

    if (confirmPin !== pin) {
      setError('PINs do not match. Try again.');
      setPin('');
      setConfirmPin('');
      setStep('enter');
      return;
    }

    await SecurityService.setPin(pin);
    onUnlock();
  };

  const isSetupConfirm = mode === 'setup' && step === 'confirm';
  const title = mode === 'unlock' ? 'Enter PIN' : isSetupConfirm ? 'Confirm PIN' : 'Set Up a PIN';
  const subtitle =
    mode === 'unlock'
      ? 'This vault holds sensitive KYC data — enter your PIN to continue.'
      : isSetupConfirm
        ? 'Re-enter the PIN to confirm.'
        : 'Protect this vault with a PIN before you start scanning documents.';

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.iconCircle}>
        <Lock size={32} color="#10B981" />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.subtitle}>{subtitle}</Text>

      <TextInput
        style={styles.pinInput}
        value={isSetupConfirm ? confirmPin : pin}
        onChangeText={isSetupConfirm ? setConfirmPin : setPin}
        placeholder="••••"
        placeholderTextColor="#475569"
        keyboardType="number-pad"
        secureTextEntry
        maxLength={8}
        autoFocus
      />

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <TouchableOpacity style={styles.submitButton} onPress={handleSubmit} activeOpacity={0.85}>
        <Text style={styles.submitButtonText}>
          {mode === 'unlock' ? 'Unlock' : isSetupConfirm ? 'Confirm & Set PIN' : 'Continue'}
        </Text>
      </TouchableOpacity>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#064E3B',
    borderWidth: 1,
    borderColor: '#059669',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: '#F8FAFC',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: '#94A3B8',
    textAlign: 'center',
    marginBottom: 32,
    lineHeight: 20,
  },
  pinInput: {
    width: '100%',
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 12,
    paddingVertical: 16,
    paddingHorizontal: 20,
    fontSize: 24,
    letterSpacing: 8,
    textAlign: 'center',
    color: '#F8FAFC',
    marginBottom: 12,
  },
  errorText: {
    color: '#F87171',
    fontSize: 13,
    marginBottom: 12,
    textAlign: 'center',
  },
  submitButton: {
    width: '100%',
    backgroundColor: '#10B981',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  submitButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 16,
  },
});
