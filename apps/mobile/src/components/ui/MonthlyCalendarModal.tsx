import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../theme/useTheme';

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
const YEARS_PER_PAGE = 12;
const MIN_CALENDAR_YEAR = 1900;
const MAX_CALENDAR_YEAR = 2100;

const getDecadePageStart = (targetYear: number): number => {
  const clamped = Math.min(Math.max(targetYear, MIN_CALENDAR_YEAR), MAX_CALENDAR_YEAR);
  return Math.max(
    MIN_CALENDAR_YEAR,
    Math.min(MAX_CALENDAR_YEAR - YEARS_PER_PAGE + 1, clamped - 4),
  );
};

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
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [{ year, month }, setViewMonth] = useState(() => parseIsoYearMonth(selectedDate));
  const [pickerMode, setPickerMode] = useState<'days' | 'years'>('days');
  const [yearPageStart, setYearPageStart] = useState(() =>
    getDecadePageStart(parseIsoYearMonth(selectedDate).year),
  );
  const onMonthChangeRef = useRef(onMonthChange);
  onMonthChangeRef.current = onMonthChange;

  useEffect(() => {
    if (visible) {
      const next = parseIsoYearMonth(selectedDate);
      setViewMonth(next);
      setPickerMode('days');
      setYearPageStart(getDecadePageStart(next.year));
      onMonthChangeRef.current?.(next.year, next.month);
    }
  }, [visible, selectedDate]);

  const todayYear = useMemo(() => parseIsoYearMonth(todayIso).year, [todayIso]);

  const shiftMonth = (delta: number) => {
    const d = new Date(Date.UTC(year, month + delta, 1));
    const nextYear = Math.min(Math.max(d.getUTCFullYear(), MIN_CALENDAR_YEAR), MAX_CALENDAR_YEAR);
    const nextMonth = d.getUTCMonth();
    setViewMonth({ year: nextYear, month: nextMonth });
    onMonthChange?.(nextYear, nextMonth);
  };

  const shiftYearPage = (deltaPages: number) => {
    setYearPageStart((prev) =>
      Math.min(
        Math.max(prev + deltaPages * YEARS_PER_PAGE, MIN_CALENDAR_YEAR),
        MAX_CALENDAR_YEAR - YEARS_PER_PAGE + 1,
      ),
    );
  };

  const handleTogglePickerMode = () => {
    if (pickerMode === 'days') {
      setYearPageStart(getDecadePageStart(year));
      setPickerMode('years');
      return;
    }
    setPickerMode('days');
  };

  const handleSelectYear = (pickedYear: number) => {
    setViewMonth({ year: pickedYear, month });
    onMonthChange?.(pickedYear, month);
    setPickerMode('days');
  };

  const yearOptions = useMemo(
    () => Array.from({ length: YEARS_PER_PAGE }, (_, idx) => yearPageStart + idx),
    [yearPageStart],
  );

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
    setPickerMode('days');
    onSelectDate(todayIso);
    onClose();
  };

  const headerTitle =
    pickerMode === 'years'
      ? `${yearOptions[0]} – ${yearOptions[yearOptions.length - 1]}`
      : monthTitle;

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
              onPress={() => (pickerMode === 'years' ? shiftYearPage(-1) : shiftMonth(-1))}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel={
                pickerMode === 'years' ? 'Previous Years' : 'Previous Month'
              }
            >
              <Ionicons name="chevron-back" size={18} color={colors.textPrimary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.monthYearBtn}
              onPress={handleTogglePickerMode}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={
                pickerMode === 'years' ? 'Back to Month View' : 'Browse Years'
              }
            >
              <Text style={styles.monthLabel} numberOfLines={1}>
                {headerTitle}
              </Text>
              <Ionicons
                name={pickerMode === 'years' ? 'chevron-up' : 'chevron-down'}
                size={15}
                color={colors.blue}
              />
            </TouchableOpacity>

            <View style={styles.rightControls}>
              <TouchableOpacity
                style={styles.navBtn}
                onPress={() => (pickerMode === 'years' ? shiftYearPage(1) : shiftMonth(1))}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel={pickerMode === 'years' ? 'Next Years' : 'Next Month'}
              >
                <Ionicons name="chevron-forward" size={18} color={colors.textPrimary} />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.closeBtn}
                onPress={onClose}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel="Close Calendar"
              >
                <Ionicons name="close" size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
          </View>

          {pickerMode === 'years' ? (
            <View style={styles.yearGrid}>
              {yearOptions.map((optionYear) => {
                const isSelectedYear = optionYear === year;
                const isCurrentYear = optionYear === todayYear;
                return (
                  <TouchableOpacity
                    key={optionYear}
                    style={[
                      styles.yearCell,
                      isCurrentYear && !isSelectedYear && styles.currentYearCell,
                      isSelectedYear && styles.selectedYearCell,
                    ]}
                    onPress={() => handleSelectYear(optionYear)}
                    activeOpacity={0.75}
                  >
                    <Text
                      style={[
                        styles.yearCellText,
                        isCurrentYear && !isSelectedYear && styles.currentYearText,
                        isSelectedYear && styles.selectedYearText,
                      ]}
                    >
                      {optionYear}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : (
            <>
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
                              { backgroundColor: isSelected ? colors.blueBadge : colors.blue },
                            ]}
                          />
                        )}
                        {markers?.hasTask && (
                          <View
                            style={[
                              styles.dot,
                              { backgroundColor: isSelected ? colors.redLight : colors.red },
                            ]}
                          />
                        )}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          )}

          {/* Legend & Actions */}
          <View style={styles.footerRow}>
            {pickerMode === 'years' ? (
              <TouchableOpacity
                style={styles.backToDaysBtn}
                onPress={() => setPickerMode('days')}
                activeOpacity={0.75}
              >
                <Ionicons name="calendar-outline" size={14} color={colors.textSecondary} />
                <Text style={styles.backToDaysText}>Back to dates</Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.legend}>
                <View style={styles.legendItem}>
                  <View style={[styles.dot, { backgroundColor: colors.blue }]} />
                  <Text style={styles.legendText}>Hearing</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.dot, { backgroundColor: colors.red }]} />
                  <Text style={styles.legendText}>Deadline</Text>
                </View>
              </View>
            )}

            <TouchableOpacity style={styles.todayBtn} onPress={handleSelectToday} activeOpacity={0.75}>
              <Ionicons name="today-outline" size={14} color={colors.blue} />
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

const createStyles = (COLORS: ThemeColors) => ({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    paddingHorizontal: SPACING.lg,
  },
  card: {
    width: '100%' as const,
    maxWidth: 400,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 12,
  },
  headerRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    marginBottom: SPACING.md,
  },
  monthYearBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    flexShrink: 1,
    gap: 4,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceSubtle,
  },
  monthLabel: {
    fontSize: 16,
    fontWeight: '800' as const,
    color: COLORS.textPrimary,
  },
  yearGrid: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    justifyContent: 'space-between' as const,
    rowGap: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  yearCell: {
    width: '31.5%' as const,
    paddingVertical: 14,
    borderRadius: RADIUS.lg,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  currentYearCell: {
    backgroundColor: COLORS.blueLight,
    borderColor: COLORS.blue,
  },
  selectedYearCell: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  yearCellText: {
    fontSize: 15,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
  },
  currentYearText: {
    color: COLORS.blue,
    fontWeight: '800' as const,
  },
  selectedYearText: {
    color: COLORS.onPrimary,
    fontWeight: '800' as const,
  },
  backToDaysBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
  },
  backToDaysText: {
    fontSize: 12,
    fontWeight: '600' as const,
    color: COLORS.textSecondary,
  },
  rightControls: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: SPACING.xs,
  },
  navBtn: {
    width: 34,
    height: 34,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceSubtle,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  weekdayRow: {
    flexDirection: 'row' as const,
    marginBottom: SPACING.xs,
  },
  weekdayCell: {
    width: '14.2857%' as const,
    alignItems: 'center' as const,
    paddingVertical: SPACING.xs,
  },
  weekdayText: {
    fontSize: 11,
    fontWeight: '700' as const,
    color: COLORS.textSecondary,
    textTransform: 'uppercase' as const,
  },
  grid: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
  },
  daySlot: {
    width: '14.2857%' as const,
    alignItems: 'center' as const,
    paddingVertical: 4,
  },
  dayCircle: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.full,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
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
    fontWeight: '600' as const,
    color: COLORS.textPrimary,
  },
  outsideMonthText: {
    color: COLORS.textMuted,
    fontWeight: '400' as const,
  },
  todayText: {
    color: COLORS.blue,
    fontWeight: '800' as const,
  },
  selectedDayText: {
    color: COLORS.onPrimary,
    fontWeight: '800' as const,
  },
  dotRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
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
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    marginTop: SPACING.md,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  legend: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: SPACING.md,
  },
  legendItem: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
  },
  legendText: {
    fontSize: 12,
    fontWeight: '500' as const,
    color: COLORS.textSecondary,
  },
  todayBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    backgroundColor: COLORS.blueLight,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
  },
  todayBtnText: {
    fontSize: 12,
    fontWeight: '700' as const,
    color: COLORS.blue,
  },
});
