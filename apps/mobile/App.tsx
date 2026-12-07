import { useCallback, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Device from 'expo-device';
import { parsePairingUrl, type PairingPayload } from '@photodock/shared';
import { sayHello } from './src/api';

type Screen =
  | { kind: 'home' }
  | { kind: 'scanning' }
  | { kind: 'connecting'; pairing: PairingPayload }
  | { kind: 'connected'; pairing: PairingPayload; serverName: string }
  | { kind: 'error'; message: string };

export default function App() {
  const [screen, setScreen] = useState<Screen>({ kind: 'home' });
  const [permission, requestPermission] = useCameraPermissions();
  // Avoid handling the same QR code repeatedly while the camera still sees it.
  const handled = useRef(false);

  const startScan = useCallback(async () => {
    const result = permission?.granted ? permission : await requestPermission();
    if (!result.granted) {
      setScreen({ kind: 'error', message: 'Camera permission is needed to scan the QR code.' });
      return;
    }
    handled.current = false;
    setScreen({ kind: 'scanning' });
  }, [permission, requestPermission]);

  const onScanned = useCallback(async ({ data }: BarcodeScanningResult) => {
    if (handled.current) return;
    handled.current = true;

    const parsed = parsePairingUrl(data);
    if (!parsed.ok) {
      setScreen({ kind: 'error', message: parsed.message });
      return;
    }
    setScreen({ kind: 'connecting', pairing: parsed.value });

    const deviceName = Device.deviceName ?? Device.modelName ?? 'My phone';
    const platform = Platform.OS === 'android' || Platform.OS === 'ios' ? Platform.OS : 'other';
    const result = await sayHello(parsed.value, { deviceName, platform });
    setScreen(
      result.ok
        ? { kind: 'connected', pairing: parsed.value, serverName: result.serverName }
        : { kind: 'error', message: result.message },
    );
  }, []);

  if (screen.kind === 'scanning') {
    return (
      <View style={styles.fill}>
        <CameraView
          style={styles.fill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={onScanned}
        />
        <View style={styles.scanOverlay}>
          <Text style={styles.scanHint}>Point at the QR code shown on your computer</Text>
          <Button label="Cancel" onPress={() => setScreen({ kind: 'home' })} variant="secondary" />
        </View>
        <StatusBar style="light" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <Text style={styles.title}>PhotoDock</Text>
      <Text style={styles.subtitle}>Move your photos to your computer and free up space.</Text>

      <View style={styles.card}>
        {screen.kind === 'home' && (
          <>
            <Text style={styles.body}>
              Open the desktop app, connect this phone to the same Wi‑Fi and scan the QR code.
            </Text>
            <Button label="Scan QR code" onPress={startScan} />
          </>
        )}
        {screen.kind === 'connecting' && (
          <Text style={styles.body}>Connecting to {screen.pairing.name}…</Text>
        )}
        {screen.kind === 'connected' && (
          <>
            <Text style={styles.success}>Connected to {screen.serverName}</Text>
            <Text style={styles.muted}>
              {screen.pairing.host}:{screen.pairing.port}
            </Text>
            <Button label="Scan another QR code" onPress={startScan} variant="secondary" />
          </>
        )}
        {screen.kind === 'error' && (
          <>
            <Text style={styles.error}>{screen.message}</Text>
            <Button label="Try again" onPress={startScan} />
          </>
        )}
      </View>
    </View>
  );
}

function Button({
  label,
  onPress,
  variant = 'primary',
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary';
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        variant === 'secondary' && styles.buttonSecondary,
        pressed && styles.buttonPressed,
      ]}
    >
      <Text style={styles.buttonLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  container: { flex: 1, backgroundColor: '#0f1115', padding: 24, paddingTop: 72, gap: 8 },
  title: { color: '#e8eaf0', fontSize: 32, fontWeight: '700' },
  subtitle: { color: '#9aa3b2', fontSize: 16, marginBottom: 24 },
  card: { backgroundColor: '#171a21', borderColor: '#262b36', borderWidth: 1, borderRadius: 12, padding: 20, gap: 16 },
  body: { color: '#e8eaf0', fontSize: 16, lineHeight: 22 },
  muted: { color: '#9aa3b2', fontSize: 14 },
  success: { color: '#7ee2a8', fontSize: 18, fontWeight: '600' },
  error: { color: '#ff8a80', fontSize: 16, lineHeight: 22 },
  button: { backgroundColor: '#4f7cff', borderRadius: 10, paddingVertical: 14, alignItems: 'center' },
  buttonSecondary: { backgroundColor: '#2a3040' },
  buttonPressed: { opacity: 0.8 },
  buttonLabel: { color: '#fff', fontSize: 16, fontWeight: '600' },
  scanOverlay: { position: 'absolute', left: 24, right: 24, bottom: 48, gap: 16 },
  scanHint: { color: '#fff', fontSize: 16, textAlign: 'center', backgroundColor: 'rgba(0,0,0,0.55)', padding: 12, borderRadius: 10 },
});
