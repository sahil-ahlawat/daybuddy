import { Ionicons } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RADII, SPACING, ThemeColors } from '../theme';

const LOGO_IMAGE = require('../../assets/brand/logo.png');

interface PinKeypadProps {
  title: string;
  subtitle: string;
  errorMessage?: string | null;
  busy?: boolean;
  colors: ThemeColors;
  showLogo?: boolean;
  onComplete: (pin: string) => void | Promise<void>;
  onCancel?: () => void;
}

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['cancel', '0', 'back'],
] as const;

export function PinKeypad({
  title,
  subtitle,
  errorMessage,
  busy = false,
  colors,
  showLogo = false,
  onComplete,
  onCancel,
}: PinKeypadProps) {
  const { width } = useWindowDimensions();
  const [digits, setDigits] = useState('');
  const digitsRef = useRef('');

  const handleDigit = (digit: string) => {
    if (busy) return;
    if (digitsRef.current.length >= 4) return;
    const next = `${digitsRef.current}${digit}`;
    digitsRef.current = next;
    setDigits(next);
    if (next.length === 4) {
      Promise.resolve(onComplete(next)).finally(() => {
        digitsRef.current = '';
        setDigits('');
      });
    }
  };

  const handleBackspace = () => {
    if (busy || digitsRef.current.length === 0) return;
    const next = digitsRef.current.slice(0, -1);
    digitsRef.current = next;
    setDigits(next);
  };

  const keySize = width < 360 ? 60 : 70;

  return (
    <View style={styles.keypadWrapper}>
      {showLogo ? (
        <View
          style={[
            styles.logoBadge,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <Image source={LOGO_IMAGE} style={styles.logoImage} resizeMode="contain" />
        </View>
      ) : (
        <View
          style={[
            styles.lockIconCircle,
            {
              backgroundColor: colors.selectedBg,
              borderColor: colors.border,
            },
          ]}
        >
          <Ionicons name="lock-closed-outline" size={24} color={colors.gold} />
        </View>
      )}

      <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
        {title}
      </Text>
      <Text
        style={[
          styles.subtitle,
          { color: errorMessage ? colors.error : colors.secondary },
        ]}
        testID="pin-subtitle"
      >
        {errorMessage || subtitle}
      </Text>

      <View style={styles.dotsRow} accessible accessibilityLabel={`Entered ${digits.length} of 4 digits`}>
        {[0, 1, 2, 3].map((idx) => {
          const filled = idx < digits.length;
          return (
            <View
              key={idx}
              style={[
                styles.dot,
                {
                  borderColor: errorMessage
                    ? colors.error
                    : filled
                      ? colors.gold
                      : colors.border,
                  backgroundColor: filled ? colors.gold : 'transparent',
                },
              ]}
              testID={`pin-dot-${idx}`}
            />
          );
        })}
      </View>

      <View style={styles.padGrid}>
        {KEYPAD_ROWS.map((row, rowIdx) => (
          <View key={rowIdx} style={styles.padRow}>
            {row.map((key) => {
              if (key === 'cancel') {
                if (!onCancel) {
                  return <View key={key} style={{ width: keySize, height: keySize }} />;
                }
                return (
                  <Pressable
                    key={key}
                    onPress={onCancel}
                    style={[styles.keyAction, { width: keySize, height: keySize }]}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel"
                    testID="pin-key-cancel"
                  >
                    <Text style={[styles.cancelText, { color: colors.secondary }]}>
                      Cancel
                    </Text>
                  </Pressable>
                );
              }
              if (key === 'back') {
                return (
                  <Pressable
                    key={key}
                    onPress={handleBackspace}
                    style={[styles.keyAction, { width: keySize, height: keySize }]}
                    accessibilityRole="button"
                    accessibilityLabel="Delete digit"
                    testID="pin-key-backspace"
                  >
                    <Ionicons
                      name="backspace-outline"
                      size={24}
                      color={digits.length > 0 ? colors.text : colors.muted}
                    />
                  </Pressable>
                );
              }
              return (
                <Pressable
                  key={key}
                  onPress={() => handleDigit(key)}
                  style={({ pressed }) => [
                    styles.keyButton,
                    {
                      width: keySize,
                      height: keySize,
                      borderRadius: keySize / 2,
                      backgroundColor: pressed ? colors.selectedBg : colors.surface,
                      borderColor: pressed ? colors.gold : colors.border,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Digit ${key}`}
                  testID={`pin-key-${key}`}
                >
                  <Text style={[styles.keyLabel, { color: colors.text }]}>{key}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

interface PinLockScreenProps {
  colors: ThemeColors;
  onVerifyPin: (pin: string) => Promise<boolean>;
}

export function PinLockScreen({ colors, onVerifyPin }: PinLockScreenProps) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleComplete = async (pin: string) => {
    setBusy(true);
    setError(null);
    try {
      const ok = await onVerifyPin(pin);
      if (!ok) {
        setError('Incorrect PIN. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView
      style={[styles.fullScreen, { backgroundColor: colors.background }]}
      testID="pin-lock-screen"
    >
      <PinKeypad
        title="DayBuddy is locked"
        subtitle="Enter your 4-digit PIN to continue"
        errorMessage={error}
        busy={busy}
        colors={colors}
        showLogo
        onComplete={handleComplete}
      />
    </SafeAreaView>
  );
}

export type PinSetupMode = 'enable' | 'change' | 'disable';

interface PinSetupModalProps {
  visible: boolean;
  mode: PinSetupMode;
  colors: ThemeColors;
  onClose: () => void;
  onVerifyCurrentPin: (pin: string) => Promise<boolean>;
  onSetNewPin: (pin: string) => Promise<void>;
  onDisablePin: () => Promise<void>;
}

function PinSetupBody({
  mode,
  colors,
  onClose,
  onVerifyCurrentPin,
  onSetNewPin,
  onDisablePin,
}: Omit<PinSetupModalProps, 'visible'>) {
  const [step, setStep] = useState<'verify_current' | 'enter_new' | 'confirm_new'>(
    mode === 'enable' ? 'enter_new' : 'verify_current',
  );
  const [firstPin, setFirstPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleComplete = async (pin: string) => {
    setBusy(true);
    setError(null);
    try {
      if (step === 'verify_current') {
        const ok = await onVerifyCurrentPin(pin);
        if (!ok) {
          setError('Incorrect current PIN.');
          return;
        }
        if (mode === 'disable') {
          await onDisablePin();
          onClose();
          return;
        }
        setStep('enter_new');
        return;
      }

      if (step === 'enter_new') {
        setFirstPin(pin);
        setStep('confirm_new');
        return;
      }

      if (step === 'confirm_new') {
        if (pin !== firstPin) {
          setFirstPin('');
          setStep('enter_new');
          setError('PINs did not match. Enter a new PIN.');
          return;
        }
        await onSetNewPin(pin);
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  const title =
    step === 'verify_current'
      ? mode === 'disable'
        ? 'Turn off screen lock'
        : 'Enter current PIN'
      : step === 'enter_new'
        ? mode === 'change'
          ? 'Enter new 4-digit PIN'
          : 'Set 4-digit PIN'
        : 'Confirm your 4-digit PIN';

  const subtitle =
    step === 'verify_current'
      ? 'Verify your current 4-digit PIN'
      : step === 'enter_new'
        ? 'Choose 4 digits to lock DayBuddy'
        : 'Re-enter your 4-digit PIN to confirm';

  return (
    <SafeAreaView
      style={[styles.modalContainer, { backgroundColor: colors.background }]}
      testID="pin-setup-modal"
    >
      <PinKeypad
        key={step}
        title={title}
        subtitle={subtitle}
        errorMessage={error}
        busy={busy}
        colors={colors}
        onComplete={handleComplete}
        onCancel={onClose}
      />
    </SafeAreaView>
  );
}

export function PinSetupModal({
  visible,
  mode,
  colors,
  onClose,
  onVerifyCurrentPin,
  onSetNewPin,
  onDisablePin,
}: PinSetupModalProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      {visible ? (
        <PinSetupBody
          key={mode}
          mode={mode}
          colors={colors}
          onClose={onClose}
          onVerifyCurrentPin={onVerifyCurrentPin}
          onSetNewPin={onSetNewPin}
          onDisablePin={onDisablePin}
        />
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  fullScreen: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 40,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.xl,
  },
  modalContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.xl,
  },
  keypadWrapper: {
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
  },
  logoBadge: {
    width: 72,
    height: 72,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.lg,
  },
  logoImage: {
    width: 46,
    height: 46,
  },
  lockIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.lg,
  },
  title: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '700',
    textAlign: 'center',
  },
  subtitle: {
    marginTop: SPACING.xs,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    minHeight: 20,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: SPACING.lg,
    marginVertical: SPACING.xxl,
  },
  dot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
  },
  padGrid: {
    gap: SPACING.md,
  },
  padRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: SPACING.lg,
  },
  keyButton: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyLabel: {
    fontSize: 26,
    fontWeight: '600',
  },
  keyAction: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADII.pill,
  },
  cancelText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
