import { Canvas, DashPathEffect, Line as SkiaLine, vec } from '@shopify/react-native-skia';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Card, CardToggle } from '@/components/card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { formatCurrency } from '@/domain/currency';
import { BalanceChart, REFERENCE_DASHES } from '@/features/balance/balance-chart';
import { useNetWorthChange } from '@/features/balance/use-net-worth-change';
import { useFundBalances } from '@/features/funds/use-fund-balances';
import { PrivacyValue } from '@/features/privacy/privacy-value';
import { useTheme } from '@/hooks/use-theme';
import { messageOf } from '@/lib/errors';

/** Today as `20 Oct`, the same shape the web app uses. */
function todayLabel(): string {
  return new Date().toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
  });
}

/** One "vs last month" style row: the signed change, green up and red down. */
function ChangeRow({
  label,
  monthsBack,
  dash,
}: {
  label: string;
  monthsBack: number;
  /** Dash pattern of this row's line on the chart. */
  dash: readonly number[];
}) {
  const theme = useTheme();
  const { data, isLoading, error } = useNetWorthChange(monthsBack);

  let value = '—';
  let color: 'income' | 'expense' | 'text' = 'text';
  if (!isLoading && !error && data !== undefined) {
    const rounded = Math.round(data * 100) / 100;
    value = `${rounded > 0 ? '+' : rounded < 0 ? '-' : ''}${formatCurrency(Math.abs(rounded), 'EUR')}`;
    color = rounded > 0 ? 'income' : rounded < 0 ? 'expense' : 'text';
  }

  return (
    <View style={styles.changeRow}>
      <View style={styles.changeKey}>
        <ThemedText themeColor="textSecondary" style={styles.changeLabel}>
          {label}
        </ThemedText>
        <Canvas style={styles.swatch}>
          <SkiaLine p1={vec(0, 1)} p2={vec(20, 1)} color={theme.textSecondary} strokeWidth={1}>
            <DashPathEffect intervals={[...dash]} />
          </SkiaLine>
        </Canvas>
      </View>
      <PrivacyValue themeColor={color} style={styles.changeValue}>
        {value}
      </PrivacyValue>
    </View>
  );
}

/**
 * Everything the user owns, how it moved this month, and the date the figure is
 * stated for — with the trend beside it.
 *
 * The chart is anchored to the fund total, so its last point *is* the number
 * printed above it.
 */
export function NetWorthCard() {
  const router = useRouter();
  const { data, isLoading, error } = useFundBalances();
  const [chartOpen, setChartOpen] = useState(false);

  return (
    <Card style={styles.card}>
      <View style={styles.titleRow}>
        <ThemedText
          accessibilityRole="header"
          themeColor="text"
          style={styles.sectionLabel}>
          Net worth
        </ThemedText>

        <CardToggle
          open={chartOpen}
          onPress={() => setChartOpen((open) => !open)}
          openLabel="Hide chart"
          closedLabel="Show chart"
        />
      </View>

      {isLoading ? (
        <ActivityIndicator size="small" style={styles.loading} />
      ) : (
        <>
          <PrivacyValue style={styles.total}>
            {formatCurrency(data?.totalEUR ?? 0, 'EUR')}
          </PrivacyValue>
          <View style={styles.asOfRow}>
            <ThemedText themeColor="textSecondary" style={styles.asOf}>
              {`as of ${todayLabel()}`}
            </ThemedText>
            <Pressable
              onPress={() => router.push('/funds')}
              hitSlop={8}
              accessibilityRole="link"
              accessibilityLabel="View funds">
              <ThemedText themeColor="tint" style={styles.viewFunds}>
                View funds
              </ThemedText>
            </Pressable>
          </View>
          <View style={styles.changes}>
            <ChangeRow label="vs last month" monthsBack={1} dash={REFERENCE_DASHES.lastMonth} />
            <ChangeRow label="vs last year" monthsBack={12} dash={REFERENCE_DASHES.lastYear} />
          </View>
        </>
      )}

      {error ? (
        <ThemedText themeColor="destructive" style={styles.errorText}>
          {messageOf(error)}
        </ThemedText>
      ) : null}

      {chartOpen && data ? <BalanceChart anchor={data.totalEUR} embedded /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  // Web stacks these with margins (`mt-1`) rather than a uniform gap.
  card: {
    gap: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  loading: {
    alignSelf: 'flex-start',
    marginTop: Spacing.two,
  },
  sectionLabel: {
    fontSize: 18,                 // matches web text-lg (18px)
    fontWeight: '600',
  },
  total: {
    fontSize: 30,                 // matches web text-3xl (30px)
    lineHeight: 36,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    marginTop: Spacing.one,
  },
  asOfRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  asOf: {
    fontSize: 12,
  },
  viewFunds: {
    fontSize: 12,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  // Same type as the "Normal expenses" / "Split transactions" rows on the
  // spent-this-month card.
  changes: {
    marginTop: Spacing.two,
    gap: 2,
  },
  changeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  changeKey: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  swatch: {
    width: 20,
    height: 2,
  },
  changeLabel: {
    fontSize: 12,
  },
  changeValue: {
    fontSize: 14,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  errorText: {
    fontSize: 13,
    paddingHorizontal: 0,         // padding now on card
    paddingBottom: Spacing.two,
  },
});
