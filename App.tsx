import React, { useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import HomeScreen from './src/screens/HomeScreen';
import LockScreen from './src/screens/LockScreen';
import SecurityService, { AUTO_LOCK_TIMEOUT_MS } from './src/services/SecurityService';
import VectorDatabase from './src/database/VectorDatabase';

function App(): React.JSX.Element {
  const [pinSet, setPinSet] = useState<boolean | null>(null);
  const [isLocked, setIsLocked] = useState(true);
  const backgroundedAt = useRef<number | null>(null);

  useEffect(() => {
    SecurityService.isPinSet().then(setPinSet);
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'background' || nextState === 'inactive') {
        backgroundedAt.current = Date.now();
      } else if (nextState === 'active') {
        if (backgroundedAt.current && Date.now() - backgroundedAt.current > AUTO_LOCK_TIMEOUT_MS) {
          setIsLocked(true);
        }
        backgroundedAt.current = null;
      }
    });
    return () => subscription.remove();
  }, []);

  const handleUnlock = () => {
    setIsLocked(false);
    setPinSet(true);
    VectorDatabase.logAudit('app_unlocked').catch(() => {});
  };

  return (
    <SafeAreaProvider>
      {/* HomeScreen stays mounted across lock/unlock so the loaded LLM contexts
          and DB connection survive auto-lock — reloading an ~800MB model on
          every background/foreground cycle would make the lock feature unusable. */}
      <HomeScreen />
      {pinSet !== null && isLocked && (
        <View style={styles.lockOverlay}>
          <LockScreen mode={pinSet ? 'unlock' : 'setup'} onUnlock={handleUnlock} />
        </View>
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  lockOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
});

export default App;
