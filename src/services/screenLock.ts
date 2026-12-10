import * as Crypto from 'expo-crypto';
import { ScreenLockConfig } from '../domain/types';

const PIN_REGEX = /^\d{4}$/;

export function isValidPin(pin: string): boolean {
  return PIN_REGEX.test(pin);
}

export async function hashPin(pin: string, salt: string): Promise<string> {
  return Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${salt}:${pin}:daybuddy-pin-v1`,
  );
}

export async function createScreenLockConfig(pin: string): Promise<ScreenLockConfig> {
  if (!isValidPin(pin)) {
    throw new Error('PIN must be exactly 4 digits.');
  }
  const salt = Crypto.randomUUID();
  const pinHash = await hashPin(pin, salt);
  return {
    enabled: true,
    pinHash,
    salt,
  };
}

export async function verifyScreenLockPin(
  pin: string,
  config: ScreenLockConfig | null | undefined,
): Promise<boolean> {
  if (!config || !config.enabled || !config.pinHash || !config.salt) {
    return false;
  }
  if (!isValidPin(pin)) {
    return false;
  }
  const candidate = await hashPin(pin, config.salt);
  return candidate === config.pinHash;
}
