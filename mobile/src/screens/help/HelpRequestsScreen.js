import React, { useState, useEffect, useCallback } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  RefreshControl
} from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { useFocusEffect } from '@react-navigation/native';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppCard } from '../../components/AppCard.js';
import { AppButton } from '../../components/AppButton.js';
import { EmptyState } from '../../components/EmptyState.js';
import { LoadingIndicator } from '../../components/LoadingIndicator.js';
import { Emergency112Bar } from '../../components/Emergency112Bar.js';
import { apiClient } from '../../services/api.js';
import { setHelpRequests } from '../../redux/slices/helpRequestsSlice.js';

export const HelpRequestsScreen = ({ navigation }) => {
  const { colors, typography, spacing } = useTheme();
  const dispatch = useDispatch();
  const user = useSelector((state) => state.auth.user);
  const selectedLocality = useSelector((state) => state.locality.selectedLocality);
  const requests = useSelector((state) => state.helpRequests.requests) || [];

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadRequests = useCallback(async () => {
    try {
      const localityId = selectedLocality?._id || user?.locality?._id || user?.locality;
      const params = localityId && /^[0-9a-fA-F]{24}$/.test(String(localityId)) ? { locality: localityId } : {};
      const res = await apiClient.get('/help-requests', { params });
      const payload = res?.data || res;
      const list = payload?.requests || [];
      dispatch(setHelpRequests(list));
    } catch (err) {
      console.warn('[HelpRequestsScreen] Fetch error:', err?.message || err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [dispatch, selectedLocality?._id, user?.locality]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  useFocusEffect(
    useCallback(() => {
      loadRequests();
    }, [loadRequests])
  );

  const onRefresh = () => {
    setRefreshing(true);
    loadRequests();
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['bottom']}>
      <Emergency112Bar />

      <View style={[styles.header, { padding: spacing.base }]}>
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[typography.h2, { color: colors.textPrimary }]}>Community Mutual Aid</Text>
            <Text style={[typography.body, { color: colors.textSecondary, marginTop: 4 }]}>
              Request neighbor accompaniment or assist someone nearby.
            </Text>
          </View>
        </View>

        <AppButton
          title="+ Create Help Request"
          onPress={() => navigation.navigate('HelpRequestDetails', { isCreating: true })}
          size="md"
          style={{ marginTop: 12 }}
        />
      </View>

      {loading ? (
        <LoadingIndicator message="Loading community help requests..." />
      ) : (
        <FlatList
          data={requests}
          keyExtractor={(item) => String(item._id)}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          contentContainerStyle={{ padding: spacing.base, paddingBottom: 32, flexGrow: 1 }}
          ListEmptyComponent={
            <EmptyState
              icon="🤝"
              title="No Active Help Requests"
              description="No neighbors currently need assistance in your locality."
            />
          }
          renderItem={({ item }) => (
            <AppCard
              onPress={() => navigation.navigate('HelpRequestDetails', { request: item })}
              style={styles.card}
            >
              <View style={styles.topRow}>
                <View
                  style={[
                    styles.statusBadge,
                    { backgroundColor: item.status === 'OPEN' ? colors.successBg : colors.infoBg }
                  ]}
                >
                  <Text
                    style={[
                      typography.caption,
                      {
                        color: item.status === 'OPEN' ? colors.success : colors.info,
                        fontWeight: '700'
                      }
                    ]}
                  >
                    {item.status || 'OPEN'}
                  </Text>
                </View>
                <Text style={[typography.caption, { color: colors.textMuted }]}>
                  {item.expiresAt ? `Expires ${new Date(item.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
                </Text>
              </View>

              <Text style={[typography.subtitle, { color: colors.textPrimary, marginTop: 8 }]}>
                {item.title || item.description}
              </Text>
              {item.title && item.description ? (
                <Text
                  numberOfLines={2}
                  style={[typography.body, { color: colors.textSecondary, marginTop: 4, lineHeight: 18 }]}
                >
                  {item.description}
                </Text>
              ) : null}

              <View style={styles.bottomRow}>
                <Text style={[typography.caption, { color: colors.textMuted }]}>
                  📍 {item.locality?.name || item.approximateLocation || 'Locality Area'}
                </Text>
                <Text style={[typography.caption, { color: colors.secondary, fontWeight: '700' }]}>
                  {item.requester?.fullName || 'Verified Neighbor'} ›
                </Text>
              </View>
            </AppCard>
          )}
        />
      )}
    </SafeAreaView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  header: {
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(167, 139, 250, 0.22)'
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  card: {
    marginVertical: 6
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4
  },
  bottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 8
  }
});

export default HelpRequestsScreen;

