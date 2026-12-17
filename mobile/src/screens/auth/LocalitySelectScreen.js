import React, { useState, useEffect, useRef } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Alert
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppInput } from '../../components/AppInput.js';
import { AppCard } from '../../components/AppCard.js';
import { AppButton } from '../../components/AppButton.js';
import { useDispatch, useSelector } from 'react-redux';
import { setCurrentLocality, setLiveGpsLocation } from '../../redux/slices/localitySlice.js';
import { updateUserLocality } from '../../redux/slices/authSlice.js';
import { localityApi } from '../../services/localityApi.js';
import { apiClient } from '../../services/api.js';
import { locationService } from '../../services/locationService.js';

export const LocalitySelectScreen = ({ navigation }) => {
  const { colors, typography, spacing } = useTheme();
  const dispatch = useDispatch();
  const isAuthenticated = useSelector((state) => state.auth.isAuthenticated);
  const currentLocality = useSelector((state) => state.locality.currentLocality);

  const [search, setSearch] = useState('');
  const [results, setResults] = useState([]);
  const [savedLocalities, setSavedLocalities] = useState([]);
  const [searching, setSearching] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [detectingGps, setDetectingGps] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const debounceRef = useRef(null);

  useEffect(() => {
    localityApi
      .getAllLocalities()
      .then((res) => {
        const list = res?.data?.localities || res?.localities || [];
        if (Array.isArray(list)) setSavedLocalities(list);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const query = search.trim();
    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (query.length < 2) {
      setResults([]);
      setSearching(false);
      setSearchError(null);
      return;
    }

    setSearching(true);
    setSearchError(null);
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await localityApi.searchLocalities(query);
        const list = res?.data?.results || res?.results || [];
        setResults(Array.isArray(list) ? list : []);
      } catch (err) {
        setSearchError(err?.message || 'Unable to search places right now.');
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 350);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [search]);

  const applyResolvedLocality = async (localityDoc, gpsCoords = null) => {
    if (isAuthenticated && localityDoc?._id) {
      try {
        await apiClient.patch('/users/profile', { locality: localityDoc._id });
      } catch (e) {
        // Non-fatal: still update local Redux state even if offline
      }
    }

    dispatch(setCurrentLocality(localityDoc));
    dispatch(updateUserLocality(localityDoc));
    if (gpsCoords) {
      dispatch(setLiveGpsLocation(gpsCoords));
    } else if (localityDoc?.centerLatitude && localityDoc?.centerLongitude) {
      dispatch(
        setLiveGpsLocation({
          latitude: localityDoc.centerLatitude,
          longitude: localityDoc.centerLongitude,
          localityName: localityDoc.name,
          source: 'MANUAL_SELECT',
          status: 'MANUAL'
        })
      );
    }
    navigation.goBack();
  };

  const handleSelectPlace = async (item) => {
    if (resolving) return;
    setResolving(true);
    try {
      if (item._id && !item._id.startsWith('osm_')) {
        await applyResolvedLocality(item);
        return;
      }

      const res = await localityApi.resolveLocality({
        name: item.name,
        areaCode: item.areaCode,
        latitude: item.centerLatitude,
        longitude: item.centerLongitude
      });
      const resolved = res?.data?.locality || res?.locality;
      if (!resolved?._id) {
        throw new Error('Could not save selected locality.');
      }
      await applyResolvedLocality(resolved);
    } catch (err) {
      Alert.alert('Selection Failed', err?.message || 'Could not select this locality. Please try again.');
    } finally {
      setResolving(false);
    }
  };

  const handleDetectCurrentGps = async () => {
    if (detectingGps || resolving) return;
    setDetectingGps(true);
    try {
      const pos = await locationService.getCurrentPosition({ allowIpFallback: true });
      const res = await localityApi.resolveLocality({
        name: pos.localityName || '',
        latitude: pos.latitude,
        longitude: pos.longitude
      });
      const resolved = res?.data?.locality || res?.locality;
      if (!resolved?._id) {
        throw new Error('Unable to resolve locality from GPS.');
      }
      await applyResolvedLocality(resolved, {
        ...pos,
        localityName: resolved.name
      });
    } catch (err) {
      Alert.alert(
        'Location Unavailable',
        err?.message || 'Could not detect your live location. Search your city or area name below.'
      );
    } finally {
      setDetectingGps(false);
    }
  };

  const renderItem = ({ item }) => {
    const isSelected =
      currentLocality?._id && item._id
        ? currentLocality._id === item._id
        : currentLocality?.name?.toLowerCase() === item.name?.toLowerCase();

    return (
      <TouchableOpacity onPress={() => handleSelectPlace(item)} activeOpacity={0.75} disabled={resolving}>
        <AppCard
          style={[
            styles.card,
            isSelected && { borderColor: colors.primary, borderWidth: 2 }
          ]}
        >
          <View style={styles.cardHeader}>
            <Ionicons name="location" size={16} color={colors.secondary} style={{ marginRight: 6 }} />
            <Text style={[typography.subtitle, { color: colors.textPrimary, flex: 1 }]}>
              {item.name}
            </Text>
            <View style={[styles.areaCodeBadge, { backgroundColor: colors.primaryLight }]}>
              <Text style={[styles.areaCodeText, { color: colors.secondary }]}>
                {isSelected ? 'ACTIVE' : 'SELECT'}
              </Text>
            </View>
          </View>
          {item.fullAddress && item.fullAddress !== item.name ? (
            <Text style={[typography.bodySmall, { color: colors.textSecondary, marginTop: 4 }]} numberOfLines={2}>
              {item.fullAddress}
            </Text>
          ) : null}
          <Text style={[typography.caption, { color: colors.textMuted, marginTop: 6 }]}>
            {Number(item.centerLatitude).toFixed(4)}° N, {Number(item.centerLongitude).toFixed(4)}° E • {item.source || 'Verified Location'}
          </Text>
        </AppCard>
      </TouchableOpacity>
    );
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['bottom']}>
        <View style={[styles.header, { padding: spacing.base }]}>
          <Text style={[typography.h2, { color: colors.textPrimary }]}>Choose Your Locality</Text>
          <Text style={[typography.bodySmall, { color: colors.textSecondary, marginTop: 4, marginBottom: 12 }]}>
            Detect your current neighborhood via GPS or search for any real city, area, or sector.
          </Text>

          {/* Detect Current GPS Button */}
          <AppButton
            title={detectingGps ? 'Detecting Current GPS Location...' : 'Use My Current GPS Location'}
            variant="primary"
            size="md"
            loading={detectingGps}
            onPress={handleDetectCurrentGps}
            style={{ marginBottom: 14 }}
            icon={<Ionicons name="locate" size={17} color="#FFFFFF" />}
          />

          {currentLocality?.name ? (
            <View style={[styles.currentBox, { backgroundColor: colors.successBg, borderColor: colors.success + '55' }]}>
              <Text style={[typography.caption, { color: colors.success, fontWeight: '700' }]}>
                CURRENTLY SELECTED LOCALITY
              </Text>
              <Text style={[typography.subtitle, { color: colors.textPrimary, marginTop: 2 }]}>
                {currentLocality.name}
              </Text>
            </View>
          ) : null}

          <AppInput
            placeholder="Search city, area, or sector (min 2 chars)..."
            value={search}
            onChangeText={setSearch}
            autoCorrect={false}
            leftIcon={<Ionicons name="search-outline" size={18} color={colors.textMuted} />}
          />
        </View>

        {resolving ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={[typography.body, { color: colors.textSecondary, marginTop: 12 }]}>
              Setting your locality...
            </Text>
          </View>
        ) : searching ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={[typography.body, { color: colors.textSecondary, marginTop: 12 }]}>
              Searching real locations...
            </Text>
          </View>
        ) : (
          <FlatList
            data={search.trim().length >= 2 ? results : savedLocalities}
            keyExtractor={(item, idx) => `${item._id || item.areaCode || item.name}_${idx}`}
            renderItem={renderItem}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.list, { paddingHorizontal: spacing.base, paddingBottom: 32 }]}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Ionicons name="globe-outline" size={38} color={colors.secondary} style={{ marginBottom: 10 }} />
                <Text style={[typography.subtitle, { color: colors.textPrimary, textAlign: 'center' }]}>
                  {searchError
                    ? 'Search Unavailable'
                    : search.trim().length >= 2
                    ? 'No Matching Locations Found'
                    : 'Search Any Real Neighborhood or City'}
                </Text>
                <Text style={[typography.bodySmall, { color: colors.textSecondary, textAlign: 'center', marginTop: 6 }]}>
                  {searchError
                    ? searchError
                    : search.trim().length >= 2
                    ? 'Try a broader city or area name, or tap "Use My Current GPS Location" above.'
                    : 'Type your neighborhood, town, or city above — or tap the GPS button to detect automatically.'}
                </Text>
              </View>
            }
          />
        )}
      </SafeAreaView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingBottom: 4 },
  currentBox: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12
  },
  list: { flexGrow: 1 },
  card: { marginBottom: 10, padding: 14 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  areaCodeBadge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 6, marginLeft: 8 },
  areaCodeText: { fontSize: 11, fontWeight: '800' },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  emptyBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: 32, paddingHorizontal: 20 }
});

export default LocalitySelectScreen;
