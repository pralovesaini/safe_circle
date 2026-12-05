import React, { useState } from 'react';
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
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppCard } from '../../components/AppCard.js';
import { AppInput } from '../../components/AppInput.js';
import { AppButton } from '../../components/AppButton.js';
import { EmptyState } from '../../components/EmptyState.js';
import { ConfirmationModal } from '../../components/ConfirmationModal.js';

const initialContacts = [
  { _id: 'tc_1', contactName: 'Sunita Sharma (Mother)', contactNumber: '+919876543210' },
  { _id: 'tc_2', contactName: 'Rajesh Verma (Brother)', contactNumber: '+919876543211' }
];

export const TrustedContactsScreen = () => {
  const { colors, typography, spacing } = useTheme();
  const [contacts, setContacts] = useState(initialContacts);
  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);

  const handleAdd = () => {
    if (!name.trim() || !phone.trim()) {
      Alert.alert('Validation Error', 'Contact name and phone number are required.');
      return;
    }
    if (contacts.length >= 5) {
      Alert.alert('Limit Reached', 'You can have up to 5 trusted emergency contacts.');
      return;
    }
    setContacts((prev) => [
      ...prev,
      { _id: 'tc_' + Date.now(), contactName: name.trim(), contactNumber: phone.trim() }
    ]);
    setName('');
    setPhone('');
    setShowAddForm(false);
  };

  const confirmDelete = () => {
    if (deleteTarget) {
      setContacts((prev) => prev.filter((c) => c._id !== deleteTarget._id));
      setDeleteTarget(null);
    }
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['bottom']}>
        <View style={[styles.header, { padding: spacing.base, borderBottomColor: colors.divider }]}>
        <Text style={[typography.h2, { color: colors.textPrimary }]}>Trusted Contacts</Text>
        <Text style={[typography.body, { color: colors.textSecondary, marginTop: 4 }]}>
          These contacts are automatically alerted when you activate Emergency SOS. Maximum 5 contacts.
        </Text>

        {!showAddForm && contacts.length < 5 && (
          <AppButton
            title="+ Add Emergency Contact"
            onPress={() => setShowAddForm(true)}
            size="md"
            style={{ marginTop: 12 }}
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
            placeholder="Enter contact name and relationship"
            value={name}
            onChangeText={setName}
          />
          <AppInput
            label="Phone Number"
            placeholder="Enter phone number with country code"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
          />
          <View style={styles.formRow}>
            <AppButton
              title="Cancel"
              variant="text"
              size="sm"
              onPress={() => setShowAddForm(false)}
            />
            <AppButton
              title="Save Contact"
              variant="primary"
              size="sm"
              onPress={handleAdd}
            />
          </View>
        </AppCard>
      )}

      <FlatList
        data={contacts}
        keyExtractor={(item) => item._id}
        contentContainerStyle={{ padding: spacing.base, paddingBottom: 32 }}
        ListEmptyComponent={
          <EmptyState
            icon="👥"
            title="No Contacts Added"
            description="Add family members or close friends who will receive SOS alerts."
          />
        }
        renderItem={({ item, index }) => (
          <AppCard style={styles.contactCard}>
            <View style={styles.contactRow}>
              <View style={[styles.numBadge, { backgroundColor: colors.primaryLight }]}>
                <Text style={{ color: colors.primary, fontWeight: '700' }}>#{index + 1}</Text>
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={[typography.subtitle, { color: colors.textPrimary }]}>
                  {item.contactName}
                </Text>
                <Text style={[typography.bodySmall, { color: colors.textSecondary }]}>
                  {item.contactNumber}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => Linking.openURL(`tel:${item.contactNumber}`)}
                style={styles.actionIcon}
              >
                <Text style={{ fontSize: 18 }}>📞</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setDeleteTarget(item)}
                style={styles.actionIcon}
              >
                <Text style={{ fontSize: 18 }}>🗑️</Text>
              </TouchableOpacity>
            </View>
          </AppCard>
        )}
      />

      <ConfirmationModal
        visible={!!deleteTarget}
        title="Remove Contact"
        message={`Remove ${deleteTarget?.contactName} from your emergency trusted contacts?`}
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
  container: {
    flex: 1
  },
  header: {
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0'
  },
  addCard: {
    margin: 16
  },
  formRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 8
  },
  contactCard: {
    marginVertical: 4
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  numBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center'
  },
  actionIcon: {
    padding: 8
  }
});

export default TrustedContactsScreen;

