import { SecureStorage } from '../lib/secure-store';

const PAYMENTS_PASSWORD_KEY = 'kanoondeck_payments_password';

export async function hasPaymentPassword(): Promise<boolean> {
  const stored = await SecureStorage.getItem(PAYMENTS_PASSWORD_KEY);
  return Boolean(stored && stored.length > 0);
}

export async function verifyPaymentPassword(input: string): Promise<boolean> {
  const stored = await SecureStorage.getItem(PAYMENTS_PASSWORD_KEY);
  if (!stored) return true;
  return input === stored;
}

export async function setPaymentPassword(password: string): Promise<void> {
  await SecureStorage.setItem(PAYMENTS_PASSWORD_KEY, password);
}

export async function clearPaymentPassword(): Promise<void> {
  await SecureStorage.deleteItem(PAYMENTS_PASSWORD_KEY);
}
