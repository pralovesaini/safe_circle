import React, { useState, useEffect, useCallback } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TouchableOpacity,
  Alert,
  Linking
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppCard } from '../../components/AppCard.js';
import { AppInput } from '../../components/AppInput.js';
import { AppButton } from '../../components/AppButton.js';
import { EmptyState } from '../../components/EmptyState.js';
import { ConfirmationModal } from '../../components/ConfirmationModal.js';
import { apiClient } from '../../services/api.js';
import secureStorage from '../../services/secureStorage.js';

const normalizePhone = (num = '') => String(num).replace(/[^\d+]/g, '');

const mergeUniqueContacts = (primaryList = [], secondaryList = []) => {
  const seenIds = new Set();
  const seenPhones = new Set();
  const merged = [];

  for (const item of [...primaryList, ...secondaryList]) {
    if (!item?.contactName || !item?.contactNumber) continue;
    const idKey = String(item._id || '');
    const phoneKey = normalizePhone(item.contactNumber);
    if ((idKey && seenIds.has(idKey)) || (phoneKey && seenPhones.has(phoneKey))) continue;
    if (idKey) seenIds.add(idKey);
    if (phoneKey) seenPhones.add(phoneKey);
    merged.push(item);
  }
  return merged;
};

export const TrustedContactsScreen = ({ navigation }) => {
  const { colors, typography, spacing } = useTheme();
  const user = useSelector((state) => state.auth.user);
  const storageKey = `safecircle_trusted_contacts_${user?._id || 'default'}`;

  const [contacts, setContacts] = useState([]);
  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadContacts = useCallback(
    async (isActiveRef = { current: true }) => {
      try {
        const cachedRaw = await secureStorage.getItem(storageKey).catch(() => null);
        const cached = Array.isArray(cachedRaw) ? cachedRaw : [];
        if (isActiveRef.current && cached.length > 0) {
          setContacts(cached);
        }

        // Attempt to sync any offline-created (pending) local contacts up to MongoDB
        const pendingLocal = cached.filter((c) => String(c._id || '').startsWith('tc_'));
        const syncedNow = [];
        const stillPending = [];

        for (const p of pendingLocal) {
          try {
            const syncRes = await apiClient.post('/sos/contacts', {
              contactName: p.contactName,
              contactNumber: p.contactNumber
            });
            const savedRemote = syncRes?.data?.contact || syncRes?.contact;
            if (savedRemote) {
              syncedNow.push(savedRemote);
            } else {
              stillPending.push(p);
            }
          } catch (syncErr) {
            // Keep pending locally only if network/server unavailable
            if (!syncErr?.response || syncErr?.response?.status >= 500) {
              stillPending.push(p);
            }
          }
        }

        const res = await apiClient.get('/sos/contacts');
        const remote = res?.data?.contacts || res?.contacts || [];
        const merged = mergeUniqueContacts([...remote, ...syncedNow], stillPending);

        if (isActiveRef.current) {
          setContacts(merged);
        }
        await secureStorage.setItem(storageKey, merged).catch(() => {});
      } catch (e) {
        const fallbackRaw = await secureStorage.getItem(storageKey).catch(() => null);
        if (isActiveRef.current && Array.isArray(fallbackRaw)) {
          setContacts(fallbackRaw);
        }
      } finally {
        if (isActiveRef.current) {
          setRefreshing(false);
        }
      }
    },
    [storageKey]
  );

  useEffect(() => {
    const activeRef = { current: true };
    loadContacts(activeRef);
    const unsubscribeFocus = navigation?.addListener?.('focus', () => {
      loadContacts(activeRef);
    });
    return () => {
      activeRef.current = false;
      if (typeof unsubscribeFocus === 'function') unsubscribeFocus();
    };
  }, [loadContacts, navigation]);

  const persistContacts = async (nextContacts) => {
    setContacts(nextContacts);
    await secureStorage.setItem(storageKey, nextContacts).catch(() => {});
  };

  const handleAdd = async () => {
    if (saving) return;
    const cleanName = name.trim();
    const cleanPhone = phone.trim().replace(/\s+/g, ' ');
    const digitsOnly = cleanPhone.replace(/\D/g, '');

    if (!cleanName || !cleanPhone) {
      Alert.alert('Validation Error', 'Contact name and phone number are required.');
      return;
    }
    if (digitsOnly.length < 7 || digitsOnly.length > 15 || !/^[0-9+\-\s()]{7,20}$/.test(cleanPhone)) {
      Alert.alert('Invalid Number', 'Please enter a valid 7 to 15 digit phone number.');
      return;
    }
    if (contacts.length >= 5) {
      Alert.alert('Limit Reached', 'You can save up to 5 trusted emergency contacts.');
      return;
    }

    setSaving(true);
    try {
      let created = null;
      let savedOffline = false;

      try {
        const res = await apiClient.post('/sos/contacts', {
          contactName: cleanName,
          contactNumber: cleanPhone
        });
        created = res?.data?.contact || res?.contact || null;
      } catch (err) {
        if (err?.response && err.response.status >= 400 && err.response.status < 500) {
          Alert.alert('Could Not Save Contact', err?.message || 'Please check the contact details.');
          return;
        }
        savedOffline = true;
        created = {
          _id: 'tc_' + Date.now(),
          contactName: cleanName,
          contactNumber: cleanPhone,
          pendingSync: true
        };
      }

      if (!created) {
        created = {
          _id: 'tc_' + Date.now(),
          contactName: cleanName,
          contactNumber: cleanPhone,
          pendingSync: true
        };
      }

      const updated = mergeUniqueContacts(contacts, [created]);
      await persistContacts(updated);
      setName('');
      setPhone('');
      setShowAddForm(false);

      if (savedOffline) {
        Alert.alert('Saved Offline', 'Contact stored on device and will sync automatically when connected.');
      }
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);

    const updated = contacts.filter((c) => c._id !== target._id);
    await persistContacts(updated);

    if (target._id && !String(target._id).startsWith('tc_')) {
      await apiClient.delete(`/sos/contacts/${target._id}`).catch(() => {});
    }
  };

  const handleCallContact = async (number) => {
    try {
      const url = `tel:${number}`;
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        Alert.alert('Dialer Unavailable', `Please dial ${number} from your phone dialer.`);
      }
    } catch (e) {
      Alert.alert('Dialer Unavailable', `Please dial ${number} from your phone dialer.`);
    }
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['bottom']}>
        <View style={[styles.header, { padding: spacing.base, borderBottomColor: colors.divider }]}>
          <Text style={[typography.h2, { color: colors.textPrimary }]}>Trusted Contacts</Text>
          <Text style={[typography.bodySmall, { color: colors.textSecondary, marginTop: 4 }]}>
            Saved to your account & device for instant one-tap SOS alerts (up to 5 contacts).
          </Text>

          {!showAddForm && contacts.length < 5 && (
            <AppButton
              title="Add Emergency Contact"
              onPress={() => setShowAddForm(true)}
              size="md"
              style={{ marginTop: 12 }}
              icon={<Ionicons name="person-add-outline" size={17} color="#FFFFFF" />}
            />
          )}
        </View>

        {showAddForm && (
          <AppCard style={styles.addCard}>
            <Text style={[typography.h3, { color: colors.textPrimary, marginBottom: 12 }]}>
              Add Contact
            </Text>
            <AppInput
              label="Contact Name & Relationship"
              placeholder="e.g. Mom / Sister / Friend"
              autoCapitalize="words"
              value={name}
              onChangeText={setName}
            />
            <AppInput
              label="Phone Number"
              placeholder="Enter phone number (e.g. +919876543210)"
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
            />
            <View style={styles.formRow}>
              <AppButton
                title="Cancel"
                variant="outline"
                size="sm"
                onPress={() => setShowAddForm(false)}
                disabled={saving}
              />
              <AppButton
                title={saving ? 'Saving...' : 'Save Contact'}
                variant="primary"
                size="sm"
                loading={saving}
                onPress={handleAdd}
              />
            </View>
          </AppCard>
        )}

        <FlatList
          data={contacts}
          keyExtractor={(item) => String(item._id)}
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            loadContacts();
          }}
          contentContainerStyle={{ padding: spacing.base, paddingBottom: 32, flexGrow: 1 }}
          ListEmptyComponent={
            <EmptyState
              icon="👥"
              title="No Contacts Added"
              description="Add trusted family members or close friends for instant one-tap emergency dialing."
            />
          }
          renderItem={({ item, index }) => (
            <AppCard style={styles.contactCard}>
              <View style={styles.contactRow}>
                <View style={[styles.numBadge, { backgroundColor: colors.primaryLight }]}>
                  <Text style={{ color: colors.primary, fontWeight: '700' }}>#{index + 1}</Text>
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={[typography.subtitle, { color: colors.textPrimary }]}>
                      {item.contactName}
                    </Text>
                    {item.pendingSync && (
                      <View style={[styles.syncBadge, { backgroundColor: colors.warningBg }]}>
                        <Text style={[styles.syncBadgeText, { color: colors.warning }]}>LOCAL</Text>
                      </View>
                    )}
                  </View>
                  <Text style={[typography.bodySmall, { color: colors.textSecondary, marginTop: 2 }]}>
                    {item.contactNumber}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => handleCallContact(item.contactNumber)}
                  style={[styles.actionBtn, { backgroundColor: colors.successBg }]}
                >
                  <Ionicons name="call" size={18} color={colors.success} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setDeleteTarget(item)}
                  style={[styles.actionBtn, { backgroundColor: colors.emergencyBg, marginLeft: 8 }]}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.emergency} />
                </TouchableOpacity>
              </View>
            </AppCard>
          )}
        />

        <ConfirmationModal
          visible={!!deleteTarget}
          title="Remove Contact"
          message={`Remove ${deleteTarget?.contactName} from your trusted contacts?`}
          confirmLabel="Remove"
          isDestructive
          onCancel={() => setDeleteTarget(null)}
          onConfirm={confirmDelete}
        />
      </SafeAreaView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { borderBottomWidth: 1 },
  addCard: { margin: 16 },
  formRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 8
  },
  contactCard: { marginVertical: 4 },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  numBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center'
  },
  syncBadge: {
    marginLeft: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6
  },
  syncBadgeText: {
    fontSize: 9,
    fontWeight: '800'
  },
  actionBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center'
  }
});

export default TrustedContactsScreen;
