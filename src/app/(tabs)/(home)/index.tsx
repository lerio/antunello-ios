import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/components/screen';
import { ScreenHeader } from '@/components/screen-header';
import { Layout } from '@/constants/theme';
import { AtAGlanceCard } from '@/features/home/at-a-glance-card';
import { NetWorthCard } from '@/features/home/net-worth-card';
import { TX, qk } from '@/lib/query-keys';

/**
 * Home.
 *
 * Two questions and nothing else: is this month on track, and what is
 * everything worth. The figures come from the same RPCs as the web app, so the
 * two clients cannot disagree about them.
 */
export default function HomeScreen() {
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all(
        [
          qk.fundBalances(),
          qk.monthPace(),
          qk.monthMovers(),
          // Every chart range at once, rather than the one on screen.
          [TX, 'anchored'],
          [TX, 'net-worth-change'],
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
    } finally {
      setRefreshing(false);
    }
  }, [queryClient]);

  return (
    <Screen>
      <ScreenHeader title="Home" />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          // `insets.bottom` already includes the native tab bar inside a tab
          // screen, so the last card ends the same distance above it as the
          // first starts below the header.
          { paddingBottom: insets.bottom + Layout.pageTop },
        ]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
        <NetWorthCard />
        <AtAGlanceCard />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: Layout.gutter,
    paddingTop: Layout.pageTop,
    gap: Layout.stackGap,
  },
});
