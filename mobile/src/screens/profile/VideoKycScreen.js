import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Alert,
  Platform,
  ActivityIndicator,
  KeyboardAvoidingView,
  Image,
  useWindowDimensions
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { useSelector, useDispatch } from 'react-redux';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppCard } from '../../components/AppCard.js';
import { AppInput } from '../../components/AppInput.js';
import { AppButton } from '../../components/AppButton.js';
import authApi from '../../services/authApi.js';
import { setVerificationFromKyc } from '../../redux/slices/authSlice.js';

const ID_TYPE_OPTIONS = [
  { key: 'AADHAAR', label: 'Aadhaar' },
  { key: 'PAN', label: 'PAN Card' },
  { key: 'VOTER_ID', label: 'Voter ID' },
  { key: 'DRIVING_LICENSE', label: 'Driving License' },
  { key: 'COLLEGE_OR_WORK_ID', label: 'College / Work ID' }
];

const MAX_RECORD_SECONDS = 15;

export const VideoKycScreen = ({ navigation }) => {
  const { colors, typography } = useTheme();
  const { width: screenWidth } = useWindowDimensions();
  const isCompactScreen = screenWidth < 375;
  const dispatch = useDispatch();

  const user = useSelector((state) => state.auth.user);
  const selectedLocality = useSelector(
    (state) => state.locality.selectedLocality || state.locality.currentLocality || state.auth.user?.locality
  );

  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [micPermission, requestMicPermission] = useMicrophonePermissions();

  const cameraRef = useRef(null);
  const timerRef = useRef(null);
  const webFileInputRef = useRef(null);
  const webDocInputRef = useRef(null);
  const hasLoadedInitialRef = useRef(false);

  const [loadingStatus, setLoadingStatus] = useState(true);
  const [kycStatus, setKycStatus] = useState(user?.kycStatus || 'NOT_SUBMITTED');
  const [verificationStatus, setVerificationStatus] = useState(user?.verificationStatus || 'UNVERIFIED');
  const [rejectionReason, setRejectionReason] = useState(user?.kycRejectionReason || '');
  const [latestSubmission, setLatestSubmission] = useState(null);

  // Form fields
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState('');
  const [idType, setIdType] = useState('AADHAAR');
  const [idNumber, setIdNumber] = useState('');
  const [address, setAddress] = useState(selectedLocality?.name ? `${selectedLocality.name}` : '');
  const [challengeCode, setChallengeCode] = useState('SC-1024');

  // Video capture state
  const [showCamera, setShowCamera] = useState(false);
  const [cameraFacing, setCameraFacing] = useState('front');
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [recordedVideo, setRecordedVideo] = useState(null); // { uri, name, type, durationSec, webFile? }
  const [documentPhoto, setDocumentPhoto] = useState(null); // { uri, name, type, webFile? }
  const [submitting, setSubmitting] = useState(false);
  const [formExpanded, setFormExpanded] = useState(false);

  const loadKycState = useCallback(async ({ silent = false, fetchChallenge = false } = {}) => {
    try {
      if (!silent) setLoadingStatus(true);
      const [statusRes, challengeRes] = await Promise.all([
        authApi.getKycStatus(),
        fetchChallenge ? authApi.getKycChallenge() : Promise.resolve(null)
      ]);

      const statusData = statusRes?.data || {};
      const challengeData = challengeRes?.data || {};

      const nextVer = statusData.verificationStatus || 'UNVERIFIED';
      const nextKyc = statusData.kycStatus || 'NOT_SUBMITTED';
      const nextReason = statusData.kycRejectionReason || '';

      setVerificationStatus(nextVer);
      setKycStatus(nextKyc);
      setRejectionReason(nextReason);
      setLatestSubmission(statusData.latestSubmission || null);

      dispatch(
        setVerificationFromKyc({
          verificationStatus: nextVer,
          kycStatus: nextKyc,
          kycRejectionReason: nextReason
        })
      );

      if (challengeData.verificationCode) {
        setChallengeCode(challengeData.verificationCode);
      }
      if (challengeData.fullName) {
        setFullName((prev) => prev || challengeData.fullName);
      }
      if (nextKyc === 'REJECTED' || nextKyc === 'NOT_SUBMITTED') {
        setFormExpanded(true);
      } else if (nextVer === 'VERIFIED') {
        setFormExpanded(false);
      }
    } catch (err) {
      // Non-fatal; allow user to fill form if offline or retry
    } finally {
      if (!silent) setLoadingStatus(false);
    }
  }, [dispatch]);

  useEffect(() => {
    if (!hasLoadedInitialRef.current) {
      hasLoadedInitialRef.current = true;
      loadKycState({ silent: false, fetchChallenge: true });
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [loadKycState]);

  // Refresh KYC approval status when screen focuses
  useFocusEffect(
    useCallback(() => {
      if (hasLoadedInitialRef.current) {
        loadKycState({ silent: true, fetchChallenge: false });
      }
    }, [loadKycState])
  );

  // Sync live updates pushed via Socket.IO
  useEffect(() => {
    if (user?.verificationStatus) {
      setVerificationStatus(user.verificationStatus);
    }
    if (user?.kycStatus) {
      setKycStatus(user.kycStatus);
    }
    if (user?.kycRejectionReason !== undefined) {
      setRejectionReason(user.kycRejectionReason);
    }
  }, [user?.verificationStatus, user?.kycStatus, user?.kycRejectionReason]);

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const handleOpenLiveRecorder = async () => {
    if (Platform.OS === 'web') {
      if (webFileInputRef.current) {
        webFileInputRef.current.click();
      }
      return;
    }

    const cam = cameraPermission?.granted ? cameraPermission : await requestCameraPermission();
    const mic = micPermission?.granted ? micPermission : await requestMicPermission();

    if (!cam?.granted || !mic?.granted) {
      Alert.alert(
        'Camera & Microphone Needed',
        'SafeCircle requires Camera and Microphone access so you can record a short live Video KYC clip for Police approval.'
      );
      return;
    }

    setShowCamera(true);
  };

  const handleStartRecording = async () => {
    if (!cameraRef.current || isRecording) return;
    try {
      setIsRecording(true);
      setElapsedSeconds(0);
      stopTimer();
      timerRef.current = setInterval(() => {
        setElapsedSeconds((prev) => {
          if (prev + 1 >= MAX_RECORD_SECONDS) {
            stopTimer();
          }
          return prev + 1;
        });
      }, 1000);

      const video = await cameraRef.current.recordAsync({
        maxDuration: MAX_RECORD_SECONDS,
        maxFileSize: 10 * 1024 * 1024
      });

      stopTimer();
      setIsRecording(false);
      setShowCamera(false);

      if (video?.uri) {
        setRecordedVideo({
          uri: video.uri,
          name: `safecircle_kyc_${Date.now()}.mp4`,
          type: 'video/mp4',
          durationSec: Math.max(elapsedSeconds, 1)
        });
      }
    } catch (err) {
      stopTimer();
      setIsRecording(false);
      Alert.alert('Recording Failed', err?.message || 'Unable to record video. Please grant camera & microphone permission and try again.');
    }
  };

  const handleStopRecording = () => {
    if (cameraRef.current && isRecording) {
      stopTimer();
      cameraRef.current.stopRecording();
    }
  };

  const handleWebFileSelect = (event) => {
    const file = event?.target?.files?.[0];
    if (!file) return;
    if (!String(file.type || '').startsWith('video/')) {
      Alert.alert('Invalid File', 'Please select or record a valid video file.');
      return;
    }
    setRecordedVideo({
      uri: URL.createObjectURL(file),
      name: file.name || `safecircle_kyc_${Date.now()}.mp4`,
      type: file.type || 'video/mp4',
      webFile: file
    });
  };

  const handlePickDocumentFromGallery = async () => {
    if (Platform.OS === 'web') {
      if (webDocInputRef.current) webDocInputRef.current.click();
      return;
    }
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm?.granted) {
        Alert.alert('Permission Needed', 'Please allow gallery access to upload your Aadhaar / ID photo.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.75
      });
      if (!result.canceled && result.assets?.[0]?.uri) {
        const asset = result.assets[0];
        setDocumentPhoto({
          uri: asset.uri,
          name: asset.fileName || `kyc_id_${Date.now()}.jpg`,
          type: asset.mimeType || 'image/jpeg'
        });
      }
    } catch (err) {
      Alert.alert('Gallery Error', err?.message || 'Unable to pick document image.');
    }
  };

  const handleTakeDocumentPhoto = async () => {
    if (Platform.OS === 'web') {
      if (webDocInputRef.current) webDocInputRef.current.click();
      return;
    }
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm?.granted) {
        Alert.alert('Permission Needed', 'Please allow camera permission to photograph your Aadhaar / ID card.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        cameraType: ImagePicker.CameraType.back,
        quality: 0.75
      });
      if (!result.canceled && result.assets?.[0]?.uri) {
        const asset = result.assets[0];
        setDocumentPhoto({
          uri: asset.uri,
          name: asset.fileName || `kyc_id_${Date.now()}.jpg`,
          type: asset.mimeType || 'image/jpeg'
        });
      }
    } catch (err) {
      Alert.alert('Camera Error', err?.message || 'Unable to capture document photo.');
    }
  };

  const handleWebDocSelect = (event) => {
    const file = event?.target?.files?.[0];
    if (!file) return;
    if (!String(file.type || '').startsWith('image/')) {
      Alert.alert('Invalid Image', 'Please select a valid JPG or PNG image of your Aadhaar / ID card.');
      return;
    }
    setDocumentPhoto({
      uri: URL.createObjectURL(file),
      name: file.name || `kyc_id_${Date.now()}.jpg`,
      type: file.type || 'image/jpeg',
      webFile: file
    });
  };

  const handleSubmitKyc = async () => {
    const trimmedName = fullName.trim();
    const cleanPhone = phone.replace(/[^\d+]/g, '').trim();
    const cleanId = idNumber.trim();
    const cleanAddr = address.trim();

    if (trimmedName.length < 2) {
      Alert.alert('Missing Detail', 'Please enter your full legal name.');
      return;
    }
    if (!/^(?:\+?91)?[6-9]\d{9}$/.test(cleanPhone)) {
      Alert.alert('Invalid Mobile Number', 'Please enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (cleanId.length < 4) {
      Alert.alert('Missing ID Number', 'Please enter your selected ID number (minimum 4 digits/characters).');
      return;
    }
    if (cleanAddr.length < 5) {
      Alert.alert('Missing Address', 'Please enter your complete residential street/locality address.');
      return;
    }
    if (!documentPhoto?.uri && !documentPhoto?.webFile) {
      Alert.alert('ID Photo Required', 'Please upload or capture a clear photo of your Aadhaar / ID card.');
      return;
    }
    if (!recordedVideo?.uri && !recordedVideo?.webFile) {
      Alert.alert('Video Required', 'Please record your live Video KYC speaking your name and KYC code.');
      return;
    }

    try {
      setSubmitting(true);
      const formData = new FormData();
      formData.append('fullName', trimmedName);
      formData.append('phone', cleanPhone);
      formData.append('idType', idType);
      formData.append('idNumber', cleanId);
      formData.append('address', cleanAddr);
      formData.append('verificationCode', challengeCode);

      if (Platform.OS === 'web' && documentPhoto.webFile) {
        formData.append('documentPhoto', documentPhoto.webFile, documentPhoto.name);
      } else {
        formData.append('documentPhoto', {
          uri: documentPhoto.uri,
          name: documentPhoto.name || `kyc_doc_${Date.now()}.jpg`,
          type: documentPhoto.type || 'image/jpeg'
        });
      }

      if (Platform.OS === 'web' && recordedVideo.webFile) {
        formData.append('video', recordedVideo.webFile, recordedVideo.name);
      } else {
        formData.append('video', {
          uri: recordedVideo.uri,
          name: recordedVideo.name || `kyc_${Date.now()}.mp4`,
          type: recordedVideo.type || 'video/mp4'
        });
      }

      const res = await authApi.submitVideoKyc(formData);
      const payload = res?.data || {};

      setVerificationStatus(payload.verificationStatus || 'PENDING');
      setKycStatus(payload.kycStatus || 'PENDING');
      setRejectionReason('');
      setLatestSubmission(payload.submission || null);
      setRecordedVideo(null);
      setDocumentPhoto(null);
      setFormExpanded(false);

      dispatch(
        setVerificationFromKyc({
          verificationStatus: payload.verificationStatus || 'PENDING',
          kycStatus: payload.kycStatus || 'PENDING',
          kycRejectionReason: '',
          fullName: trimmedName
        })
      );

      Alert.alert(
        'Video KYC Submitted',
        'Your details and live KYC video have been sent to the Police Portal for review. You will be notified once approved.'
      );
    } catch (err) {
      Alert.alert('Upload Failed', err?.message || 'Unable to submit Video KYC. Keep clip under 15 seconds.');
    } finally {
      setSubmitting(false);
    }
  };

  const renderStatusBanner = () => {
    if (verificationStatus === 'VERIFIED') {
      return (
        <AppCard style={[styles.statusCard, { borderColor: colors.success, backgroundColor: colors.successBg }]}>
          <View style={styles.statusRow}>
            <Ionicons name="shield-checkmark" size={26} color={colors.success} />
            <View style={{ flex: 1 }}>
              <Text style={[typography.subtitle, { color: colors.success }]}>
                Police Verified Citizen ✓
              </Text>
              <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>
                Your Video KYC was approved by Police. All neighborhood chat, DMs, and SOS responder tools are active.
              </Text>
            </View>
          </View>
        </AppCard>
      );
    }

    if (kycStatus === 'PENDING' || verificationStatus === 'PENDING') {
      return (
        <AppCard style={[styles.statusCard, { borderColor: colors.warning, backgroundColor: colors.warningBg }]}>
          <View style={styles.statusRow}>
            <Ionicons name="time" size={26} color={colors.warning} />
            <View style={{ flex: 1 }}>
              <Text style={[typography.subtitle, { color: colors.warning }]}>
                Pending Police Review
              </Text>
              <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>
                Your Video KYC ({latestSubmission?.verificationCode || challengeCode}) is queued on the Police Portal.
              </Text>
              {latestSubmission ? (
                <Text style={[typography.caption, { color: colors.textMuted, marginTop: 6 }]}>
                  Submitted ID: {latestSubmission.idType} ({latestSubmission.idNumberMasked})
                </Text>
              ) : null}
            </View>
          </View>
          <TouchableOpacity
            onPress={() => setFormExpanded((v) => !v)}
            style={[styles.secondaryActionBtn, { borderColor: colors.warning }]}
          >
            <Text style={{ color: colors.warning, fontSize: 12, fontWeight: '700' }}>
              {formExpanded ? 'Hide Re-submission Form' : 'Re-record / Update Video KYC'}
            </Text>
          </TouchableOpacity>
        </AppCard>
      );
    }

    if (kycStatus === 'REJECTED') {
      return (
        <AppCard style={[styles.statusCard, { borderColor: colors.danger, backgroundColor: colors.dangerBg }]}>
          <View style={styles.statusRow}>
            <Ionicons name="alert-circle" size={26} color={colors.danger} />
            <View style={{ flex: 1 }}>
              <Text style={[typography.subtitle, { color: colors.danger }]}>
                Video KYC Rejected — Action Needed
              </Text>
              <Text style={[typography.caption, { color: colors.textPrimary, marginTop: 3 }]}>
                Police Reason: {rejectionReason || 'Details or face/code were not clear. Please re-record clearly.'}
              </Text>
            </View>
          </View>
        </AppCard>
      );
    }

    return (
      <AppCard style={[styles.statusCard, { borderColor: colors.primary + '44', backgroundColor: colors.primaryLight }]}>
        <View style={styles.statusRow}>
          <Ionicons name="videocam" size={26} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={[typography.subtitle, { color: colors.primary }]}>
              Police Video KYC Required
            </Text>
            <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>
              Enter your details and record a 5–15 second video holding your ID &amp; speaking your live code to prevent misuse.
            </Text>
          </View>
        </View>
      </AppCard>
    );
  };

  if (showCamera && Platform.OS !== 'web') {
    return (
      <SafeAreaView style={[styles.cameraScreen, { backgroundColor: '#000000' }]} edges={['top', 'bottom']}>
        <CameraView
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          facing={cameraFacing}
          mode="video"
          videoQuality="480p"
        />

        {/* Top Prompt Overlay */}
        <View style={styles.cameraTopOverlay}>
          <View style={styles.cameraHeaderRow}>
            <TouchableOpacity
              onPress={() => {
                if (isRecording) handleStopRecording();
                setShowCamera(false);
              }}
              style={styles.cameraCloseBtn}
            >
              <Ionicons name="close" size={22} color="#FFFFFF" />
            </TouchableOpacity>

            <View style={[styles.recBadge, { backgroundColor: isRecording ? '#DC2626' : 'rgba(0,0,0,0.6)' }]}>
              <View style={[styles.recDot, { backgroundColor: isRecording ? '#FFFFFF' : '#FF6766' }]} />
              <Text style={styles.recText}>
                {isRecording ? `REC ${elapsedSeconds}s / ${MAX_RECORD_SECONDS}s` : 'READY (MAX 15s)'}
              </Text>
            </View>

            <TouchableOpacity
              disabled={isRecording}
              onPress={() => setCameraFacing((f) => (f === 'front' ? 'back' : 'front'))}
              style={[styles.cameraCloseBtn, isRecording && { opacity: 0.4 }]}
            >
              <Ionicons name="camera-reverse" size={20} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          <View style={styles.scriptCard}>
            <Text style={styles.scriptLabel}>HOLD YOUR ID &amp; READ ALOUD:</Text>
            <Text style={styles.scriptText}>
              "My name is <Text style={{ fontWeight: '800', color: '#FFE3B3' }}>{fullName || 'Citizen'}</Text>, my
              SafeCircle KYC code is{' '}
              <Text style={{ fontWeight: '900', color: '#FFB173' }}>{challengeCode}</Text>, and I live in{' '}
              <Text style={{ fontWeight: '800', color: '#FFE3B3' }}>{selectedLocality?.name || address || 'this locality'}</Text>."
            </Text>
          </View>
        </View>

        {/* Bottom Record Controls */}
        <View style={styles.cameraBottomBar}>
          <TouchableOpacity
            onPress={isRecording ? handleStopRecording : handleStartRecording}
            activeOpacity={0.85}
            style={[
              styles.shutterOuter,
              { borderColor: isRecording ? '#EF4444' : '#FFFFFF' }
            ]}
          >
            <View
              style={[
                isRecording ? styles.shutterStopSquare : styles.shutterInnerCircle,
                { backgroundColor: '#CA2851' }
              ]}
            />
          </TouchableOpacity>
          <Text style={styles.cameraHint}>
            {isRecording ? 'Tap red square to finish recording' : 'Tap button to start 5–15s Video KYC'}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const showSubmissionForm =
    verificationStatus !== 'VERIFIED' && (formExpanded || kycStatus !== 'PENDING');

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['bottom']}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            {loadingStatus ? (
              <View style={styles.loadingWrap}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 8 }]}>
                  Checking Police KYC status...
                </Text>
              </View>
            ) : (
              renderStatusBanner()
            )}

            {showSubmissionForm ? (
              <AppCard style={styles.formCard}>
                <Text style={[typography.h3, { color: colors.textPrimary, marginBottom: 4 }]}>
                  Step 1: Identity Details
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginBottom: 14 }]}>
                  These details appear alongside your video on the Police Portal for verification.
                </Text>

                <AppInput
                  label="Full Legal Name"
                  value={fullName}
                  onChangeText={setFullName}
                  placeholder="Enter full name as on Government ID"
                  autoCapitalize="words"
                />

                <AppInput
                  label="Mobile Number (10 digits)"
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="e.g. 9876543210"
                  keyboardType="phone-pad"
                  maxLength={13}
                />

                <Text style={[typography.subtitle, { color: colors.textPrimary, fontSize: 13, marginBottom: 8 }]}>
                  Select ID Proof Type
                </Text>
                <View style={styles.chipRow}>
                  {ID_TYPE_OPTIONS.map((opt) => {
                    const active = idType === opt.key;
                    return (
                      <TouchableOpacity
                        key={opt.key}
                        onPress={() => setIdType(opt.key)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? colors.primary : colors.surfaceSecondary,
                            borderColor: active ? colors.primary : colors.border
                          }
                        ]}
                      >
                        <Text
                          style={{
                            color: active ? '#FFFFFF' : colors.textPrimary,
                            fontSize: 12,
                            fontWeight: '700'
                          }}
                        >
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <AppInput
                  label="ID Number (Last 4 digits or Full ID)"
                  value={idNumber}
                  onChangeText={setIdNumber}
                  placeholder="Masked automatically for privacy"
                  autoCapitalize="characters"
                  maxLength={20}
                />

                <AppInput
                  label="Current Residential Address"
                  value={address}
                  onChangeText={setAddress}
                  placeholder="House/Street, Locality, City"
                  autoCapitalize="words"
                  multiline
                  numberOfLines={2}
                />

                <View style={[styles.divider, { backgroundColor: colors.divider }]} />

                <Text style={[typography.h3, { color: colors.textPrimary, marginBottom: 4 }]}>
                  Step 2: Upload Aadhaar / ID Document Photo
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginBottom: 10 }]}>
                  Upload or photograph your Aadhaar / selected ID card so Police can match it with your video.
                </Text>

                {Platform.OS === 'web' && (
                  <input
                    ref={webDocInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={handleWebDocSelect}
                  />
                )}

                {documentPhoto ? (
                  <View style={[styles.docPreviewWrap, { borderColor: colors.success, backgroundColor: colors.successBg }]}>
                    <Image source={{ uri: documentPhoto.uri }} style={styles.docPreviewImage} resizeMode="cover" />
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.subtitle, { color: colors.success, fontSize: 13 }]}>
                        ID Document Photo Attached ✓
                      </Text>
                      <Text style={[typography.caption, { color: colors.textSecondary }]} numberOfLines={1}>
                        {documentPhoto.name}
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 12, marginTop: 6 }}>
                        <TouchableOpacity onPress={handlePickDocumentFromGallery}>
                          <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>Change Photo</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => setDocumentPhoto(null)}>
                          <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '700' }}>Remove</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                ) : (
                  <View style={[styles.docActionRow, isCompactScreen && { flexDirection: 'column' }]}>
                    <TouchableOpacity
                      onPress={handleTakeDocumentPhoto}
                      style={[styles.docPickBtn, { borderColor: colors.primary, backgroundColor: colors.primaryLight }]}
                    >
                      <Ionicons name="camera" size={18} color={colors.primary} />
                      <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>
                        Photo ID Card
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={handlePickDocumentFromGallery}
                      style={[styles.docPickBtn, { borderColor: colors.border, backgroundColor: colors.surfaceSecondary }]}
                    >
                      <Ionicons name="images" size={18} color={colors.textPrimary} />
                      <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '700' }}>
                        Upload from Gallery
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                <View style={[styles.divider, { backgroundColor: colors.divider }]} />

                <Text style={[typography.h3, { color: colors.textPrimary, marginBottom: 6 }]}>
                  Step 3: Record Live KYC Video
                </Text>

                <View style={[styles.codeBox, { backgroundColor: colors.surfaceSecondary, borderColor: colors.primary + '55' }]}>
                  <Text style={[typography.caption, { color: colors.textMuted, fontWeight: '700' }]}>
                    YOUR LIVE CHALLENGE CODE
                  </Text>
                  <Text style={[styles.challengeCodeText, { color: colors.primary }]}>
                    {challengeCode}
                  </Text>
                  <Text style={[typography.caption, { color: colors.textSecondary, textAlign: 'center', marginTop: 4 }]}>
                    Hold your face &amp; ID clearly on camera and speak your name, this code, and your locality (5–15 seconds).
                  </Text>
                </View>

                {Platform.OS === 'web' && (
                  <input
                    ref={webFileInputRef}
                    type="file"
                    accept="video/*"
                    capture="user"
                    style={{ display: 'none' }}
                    onChange={handleWebFileSelect}
                  />
                )}

                {recordedVideo ? (
                  <View style={[styles.recordedBox, { backgroundColor: colors.successBg, borderColor: colors.success }]}>
                    <Ionicons name="checkmark-circle" size={22} color={colors.success} />
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.subtitle, { color: colors.success, fontSize: 13 }]}>
                        KYC Video Recorded &amp; Ready
                      </Text>
                      <Text style={[typography.caption, { color: colors.textSecondary }]}>
                        {recordedVideo.durationSec ? `Duration: ~${recordedVideo.durationSec}s • ` : ''}
                        {recordedVideo.name}
                      </Text>
                    </View>
                    <TouchableOpacity onPress={handleOpenLiveRecorder}>
                      <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>Retake</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={{ marginTop: 8 }}>
                    <AppButton
                      title="Open Camera & Record Video KYC"
                      onPress={handleOpenLiveRecorder}
                      icon={<Ionicons name="videocam" size={18} color="#FFFFFF" />}
                    />
                  </View>
                )}

                <AppButton
                  title={submitting ? 'Uploading Video & ID to Police...' : 'Submit Video KYC for Police Review'}
                  onPress={handleSubmitKyc}
                  loading={submitting}
                  disabled={submitting || !recordedVideo || !documentPhoto}
                  style={{ marginTop: 18 }}
                  icon={<Ionicons name="shield-checkmark" size={18} color="#FFFFFF" />}
                />
              </AppCard>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 40 },
  loadingWrap: { paddingVertical: 20, alignItems: 'center' },
  statusCard: { padding: 16, marginBottom: 14, borderWidth: 1.5 },
  statusRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  secondaryActionBtn: {
    marginTop: 12,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 8,
    alignItems: 'center'
  },
  formCard: { padding: 16 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1
  },
  divider: { height: 1, marginVertical: 16 },
  docActionRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 4
  },
  docPickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1
  },
  docPreviewWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1
  },
  docPreviewImage: {
    width: 68,
    height: 52,
    borderRadius: 8,
    backgroundColor: '#E5E7EB'
  },
  codeBox: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
    marginBottom: 14
  },
  challengeCodeText: {
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: 3,
    marginTop: 4
  },
  recordedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 8
  },
  fallbackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1
  },
  cameraScreen: { flex: 1, justifyContent: 'space-between' },
  cameraTopOverlay: { padding: 14 },
  cameraHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  cameraCloseBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  recBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20
  },
  recDot: { width: 8, height: 8, borderRadius: 4 },
  recText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  scriptCard: {
    marginTop: 14,
    backgroundColor: 'rgba(18, 12, 20, 0.78)',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 177, 115, 0.45)'
  },
  scriptLabel: {
    color: '#FFB173',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginBottom: 4
  },
  scriptText: {
    color: '#FFFFFF',
    fontSize: 14,
    lineHeight: 20
  },
  cameraBottomBar: {
    paddingBottom: 28,
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
    paddingTop: 16
  },
  shutterOuter: {
    width: 74,
    height: 74,
    borderRadius: 37,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center'
  },
  shutterInnerCircle: {
    width: 56,
    height: 56,
    borderRadius: 28
  },
  shutterStopSquare: {
    width: 28,
    height: 28,
    borderRadius: 6
  },
  cameraHint: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 10
  }
});

export default VideoKycScreen;
