const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DISPLAY_DATE_RE = /^(\d{2})\/(\d{2})\/(\d{4})$/;

const isValidCalendarDate = (year: number, month: number, day: number): boolean => {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
};

/**
 * Return the local calendar date formatted as YYYY-MM-DD (avoiding UTC day-shift bugs).
 */
export const getLocalTodayIso = (reference: Date = new Date()): string => {
  const year = reference.getFullYear();
  const month = String(reference.getMonth() + 1).padStart(2, '0');
  const day = String(reference.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Return the local calendar date formatted as DD/MM/YYYY.
 */
export const getLocalTodayDisplay = (reference: Date = new Date()): string =>
  isoToDisplayDate(getLocalTodayIso(reference));

/**
 * Format an ISO date, timestamp, or Date instance as DD/MM/YYYY (or "—" when missing/invalid).
 */
export const formatDateDDMMYYYY = (value?: string | Date | null): string => {
  if (!value) return '—';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    const isoMatch = ISO_DATE_RE.exec(trimmed);
    if (isoMatch) {
      return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
    }
    if (DISPLAY_DATE_RE.test(trimmed)) {
      return trimmed;
    }
  }
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  const day = String(parsed.getDate()).padStart(2, '0');
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const year = parsed.getFullYear();
  return `${day}/${month}/${year}`;
};

/**
 * Convert an ISO date/timestamp into DD/MM/YYYY for text input fields (returns "" if empty).
 */
export const isoToDisplayDate = (value?: string | null): string => {
  if (!value?.trim()) return '';
  const formatted = formatDateDDMMYYYY(value);
  return formatted === '—' ? '' : formatted;
};

/**
 * Parse a user-entered DD/MM/YYYY (or internal YYYY-MM-DD) string into YYYY-MM-DD,
 * returning null when invalid.
 */
export const parseDisplayDateToIso = (input: string): string | null => {
  const trimmed = input.trim();
  const displayMatch = DISPLAY_DATE_RE.exec(trimmed);
  if (displayMatch) {
    const day = Number.parseInt(displayMatch[1], 10);
    const month = Number.parseInt(displayMatch[2], 10);
    const year = Number.parseInt(displayMatch[3], 10);
    if (!isValidCalendarDate(year, month, day)) return null;
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  const isoMatch = ISO_DATE_RE.exec(trimmed);
  if (isoMatch) {
    const year = Number.parseInt(isoMatch[1], 10);
    const month = Number.parseInt(isoMatch[2], 10);
    const day = Number.parseInt(isoMatch[3], 10);
    if (!isValidCalendarDate(year, month, day)) return null;
    return trimmed;
  }

  return null;
};

/**
 * Normalize a date input (YYYY-MM-DD, DD/MM/YYYY, or full ISO string) into an ISO timestamp
 * anchored at 10:00:00.000Z when only a calendar date is provided.
 */
export const normalizeHearingIso = (value: string): string => {
  const trimmed = value.trim();
  if (trimmed.includes('T')) return trimmed;
  const iso = parseDisplayDateToIso(trimmed) ?? trimmed.slice(0, 10);
  return `${iso}T10:00:00.000Z`;
};
