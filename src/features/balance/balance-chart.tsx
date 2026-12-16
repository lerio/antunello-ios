import {
  Circle,
  DashPathEffect,
  Line as SkiaLine,
  LinearGradient,
  matchFont,
  vec,
} from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { runOnJS, useAnimatedReaction } from 'react-native-reanimated';
import { Area, CartesianChart, Line, useChartPressState } from 'victory-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { formatCurrency } from '@/domain/currency';
import { niceTicks, xTickIndices } from '@/features/balance/chart-ticks';
import { useBalanceHistory } from '@/features/balance/use-balance-history';
import { pinPoint, sameDayEarlier } from '@/features/balance/balance-series';
import { localToday, useNetWorthChange } from '@/features/balance/use-net-worth-change';
import { usePrivacy } from '@/features/privacy/privacy-provider';
import { PrivacyValue } from '@/features/privacy/privacy-value';
import { useTheme } from '@/hooks/use-theme';
import { formatAxisDate } from '@/lib/axis-date';
import { messageOf } from '@/lib/errors';
import type { TimeRange } from '@/lib/query-keys';
import { deviceTimeZone } from '@/lib/time-zone';

const RANGES: readonly { value: TimeRange; label: string }[] = [
  { value: '1m', label: '1M' },
  { value: '1y', label: '1Y' },
  { value: '5y', label: '5Y' },
  { value: 'all', label: 'All' },
];

/** Spoken range names; the pills themselves are abbreviated. */
const RANGE_ACCESSIBILITY: Record<TimeRange, string> = {
  '1m': 'one month',
  '1y': 'one year',
  '5y': 'five years',
  all: 'all time',
};

/** Web `ResponsiveContainer height={240}`. */
const CHART_HEIGHT = 240;

/** Horizontal markers, told apart by dash pattern. An empty one is solid. */
export const REFERENCE_DASHES = {
  now: [],
  lastMonth: [8, 4],
  lastYear: [2, 3],
} as const;

type BalanceChartProps = {
  /** The Balance card's total. The series' last point is set to it. */
  anchor: number;
  /** Render without the card chrome and title, for use inside another card. */
  embedded?: boolean;
};

/**
 * Balance over time, anchored to the Balance card.
 *
 * The last point *is* the card's total rather than an independently computed
 * figure that happens to be near it — see `balance-series.ts`. The series is a
 * single running balance. On 1Y, flat markers cross it for net worth now, a
 * month ago and a year ago.
 */
export function BalanceChart({ anchor, embedded = false }: BalanceChartProps) {
  const theme = useTheme();
  const { enabled: privacyEnabled } = usePrivacy();
  const [timeRange, setTimeRange] = useState<TimeRange>('1y');

  const { points: history, isLoading, error } = useBalanceHistory(timeRange, anchor);

  // Past net worth is today's total minus the change since then, so these
  // lines agree with the "vs last month" and "vs last year" rows.
  const { data: monthChange } = useNetWorthChange(1);
  const { data: yearChange } = useNetWorthChange(12);
  const references = useMemo(() => {
    if (timeRange !== '1y') return [];
    const lines: { key: string; dash: readonly number[]; value: number }[] = [
      { key: 'now', dash: REFERENCE_DASHES.now, value: anchor },
    ];
    if (monthChange !== undefined) {
      lines.push({ key: 'lastMonth', dash: REFERENCE_DASHES.lastMonth, value: anchor - monthChange });
    }
    if (yearChange !== undefined) {
      lines.push({ key: 'lastYear', dash: REFERENCE_DASHES.lastYear, value: anchor - yearChange });
    }
    return lines;
  }, [timeRange, anchor, monthChange, yearChange]);

  // On 1Y only, dot the curve a month and a year back. `markers` are the
  // indices of those points.
  const { points, markers } = useMemo(() => {
    let pinned = history;
    const indices: number[] = [];
    if (timeRange === '1y') {
      const today = localToday(deviceTimeZone());
      for (const [monthsBack, change] of [[1, monthChange], [12, yearChange]] as const) {
        if (change === undefined) continue;
        const result = pinPoint(pinned, sameDayEarlier(today, monthsBack), anchor - change);
        if (result.index < 0) continue;
        pinned = result.points;
        indices.push(result.index);
      }
    }
    return { points: pinned, markers: indices };
  }, [history, timeRange, anchor, monthChange, yearChange]);

  // victory needs a numeric x; the dates are looked up by index when labelling.
  const data = useMemo(
    () => points.map((point, index) => ({ x: index, balance: point.balance })),
    [points],
  );

  const xTicks = useMemo(
    () => xTickIndices(points.map((point) => point.date), timeRange),
    [points, timeRange],
  );
  const yTicks = useMemo(() => {
    if (points.length === 0) return [];
    // The axis must reach the reference lines even outside the curve's values.
    const values = [
      ...points.map((point) => point.balance),
      ...references.map((line) => line.value),
    ];
    return niceTicks(Math.min(...values), Math.max(...values));
  }, [points, references]);
  const yDomain: [number, number] | undefined =
    yTicks.length > 1 ? [yTicks[0], yTicks[yTicks.length - 1]] : undefined;
  // Without an explicit x domain victory spans only the first to the last x
  // *tick*, silently cropping every point outside the labelled ones.
  const xDomain: [number, number] = [0, Math.max(points.length - 1, 1)];

  // Skia needs a real font to draw the axis labels; `font: null` hides them.
  const axisFont = useMemo(
    () => matchFont({ fontFamily: 'Helvetica', fontSize: 11 }),
    [],
  );

  const { state } = useChartPressState({
    x: 0,
    y: { balance: 0 },
  });

  /**
   * Which point the finger is on, mirrored into React state.
   *
   * Read through `useAnimatedReaction` rather than directly in the render body.
   * These are Reanimated shared values living on the UI thread: reading one
   * during render warns, and more importantly yields a frozen snapshot, so the
   * tooltip would never follow the finger. The reaction runs on the UI thread
   * and crosses back with `runOnJS` only when the index actually changes.
   *
   * `matchedIndex` is already the index of the pressed point, so no arithmetic
   * on the x value is needed.
   */
  const [pressedIndex, setPressedIndex] = useState<number | null>(null);

  const handlePressedIndex = useCallback((index: number) => {
    setPressedIndex(index >= 0 ? index : null);
    if (index >= 0) {
      // One tick per point, the same feedback as a picker wheel. Haptics are
      // decoration, so a device that cannot play them must not break scrubbing.
      Haptics.selectionAsync().catch(() => {});
    }
  }, []);

  useAnimatedReaction(
    () => (state.isActive.value ? state.matchedIndex.value : -1),
    (index, previous) => {
      if (index === previous) return;
      runOnJS(handlePressedIndex)(index);
    },
  );

  const pressed =
    pressedIndex !== null && pressedIndex < points.length ? points[pressedIndex] : null;

  const chartAccessibilityLabel = privacyEnabled
    ? 'Chart hidden'
    : error
      ? `Could not load the chart. ${messageOf(error)}`
      : points.length === 0
        ? 'No history yet'
        : `Net worth chart, ${RANGE_ACCESSIBILITY[timeRange]}. Latest ${formatCurrency(
            points[points.length - 1].balance,
            'EUR',
          )}`;

  return (
    <View style={embedded ? styles.embedded : [styles.card, { backgroundColor: theme.card }]}>
      <View style={styles.header}>
        {embedded ? null : (
          <ThemedText themeColor="textSecondary" style={styles.label}>
            BALANCE HISTORY
          </ThemedText>
        )}

        <View style={styles.ranges} accessibilityRole="radiogroup" accessibilityLabel="Chart range">
          {RANGES.map((range) => {
            const selected = range.value === timeRange;
            return (
              <Pressable
                key={range.value}
                onPress={() => setTimeRange(range.value)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={RANGE_ACCESSIBILITY[range.value]}
                style={[
                  styles.rangePill,
                  {
                    backgroundColor: selected ? theme.tint : 'transparent',
                    borderColor: selected ? theme.tint : theme.separator,
                  },
                ]}>
                <ThemedText
                  style={[
                    styles.rangeText,
                    { color: selected ? theme.onTint : theme.textSecondary },
                  ]}>
                  {range.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View
        style={styles.chart}
        accessible
        accessibilityLabel={chartAccessibilityLabel}>
        {/* Positioned over the chart rather than above it. As a block in the
            flow it pushed everything down the moment a finger landed, which is
            the one thing a tooltip must not do. */}
        {pressed ? (
          <View style={[styles.tooltip, { backgroundColor: theme.backgroundElement }]}>
            <ThemedText themeColor="textSecondary" style={styles.tooltipDate}>
              {formatTooltipDate(pressed.date)}
            </ThemedText>
            <PrivacyValue style={styles.tooltipValue}>
              {formatCurrency(pressed.balance, 'EUR')}
            </PrivacyValue>
          </View>
        ) : null}

        {isLoading && points.length === 0 ? (
          <ActivityIndicator />
        ) : error ? (
          <ThemedText themeColor="destructive" style={styles.errorText}>
            {messageOf(error)}
          </ThemedText>
        ) : points.length === 0 ? (
          <ThemedText themeColor="textSecondary" style={styles.errorText}>
            No history yet
          </ThemedText>
        ) : privacyEnabled ? (
          // React Native's `filter: blur` does nothing on iOS, so the chart is
          // replaced by a same-height block. Hiding it outright would reflow
          // the card; a blank block keeps the layout and reveals nothing.
          <View
            style={[
              styles.chart,
              styles.hiddenChart,
              { backgroundColor: theme.backgroundElement },
            ]}
          />
        ) : (
          <CartesianChart
            data={data}
            xKey="x"
            yKeys={['balance']}
            chartPressState={state}
            domain={{ x: xDomain, ...(yDomain ? { y: yDomain } : {}) }}
            // Victory adds the outset axis labels' own size on top of this padding, so
            // these are only the outer margins: equal left and right, labels flush
            // with the card's edge, leaving the plot as wide as possible.
            padding={{ top: 6, right: 6, bottom: 0, left: 0 }}
            domainPadding={{ top: 12, bottom: 12, left: 6, right: 12 }}
            axisOptions={{
              font: axisFont,
              tickValues: { x: xTicks, y: yTicks },
              // The default of 5 silently drops ticks from the list given.
              tickCount: { x: xTicks.length, y: yTicks.length },
              // Gridlines are drawn below, dashed like web's `strokeDasharray="2 4"`.
              lineColor: { grid: { x: 'transparent', y: 'transparent' }, frame: 'transparent' },
              lineWidth: { grid: { x: 0, y: 0 }, frame: 0 },
              labelOffset: { x: 6, y: 6 },
              labelColor: theme.textSecondary,
              formatYLabel: formatAxisAmount,
              formatXLabel: (value) =>
                formatAxisDate(points[value ?? 0]?.date, timeRange),
            }}>
            {({ points: chartPoints, chartBounds, yScale }) => (
              <>
                {yTicks.map((tick) => (
                  <SkiaLine
                    key={tick}
                    p1={vec(chartBounds.left, yScale(tick))}
                    p2={vec(chartBounds.right, yScale(tick))}
                    color={`${theme.separator}99`}
                    strokeWidth={1}>
                    <DashPathEffect intervals={[2, 4]} />
                  </SkiaLine>
                ))}
                <Area
                  points={chartPoints.balance}
                  y0={chartBounds.bottom}
                  curveType="monotoneX">
                  <LinearGradient
                    start={vec(0, chartBounds.top)}
                    end={vec(0, chartBounds.bottom)}
                    colors={[`${theme.chartLine}14`, `${theme.chartLine}00`]}
                  />
                </Area>
                {references.map((line) => (
                  <SkiaLine
                    key={line.key}
                    p1={vec(chartBounds.left, yScale(line.value))}
                    p2={vec(chartBounds.right, yScale(line.value))}
                    color={theme.textSecondary}
                    strokeWidth={1}>
                    {line.dash.length > 0 ? <DashPathEffect intervals={[...line.dash]} /> : null}
                  </SkiaLine>
                ))}
                <Line
                  points={chartPoints.balance}
                  color={theme.chartLine}
                  strokeWidth={2}
                  curveType="monotoneX"
                />
                {markers.map((index) => (
                  <Circle
                    key={index}
                    cx={chartPoints.balance[index]?.x ?? 0}
                    cy={chartPoints.balance[index]?.y ?? 0}
                    r={3}
                    color={theme.chartLine}
                  />
                ))}
                {pressedIndex === null ? (
                  <Circle
                    cx={chartPoints.balance[chartPoints.balance.length - 1]?.x ?? 0}
                    cy={chartPoints.balance[chartPoints.balance.length - 1]?.y ?? 0}
                    r={3}
                    color={theme.chartLine}
                  />
                ) : (
                  <Circle
                    cx={chartPoints.balance[pressedIndex]?.x ?? 0}
                    cy={chartPoints.balance[pressedIndex]?.y ?? 0}
                    r={4}
                    color={theme.chartLine}
                  />
                )}
              </>
            )}
          </CartesianChart>
        )}
      </View>
    </View>
  );
}

/**
 * Compact axis figures: 12000 becomes "12k".
 *
 * Accepts null because an axis may be asked to label a tick with no value.
 */
function formatAxisAmount(value: number | null): string {
  if (value === null) return '';

  const absolute = Math.abs(value);
  const sign = value < 0 ? '-' : '';

  if (absolute >= 10000) return `${sign}${Math.round(absolute / 1000)}k`;
  if (absolute >= 1000) return `${sign}${(absolute / 1000).toFixed(1)}k`;
  return `${sign}${Math.round(absolute)}`;
}

/** The tooltip's heading, which shows the full date since the axis does not. */
function formatTooltipDate(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00.000Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.large,
    paddingVertical: Spacing.three,
    gap: Spacing.two,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
    borderWidth: StyleSheet.hairlineWidth,
  },
  // Web: pills `mt-3`, chart `mt-4`, both flush with the card's own padding.
  embedded: {
    gap: Spacing.three,
    marginTop: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 0,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
  },
  ranges: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  // Web `min-h-11 rounded-md border px-3 py-1.5 text-xs`.
  rangePill: {
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rangeText: {
    fontSize: 12,
    lineHeight: 16,
  },
  tooltip: {
    // Absolute, so it floats over the plot instead of entering the layout.
    position: 'absolute',
    top: Spacing.two,
    left: Spacing.three,
    zIndex: 1,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.two,
    borderRadius: Radius.small,
    gap: 1,
  },
  tooltipDate: {
    fontSize: 12,
  },
  tooltipValue: {
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 26,
    fontVariant: ['tabular-nums'],
  },
  chart: {
    height: CHART_HEIGHT,
    justifyContent: 'center',
  },
  hiddenChart: {
    marginHorizontal: Spacing.three,
    borderRadius: Radius.small,
  },
  errorText: {
    textAlign: 'center',
    fontSize: 13,
    paddingHorizontal: Spacing.three,
  },
});
