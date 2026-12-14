import { SymbolView } from 'expo-symbols';
import { EyeOff } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { CategoryGlyph } from '@/components/category-icon';
import { Card, CardToggle } from '@/components/card';
import { ThemedText } from '@/components/themed-text';
import { Layout, Spacing } from '@/constants/theme';
import { formatCurrency } from '@/domain/currency';
import { PrivacyValue } from '@/features/privacy/privacy-value';
import type { CategoryTotal, MonthSummary } from '@/features/transactions/month-summary';
import { useTheme } from '@/hooks/use-theme';

type MonthSummaryCardProps = {
  summary: MonthSummary;
  year: number;
  month: number;
};

/** `Net · This month` for the current month, `Net · October` otherwise. */
function periodTitle(year: number, month: number): string {
  const now = new Date();
  if (year === now.getFullYear() && month === now.getMonth() + 1) {
    return 'Net · This month';
  }
  const name = new Date(year, month - 1, 1).toLocaleDateString('en-GB', {
    month: 'long',
  });
  return `Net · ${name}`;
}

/**
 * The month's net result, collapsed by default.
 *
 * The hero is income minus expenses, signed and coloured by sign; the split
 * total and its not-yet-visible remainder sit under it in the home card's
 * row style. Expanding reveals Income and Expenses (each expandable into
 * categories), the hidden total, then the previous-month comparison. Every figure
 * is an aggregate, so privacy mode covers all of them.
 */
export function MonthSummaryCard({ summary, year, month }: MonthSummaryCardProps) {
  const theme = useTheme();
  const [expanded, setExpanded] = useState(false);
  const [incomeOpen, setIncomeOpen] = useState(false);
  const [expensesOpen, setExpensesOpen] = useState(false);

  const tone =
    summary.balance < 0
      ? theme.expense
      : summary.balance > 0
        ? theme.income
        : theme.textSecondary;
  // The colour carries the sign; the figure itself is always the magnitude.
  const signedBalance = formatCurrency(Math.abs(summary.balance), 'EUR');
  const { comparison } = summary;

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <ThemedText themeColor="text" style={styles.sectionLabel} numberOfLines={1}>
          {periodTitle(year, month)}
        </ThemedText>
        <CardToggle
          open={expanded}
          onPress={() => setExpanded((value) => !value)}
          openLabel="Collapse summary"
          closedLabel="Expand summary"
        />
      </View>

      <View style={styles.heroRow}>
        <PrivacyValue style={[styles.hero, { color: tone }]} numberOfLines={1}>
          {signedBalance}
        </PrivacyValue>
      </View>

      {summary.totalSplitAmountEur > 0 ? (
        <View style={styles.breakdown}>
          <View style={styles.breakdownRow}>
            <ThemedText themeColor="textSecondary" style={styles.breakdownLabel}>
              Split transactions Total
            </ThemedText>
            <PrivacyValue style={styles.breakdownValue}>
              {formatCurrency(summary.totalSplitAmountEur, 'EUR')}
            </PrivacyValue>
          </View>
          {summary.expectedSplitAmountEur > 0 ? (
            <View style={styles.breakdownRow}>
              <ThemedText themeColor="textSecondary" style={styles.breakdownLabel}>
                Remaining
              </ThemedText>
              <PrivacyValue style={styles.breakdownValue}>
                {formatCurrency(summary.expectedSplitAmountEur, 'EUR')}
              </PrivacyValue>
            </View>
          ) : null}
        </View>
      ) : null}

      {expanded ? (
        <View>
          <CollapsibleTotal
            label="Income"
            total={summary.incomeTotal}
            type="income"
            categories={summary.incomeCategories}
            open={incomeOpen}
            onToggle={() => setIncomeOpen((value) => !value)}
          />
          <CollapsibleTotal
            label="Expenses"
            total={summary.expenseTotal}
            type="expense"
            categories={summary.expenseCategories}
            open={expensesOpen}
            onToggle={() => setExpensesOpen((value) => !value)}
          />

          {summary.hiddenExpenseTotal > 0 ? (
            <View style={styles.groupRow}>
              <View style={styles.leading}>
                <EyeOff size={14} color={theme.textSecondary} strokeWidth={2} />
              </View>
              <ThemedText themeColor="textSecondary" style={styles.categoryLabel}>
                Hidden
              </ThemedText>
              <PrivacyValue themeColor="textSecondary" style={styles.categoryAmount}>
                {formatCurrency(summary.hiddenExpenseTotal, 'EUR')}
              </PrivacyValue>
            </View>
          ) : null}

          {comparison ? (
            <View style={styles.comparisonRow}>
              <ThemedText themeColor="textSecondary" style={styles.comparisonLabel}>
                {`Net vs ${comparison.window}`}
              </ThemedText>
              <PrivacyValue
                style={[
                  styles.comparisonPercent,
                  {
                    color:
                      comparison.delta > 0
                        ? theme.income
                        : comparison.delta < 0
                          ? theme.expense
                          : theme.textSecondary,
                  },
                ]}>
                {`${comparison.delta > 0 ? '▲' : comparison.delta < 0 ? '▼' : '–'} ${formatCurrency(
                  Math.abs(comparison.delta),
                  'EUR',
                )}`}
              </PrivacyValue>
            </View>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

type CollapsibleTotalProps = {
  label: string;
  total: number;
  type: 'income' | 'expense';
  categories: CategoryTotal[];
  open: boolean;
  onToggle: () => void;
};

function CollapsibleTotal({
  label,
  total,
  type,
  categories,
  open,
  onToggle,
}: CollapsibleTotalProps) {
  const theme = useTheme();
  const canOpen = categories.length > 0;
  const isIncome = type === 'income';

  return (
    <>
      <Pressable
        onPress={canOpen ? onToggle : undefined}
        disabled={!canOpen}
        accessibilityRole={canOpen ? 'button' : undefined}
        accessibilityState={{ expanded: open }}
        style={styles.groupRow}>
        <View style={styles.leading}>
          {canOpen ? (
            <SymbolView
              name={open ? 'chevron.up' : 'chevron.down'}
              size={10}
              tintColor={theme.textSecondary}
            />
          ) : null}
        </View>
        <ThemedText style={styles.groupLabel}>{label}</ThemedText>
        <View style={styles.spacer} />
        <PrivacyValue
          style={[
            styles.groupAmount,
            { color: isIncome ? theme.income : theme.expense },
          ]}>
          {formatCurrency(total, 'EUR')}
        </PrivacyValue>
      </Pressable>

      {open
        ? categories.map(({ category, total: categoryTotal }) => (
            <View key={category} style={styles.categoryRow}>
              <View style={[styles.leading, styles.categoryIcon, { backgroundColor: theme.backgroundElement }]}>
                <CategoryGlyph
                  category={category}
                  size={14}
                  color={theme.textSecondary}
                />
              </View>
              <ThemedText style={styles.categoryLabel} numberOfLines={1}>
                {category}
              </ThemedText>
              <PrivacyValue
                style={[
                  styles.categoryAmount,
                  { color: isIncome ? theme.income : theme.expense },
                ]}>
                {formatCurrency(categoryTotal, 'EUR')}
              </PrivacyValue>
            </View>
          ))
        : null}
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: Layout.gutter,
    marginTop: Layout.pageTop,
    marginBottom: Layout.stackGap,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  sectionLabel: {
    flex: 1,
    fontSize: 18,
    fontWeight: '600',
  },
  breakdown: {
    gap: 2,
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  breakdownLabel: {
    fontSize: 12,
  },
  breakdownValue: {
    fontSize: 14,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  hero: {
    fontSize: 30,                 // matches at-a-glance total (text-3xl = 30px)
    lineHeight: 36,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  comparisonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    paddingVertical: Spacing.one,
  },
  comparisonLabel: {
    flex: 1,
    fontSize: 12,
  },
  comparisonPercent: {
    fontSize: 14,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingVertical: Spacing.two,
  },
  leading: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryIcon: {
    borderRadius: 12,
  },
  groupLabel: {
    fontSize: 15,
    fontWeight: '500',
  },
  spacer: {
    flex: 1,
  },
  groupAmount: {
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingVertical: Spacing.one,
  },
  categoryLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: '400',
  },
  categoryAmount: {
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
});
