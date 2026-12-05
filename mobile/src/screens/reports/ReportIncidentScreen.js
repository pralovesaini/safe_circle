import React, { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  Switch,
  TouchableOpacity,
  Alert
} from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppInput } from '../../components/AppInput.js';
import { AppButton } from '../../components/AppButton.js';
import { AppCard } from '../../components/AppCard.js';
import { Emergency112Bar } from '../../components/Emergency112Bar.js';
import { submitReport } from '../../redux/slices/reportsSlice.js';
import { locationService } from '../../services/locationService.js';
import { setLiveGpsLocation } from '../../redux/slices/localitySlice.js';

const categories = [
  { id: 'SUSPICIOUS_ACTIVITY', label: 'Suspicious Activity', icon: '👁️' },
  { id: 'HARASSMENT', label: 'Harassment', icon: '⚠️' },
  { id: 'THEFT', label: 'Theft / Vandalism', icon: '🔓' },
  { id: 'INFRASTRUCTURE', label: 'Broken Lighting / Hazard', icon: '💡' },
  { id: 'ACCIDENT', label: 'Road Accident', icon: '🚧' },
  { id: 'OTHER', label: 'Other Concern', icon: '📌' }
];

export const ReportIncidentScreen = ({ navigation }) => {
  const { colors, typography, spacing } = useTheme();
  const dispatch = useDispatch();
  const user = useSelector((state) => state.auth.user);
  const liveGps = useSelector((state) => state.locality.liveGpsLocation);
  const selectedLocality = useSelector((state) => state.locality.selectedLocality);
  const { isSubmitting } = useSelector((state) => state.reports);

  const [category, setCategory] = useState('SUSPICIOUS_ACTIVITY');
  const [severity, setSeverity] = useState('MEDIUM');
  const [description, setDescription] = useState('');
  const [locationName, setLocationName] = useState(liveGps?.localityName || '');
  const [gpsCoords, setGpsCoords] = useState(liveGps || null);
  const [detectingGps, setDetectingGps] = useState(false);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [errors, setErrors] = useState({});

  const handleDetectLocation = async () => {
    try {
      setDetectingGps(true);
      const pos = await locationService.getCurrentPosition({ allowIpFallback: true });
      setGpsCoords(pos);
      dispatch(setLiveGpsLocation(pos));
      if (!locationName.trim() && pos.localityName) {
        setLocationName(pos.localityName);
      }
    } catch (e) {
      Alert.alert('Location Error', e?.message || 'Unable to acquire GPS location.');
    } finally {
      setDetectingGps(false);
    }
  };

  const validate = () => {
    const errs = {};
    if (!description.trim() || description.trim().length < 10) {
      errs.description = 'Please provide at least 10 characters describing the issue';
    }
    if (!locationName.trim()) {
      errs.locationName = 'Approximate landmark or street name is required';
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async () => {
    if (!validate()) return;

    let lat = gpsCoords?.latitude || liveGps?.latitude || selectedLocality?.centerLatitude || user?.locality?.centerLatitude;
    let lng = gpsCoords?.longitude || liveGps?.longitude || selectedLocality?.centerLongitude || user?.locality?.centerLongitude;

    if (lat == null || lng == null) {
      try {
        const pos = await locationService.getCurrentPosition({ allowIpFallback: true });
        lat = pos.latitude;
        lng = pos.longitude;
      } catch (e) {}
    }

    if (lat == null || lng == null) {
      Alert.alert('Location Required', 'Tap "Use My Live GPS" or select a locality before submitting.');
      return;
    }

    const validLocalityId = user?.locality?._id || user?.locality || selectedLocality?._id;

    try {
      await dispatch(
        submitReport({
          description: `${description.trim()} (Near landmark: ${locationName.trim()})`,
          category,
          severity,
          latitude: lat,
          longitude: lng,
          isAnonymous,
          locality: validLocalityId
        })
      ).unwrap();

      Alert.alert(
        'Report Submitted',
        'Thank you for contributing to neighborhood safety. Your report has been dispatched to the locality feed.',
        [{ text: 'OK', onPress: () => navigation.goBack() }]
      );
    } catch (err) {
      Alert.alert('Submission Error', err || 'Failed to submit incident report');
    }
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['bottom']}>
      <Emergency112Bar />

      <ScrollView contentContainerStyle={[styles.content, { padding: spacing.md }]}>
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>
          Submit Incident Report
        </Text>
        <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
          Help your locality stay alert. Coordinates are fuzzed for citizen privacy.
        </Text>

        {/* Categories */}
        <Text style={[styles.sectionLabel, { color: colors.textPrimary, marginTop: spacing.md }]}>
          Category
        </Text>
        <View style={styles.categoryGrid}>
          {categories.map((cat) => {
            const isSelected = category === cat.id;
            return (
              <TouchableOpacity
                key={cat.id}
                onPress={() => setCategory(cat.id)}
                style={[
                  styles.categoryChip,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                  isSelected && { backgroundColor: colors.primary, borderColor: colors.primary }
                ]}
              >
                <Text style={styles.catIcon}>{cat.icon}</Text>
                <Text
                  style={[
                    styles.catLabel,
                    { color: isSelected ? '#FFFFFF' : colors.textPrimary }
                  ]}
                >
                  {cat.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Severity */}
        <Text style={[styles.sectionLabel, { color: colors.textPrimary, marginTop: spacing.md }]}>
          Severity Level
        </Text>
        <View style={styles.severityRow}>
          {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((lvl) => (
            <TouchableOpacity
              key={lvl}
              onPress={() => setSeverity(lvl)}
              style={[
                styles.severityBtn,
                { backgroundColor: colors.surface, borderColor: colors.border },
                severity === lvl && { backgroundColor: colors.secondary, borderColor: colors.secondary }
              ]}
            >
              <Text style={[styles.severityText, { color: severity === lvl ? '#FFFFFF' : colors.textPrimary }]}>
                {lvl}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Landmark */}
        <View style={{ marginTop: spacing.md }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <Text style={[styles.sectionLabel, { color: colors.textPrimary, marginBottom: 0 }]}>
              Nearest Landmark / Cross Street
            </Text>
            <TouchableOpacity onPress={handleDetectLocation} disabled={detectingGps}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.primary }}>
                {detectingGps ? '⏳ Locating...' : '🎯 Use My Live GPS'}
              </Text>
            </TouchableOpacity>
          </View>
          <AppInput
            placeholder="Enter nearby landmark or cross street"
            value={locationName}
            onChangeText={setLocationName}
            error={errors.locationName}
          />
        </View>

        {/* Description */}
        <View style={{ marginTop: spacing.xs }}>
          <AppInput
            label="Incident Description"
            placeholder="Describe what occurred, any hazards, or details neighbors should know..."
            multiline
            numberOfLines={4}
            value={description}
            onChangeText={setDescription}
            error={errors.description}
          />
        </View>

        {/* Anonymous Toggle */}
        <AppCard style={styles.anonCard}>
          <View style={styles.anonRow}>
            <View style={{ flex: 1, marginRight: 12 }}>
              <Text style={[styles.anonTitle, { color: colors.textPrimary }]}>
                Report Anonymously
              </Text>
              <Text style={[styles.anonDesc, { color: colors.textSecondary }]}>
                Your name and profile will be masked as "Anonymous Citizen" across all community views.
              </Text>
            </View>
            <Switch
              value={isAnonymous}
              onValueChange={setIsAnonymous}
              trackColor={{ false: colors.border, true: colors.primary }}
            />
          </View>
        </AppCard>

        {/* Submit Button */}
        <AppButton
          title="Submit Incident Report"
          onPress={handleSubmit}
          loading={isSubmitting}
          style={{ marginTop: spacing.lg, marginBottom: spacing.xl }}
        />
      </ScrollView>
    </SafeAreaView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flexGrow: 1 },
  headerTitle: { fontSize: 22, fontWeight: 'bold' },
  headerSubtitle: { fontSize: 13, marginTop: 4, lineHeight: 18 },
  sectionLabel: { fontSize: 13, fontWeight: '700', marginBottom: 8 },
  categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 },
  categoryChip: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    margin: '1%'
  },
  catIcon: { fontSize: 18, marginRight: 8 },
  catLabel: { fontSize: 12, fontWeight: '600' },
  severityRow: { flexDirection: 'row', justifyContent: 'space-between' },
  severityBtn: {
    flex: 1,
    paddingVertical: 8,
    marginHorizontal: 3,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center'
  },
  severityText: { fontSize: 11, fontWeight: '700' },
  anonCard: { marginTop: 14, padding: 14 },
  anonRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  anonTitle: { fontSize: 14, fontWeight: '700' },
  anonDesc: { fontSize: 11, marginTop: 2, lineHeight: 15 }
});

export default ReportIncidentScreen;
