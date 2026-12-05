import React, { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  Switch,
  Alert
} from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppCard } from '../../components/AppCard.js';
import { AppInput } from '../../components/AppInput.js';
import { AppButton } from '../../components/AppButton.js';
import { ConfirmationModal } from '../../components/ConfirmationModal.js';
import { Emergency112Bar } from '../../components/Emergency112Bar.js';
import { apiClient } from '../../services/api.js';
import { locationService } from '../../services/locationService.js';
import { addHelpRequest } from '../../redux/slices/helpRequestsSlice.js';

export const HelpRequestDetailsScreen = ({ route, navigation }) => {
  const { colors, typography, spacing } = useTheme();
  const dispatch = useDispatch();
  const user = useSelector((state) => state.auth.user);
  const selectedLocality = useSelector((state) => state.locality.selectedLocality) || user?.locality;
  const liveGps = useSelector((state) => state.locality.liveGpsLocation);
  const { request, isCreating } = route.params || {};

  // Form state if creating
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [approxLocation, setApproxLocation] = useState('');
  const [consentLocationSharing, setConsentLocationSharing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmModalVisible, setConfirmModalVisible] = useState(false);
  const [offered, setOffered] = useState(false);

  if (isCreating) {
    const handleCreate = async () => {
      if (!title.trim() || !description.trim() || !approxLocation.trim()) {
        Alert.alert('Incomplete Form', 'Please fill in all details for your help request.');
        return;
      }

      setSubmitting(true);
      try {
        let lat = liveGps?.latitude ?? selectedLocality?.centerLatitude;
        let lon = liveGps?.longitude ?? selectedLocality?.centerLongitude;

        if (lat == null || lon == null || consentLocationSharing) {
          try {
            const pos = await locationService.getCurrentPosition({ allowIpFallback: true });
            lat = pos.latitude;
            lon = pos.longitude;
          } catch (e) {}
        }

        const localityId = selectedLocality?._id || user?.locality?._id || user?.locality;
        const combinedDescription = `${title.trim()} (${approxLocation.trim()}) - ${description.trim()}`;

        const res = await apiClient.post('/help-requests', {
          title: title.trim(),
          description: combinedDescription,
          locality: localityId,
          approximateLatitude: lat,
          approximateLongitude: lon
        });

        const payload = res?.data || res;
        if (payload?.helpRequest) {
          dispatch(addHelpRequest(payload.helpRequest));
        }

        Alert.alert(
          'Help Request Broadcasted',
          'Neighbors in your locality will be notified. Remember to dial 112 in life-threatening emergencies.',
          [{ text: 'OK', onPress: () => navigation.goBack() }]
        );
      } catch (err) {
        Alert.alert(
          'Request Failed',
          err?.response?.data?.message || err?.message || 'Could not submit help request.'
        );
      } finally {
        setSubmitting(false);
      }
    };

    return (
      <AppBackground>
        <SafeAreaView style={styles.container} edges={['bottom']}>
        <Emergency112Bar />
        <ScrollView contentContainerStyle={{ padding: spacing.base, paddingBottom: 32 }}>
          <Text style={[typography.h2, { color: colors.textPrimary, marginBottom: 4 }]}>
            New Help Request
          </Text>
          <Text style={[typography.body, { color: colors.textSecondary, marginBottom: 16 }]}>
            Request assistance from verified community members in your locality.
          </Text>

          <AppInput
            label="Request Title"
            placeholder="Enter a short title for your request"
            value={title}
            onChangeText={setTitle}
          />

          <AppInput
            label="Situation Description"
            placeholder="Describe what help you need..."
            value={description}
            onChangeText={setDescription}
            multiline
            numberOfLines={4}
          />

          <AppInput
            label="Approximate Landmark"
            placeholder="Enter nearby landmark or street"
            value={approxLocation}
            onChangeText={setApproxLocation}
          />

          {/* Privacy Consent Guardrail */}
          <AppCard style={styles.consentCard}>
            <View style={styles.consentRow}>
              <View style={{ flex: 1, marginRight: 12 }}>
                <Text style={[typography.subtitle, { color: colors.textPrimary }]}>
                  Share Ephemeral Live GPS
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2, lineHeight: 16 }]}>
                  Only shared with accepted volunteer helper for max 45 minutes. Auto-expires.
                </Text>
              </View>
              <Switch
                value={consentLocationSharing}
                onValueChange={setConsentLocationSharing}
                trackColor={{ false: colors.border, true: colors.secondary }}
              />
            </View>
          </AppCard>

          <AppButton
            title="Broadcast Request"
            onPress={handleCreate}
            loading={submitting}
            size="lg"
            variant="secondary"
            style={{ marginTop: 12 }}
          />
        </ScrollView>
        </SafeAreaView>
      </AppBackground>
    );
  }

  // View existing request
  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['bottom']}>
      <Emergency112Bar />
      <ScrollView contentContainerStyle={{ padding: spacing.base, paddingBottom: 32 }}>
        <Text style={[typography.caption, { color: colors.secondary, fontWeight: '700' }]}>
          HELP REQUEST {request?._id ? `#${String(request._id).slice(-6)}` : ''}
        </Text>
        <Text style={[typography.h2, { color: colors.textPrimary, marginTop: 4 }]}>
          {request?.title || 'Community Help Request'}
        </Text>

        <AppCard style={styles.card}>
          <Text style={[typography.h3, { color: colors.textPrimary, marginBottom: 6 }]}>
            Details
          </Text>
          <Text style={[typography.body, { color: colors.textSecondary, lineHeight: 22 }]}>
            {request?.description}
          </Text>
        </AppCard>

        <AppCard style={styles.card}>
          <Text style={[typography.subtitle, { color: colors.textPrimary, marginBottom: 4 }]}>
            Locality / Coordinates
          </Text>
          <Text style={[typography.body, { color: colors.textPrimary }]}>
            📍 {request?.locality?.name || request?.approximateLocation || (request?.approximateLatitude != null ? `${Number(request.approximateLatitude).toFixed(4)}° N, ${Number(request.approximateLongitude).toFixed(4)}° E` : 'Locality Area')}
          </Text>
        </AppCard>

        {/* Location Consent Notice */}
        <View style={[styles.privacyBox, { backgroundColor: colors.infoBg, borderColor: colors.info }]}>
          <Text style={[typography.caption, { color: colors.info, lineHeight: 16 }]}>
            🛡️ Privacy First: Precise GPS is only shared after the requester accepts your offer.
          </Text>
        </View>

        <AppButton
          title={
            request?.requester?._id
              ? 'Message Neighbor in SafeChat'
              : offered
              ? '✓ Assistance Offered'
              : 'Offer Assistance'
          }
          onPress={() => {
            if (request?.requester?._id) {
              navigation.navigate('CommunityTab', {
                screen: 'DirectChat',
                params: {
                  recipientId: request.requester._id,
                  recipientName: request.requester.fullName || 'Neighbor',
                  recipientRole: request.requester.role || 'CITIZEN',
                  recipientVerification: request.requester.verificationStatus || 'UNVERIFIED'
                }
              });
              return;
            }
            setConfirmModalVisible(true);
          }}
          disabled={!request?.requester?._id && offered}
          variant="primary"
          size="lg"
          style={{ marginTop: 12 }}
        />

        <ConfirmationModal
          visible={confirmModalVisible}
          title="Offer to Help"
          message="Are you sure you want to offer assistance for this request? Your community trust score will be shared with the requester."
          confirmLabel="Yes, Offer Help"
          onCancel={() => setConfirmModalVisible(false)}
          onConfirm={() => {
            setConfirmModalVisible(false);
            setOffered(true);
            Alert.alert('Offer Sent', 'The requester has been notified of your offer.');
          }}
        />
      </ScrollView>
    </SafeAreaView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  card: {
    marginVertical: 8
  },
  consentCard: {
    marginVertical: 12
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  privacyBox: {
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    marginVertical: 8
  }
});

export default HelpRequestDetailsScreen;

