import { Pressable, StyleSheet, Text } from 'react-native';

export const colors = {
  background: '#0f1115',
  card: '#171a21',
  border: '#262b36',
  text: '#e8eaf0',
  muted: '#9aa3b2',
  accent: '#4f7cff',
  success: '#7ee2a8',
  danger: '#ff8a80',
  warning: '#ffd166',
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        variant === 'secondary' && styles.secondary,
        variant === 'danger' && styles.danger,
        (pressed || disabled) && styles.dimmed,
      ]}
    >
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

export const text = StyleSheet.create({
  body: { color: colors.text, fontSize: 16, lineHeight: 22 },
  muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  success: { color: colors.success, fontSize: 18, fontWeight: '600' },
  warning: { color: colors.warning, fontSize: 14, lineHeight: 20 },
  error: { color: colors.danger, fontSize: 16, lineHeight: 22 },
  big: { color: colors.text, fontSize: 28, fontWeight: '700' },
});

const styles = StyleSheet.create({
  button: { backgroundColor: colors.accent, borderRadius: 10, paddingVertical: 14, alignItems: 'center' },
  secondary: { backgroundColor: '#2a3040' },
  danger: { backgroundColor: '#c2453a' },
  dimmed: { opacity: 0.6 },
  label: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
