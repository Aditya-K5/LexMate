import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../../theme/tokens';

export interface CalendarDateMarkers {
  hasHearing?: boolean;
  hasTask?: boolean;
}

interface MonthlyCalendarModalProps {
  visible: boolean;
  selectedDate: string; // YYYY-MM-DD
  todayIso: string; // YYYY-MM-DD
  markersByDate?: Record<string, CalendarDateMarkers>;
  onSelectDate: (dateString: string) => void;
  onMonthChange?: (year: number, monthIndexZeroBased: number) => void;
  onClose: () => void;
}

interface GridCell {
  dateString: string;
  dayNumber: number;
  inCurrentMonth: boolean;
}

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

const parseIsoYearMonth = (isoDate: string): { year: number; month: number } => {
  const [y, m] = isoDate.split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m)) {
    const now = new Date();
    return { year: now.getUTCFullYear(), month: now.getUTCMonth() };
  }
  return { year: y, month: m - 1 };
};

const toIsoDate = (year: number, monthIndex: number, day: number): string => {
  const d = new Date(Date.UTC(year, monthIndex, day));
  return d.toISOString().slice(0, 10);
};

const buildMonthGrid = (year: number, monthIndex: number): GridCell[] => {
  const firstDay = new Date(Date.UTC(year, monthIndex, 1));
  const rawDow = firstDay.getUTCDay(); // 0=Sun..6=Sat
  const leadingEmpty = rawDow === 0 ? 6 : rawDow - 1; // Monday-first offset
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const totalCells = Math.ceil((leadingEmpty + daysInMonth) / 7) * 7;

  return Array.from({ length: totalCells }, (_, idx) => {
    const offsetDay = idx - leadingEmpty + 1;
    const cellDate = new Date(Date.UTC(year, monthIndex, offsetDay));
    return {
      dateString: cellDate.toISOString().slice(0, 10),
      dayNumber: cellDate.getUTCDate(),
      inCurrentMonth: cellDate.getUTCMonth() === ((monthIndex % 12) + 12) % 12,
    };
  });
};

export const MonthlyCalendarModal: React.FC<MonthlyCalendarModalProps> = ({
  visible,
  selectedDate,
  todayIso,
  markersByDate = {},
  onSelectDate,
  onMonthChange,
  onClose,
}) => {
  const [{ year, month }, setViewMonth] = useState(() => parseIsoYearMonth(selectedDate));
  const onMonthChangeRef = useRef(onMonthChange);
  onMonthChangeRef.current = onMonthChange;

  useEffect(() => {
    if (visible) {
      const next = parseIsoYearMonth(selectedDate);
      setViewMonth(next);
      onMonthChangeRef.current?.(next.year, next.month);
    }
  }, [visible, selectedDate]);

  const shiftMonth = (delta: number) => {
    const d = new Date(Date.UTC(year, month + delta, 1));
    const nextYear = d.getUTCFullYear();
    const nextMonth = d.getUTCMonth();
    setViewMonth({ year: nextYear, month: nextMonth });
    onMonthChange?.(nextYear, nextMonth);
  };

  const monthTitle = useMemo(() => {
    return new Date(Date.UTC(year, month, 1)).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }, [year, month]);

  const grid = useMemo(() => buildMonthGrid(year, month), [year, month]);

  const handleSelectToday = () => {
    const parsedToday = parseIsoYearMonth(todayIso);
    setViewMonth(parsedToday);
    onSelectDate(todayIso);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
          {/* Top Bar */}
          <View style={styles.headerRow}>
            <TouchableOpacity
              style={styles.navBtn}
              onPress={() => shiftMonth(-1)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Previous Month"
            >
              <Ionicons name="chevron-back" size={18} color={COLORS.textPrimary} />
            </TouchableOpacity>

            <Text style={styles.monthLabel}>{monthTitle}</Text>

            <View style={styles.rightControls}>
              <TouchableOpacity
                style={styles.navBtn}
                onPress={() => shiftMonth(1)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel="Next Month"
              >
                <Ionicons name="chevron-forward" size={18} color={COLORS.textPrimary} />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.closeBtn}
                onPress={onClose}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel="Close Calendar"
              >
                <Ionicons name="close" size={18} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Weekday Headings */}
          <View style={styles.weekdayRow}>
            {WEEKDAY_LABELS.map((day) => (
              <View key={day} style={styles.weekdayCell}>
                <Text style={styles.weekdayText}>{day}</Text>
              </View>
            ))}
          </View>

          {/* Calendar Grid */}
          <View style={styles.grid}>
            {grid.map((cell) => {
              const isSelected = cell.dateString === selectedDate;
              const isToday = cell.dateString === todayIso;
              const markers = markersByDate[cell.dateString];

              return (
                <TouchableOpacity
                  key={cell.dateString}
                  style={styles.daySlot}
                  onPress={() => {
                    onSelectDate(cell.dateString);
                    onClose();
                  }}
                  activeOpacity={0.7}
                >
                  <View
                    style={[
                      styles.dayCircle,
                      isToday && !isSelected && styles.todayCircle,
                      isSelected && styles.selectedCircle,
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayText,
                        !cell.inCurrentMonth && styles.outsideMonthText,
                        isToday && !isSelected && styles.todayText,
                        isSelected && styles.selectedDayText,
                      ]}
                    >
                      {cell.dayNumber}
                    </Text>
                  </View>

                  <View style={styles.dotRow}>
                    {markers?.hasHearing && (
                      <View
                        style={[
                          styles.dot,
                          { backgroundColor: isSelected ? COLORS.blueBadge : COLORS.blue },
                        ]}
                      />
                    )}
                    {markers?.hasTask && (
                      <View
                        style={[
                          styles.dot,
                          { backgroundColor: isSelected ? COLORS.redLight : COLORS.red },
                        ]}
                      />
                    )}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Legend & Actions */}
          <View style={styles.footerRow}>
            <View style={styles.legend}>
              <View style={styles.legendItem}>
                <View style={[styles.dot, { backgroundColor: COLORS.blue }]} />
                <Text style={styles.legendText}>Hearing</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.dot, { backgroundColor: COLORS.red }]} />
                <Text style={styles.legendText}>Deadline</Text>
              </View>
            </View>

            <TouchableOpacity style={styles.todayBtn} onPress={handleSelectToday} activeOpacity={0.75}>
              <Ionicons name="today-outline" size={14} color={COLORS.blue} />
              <Text style={styles.todayBtnText}>Today</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

export const getMonthDateRange = (
  year: number,
  monthIndex: number,
): { fromDate: string; toDate: string } => {
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return {
    fromDate: `${toIsoDate(year, monthIndex, 1)}T00:00:00.000Z`,
    toDate: `${toIsoDate(year, monthIndex, lastDay)}T23:59:59.999Z`,
  };
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 20,
    elevation: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  monthLabel: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  rightControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  navBtn: {
    width: 34,
    height: 34,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekdayRow: {
    flexDirection: 'row',
    marginBottom: SPACING.xs,
  },
  weekdayCell: {
    width: '14.2857%',
    alignItems: 'center',
    paddingVertical: SPACING.xs,
  },
  weekdayText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  daySlot: {
    width: '14.2857%',
    alignItems: 'center',
    paddingVertical: 4,
  },
  dayCircle: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayCircle: {
    backgroundColor: COLORS.blueLight,
    borderWidth: 1,
    borderColor: COLORS.blue,
  },
  selectedCircle: {
    backgroundColor: COLORS.primary,
  },
  dayText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  outsideMonthText: {
    color: COLORS.textMuted,
    fontWeight: '400',
  },
  todayText: {
    color: COLORS.blue,
    fontWeight: '800',
  },
  selectedDayText: {
    color: COLORS.textInverse,
    fontWeight: '800',
  },
  dotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 6,
    gap: 3,
    marginTop: 2,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: RADIUS.full,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.md,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.surfaceSubtle,
  },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  todayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.blueLight,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
  },
  todayBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.blue,
  },
});
