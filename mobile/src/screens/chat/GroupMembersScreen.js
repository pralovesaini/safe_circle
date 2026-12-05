import React, { useState, useEffect, useCallback } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  TextInput
} from 'react-native';
import { useSelector } from 'react-redux';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppCard } from '../../components/AppCard.js';
import { LoadingIndicator } from '../../components/LoadingIndicator.js';
import { EmptyState } from '../../components/EmptyState.js';
import chatApi from '../../services/chatApi.js';

export const GroupMembersScreen = ({ navigation, route }) => {
  const { colors, typography, spacing } = useTheme();
  const currentUser = useSelector((state) => state.auth.user);
  const locality = route?.params?.locality || currentUser?.locality;
  const localityId = locality?._id || locality;

  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRoleFilter, setSelectedRoleFilter] = useState('ALL');

  const fetchMembers = useCallback(async () => {
    try {
      if (!localityId) return;
      const res = await chatApi.getLocalityMembers(localityId);
      const data = res?.data?.data || res?.data || res;
      setMembers(Array.isArray(data?.members) ? data.members : []);
    } catch (err) {
      console.warn('[GroupMembersScreen] Failed to fetch members:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [localityId]);

  useEffect(() => {
    fetchMembers();
  }, [fetchMembers]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchMembers();
  };

  const getRoleBadge = (role) => {
    switch (role) {
      case 'POLICE_ADMIN':
        return { label: '👮 Police Admin', bg: '#DBEAFE', text: '#1E40AF' };
      case 'MODERATOR':
        return { label: '🛡️ Moderator', bg: '#FEF3C7', text: '#92400E' };
      default:
        return { label: 'Citizen', bg: '#F1F5F9', text: '#475569' };
    }
  };

  const filteredMembers = members.filter((m) => {
    const matchesSearch =
      m.fullName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.role?.toLowerCase().includes(searchQuery.toLowerCase());

    if (!matchesSearch) return false;

    if (selectedRoleFilter === 'ALL') return true;
    if (selectedRoleFilter === 'POLICE') return m.role === 'POLICE_ADMIN';
    if (selectedRoleFilter === 'MODERATORS') return m.role === 'MODERATOR';
    if (selectedRoleFilter === 'VERIFIED') return m.verificationStatus === 'VERIFIED';
    return true;
  });

  const handleStartDirectChat = (member) => {
    if (member._id === currentUser?._id) return;
    navigation.navigate('DirectChat', {
      recipientId: member._id,
      recipientName: member.fullName,
      recipientRole: member.role,
      recipientVerification: member.verificationStatus
    });
  };

  const renderMember = ({ item }) => {
    const isMe = item._id === currentUser?._id;
    const roleBadge = getRoleBadge(item.role);
    const isVerified = item.verificationStatus === 'VERIFIED';

    return (
      <AppCard style={[styles.memberCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.memberRow}>
          {/* Avatar */}
          <View style={[styles.avatar, { backgroundColor: colors.primary }]}>
            <Text style={styles.avatarText}>{item.fullName ? item.fullName[0].toUpperCase() : '?'}</Text>
          </View>

          {/* Details */}
          <View style={{ flex: 1, marginLeft: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[typography.subtitle, { color: colors.textPrimary, fontWeight: '700' }]}>
                {item.fullName} {isMe ? '(You)' : ''}
              </Text>
              {isVerified && (
                <View style={styles.verifiedTag}>
                  <Text style={styles.verifiedTagText}>✓ VERIFIED</Text>
                </View>
              )}
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
              <View style={[styles.rolePill, { backgroundColor: roleBadge.bg }]}>
                <Text style={[styles.rolePillText, { color: roleBadge.text }]}>{roleBadge.label}</Text>
              </View>
              {item.locationSharing?.isEnabled && (
                <Text style={{ fontSize: 11, color: '#059669', marginLeft: 8, fontWeight: '600' }}>
                  🟢 Live Nearby
                </Text>
              )}
            </View>
          </View>

          {/* Direct Chat Action */}
          {!isMe && (
            <TouchableOpacity
              style={[styles.chatBtn, { backgroundColor: colors.primary }]}
              onPress={() => handleStartDirectChat(item)}
            >
              <Text style={styles.chatBtnText}>💬 Message</Text>
            </TouchableOpacity>
          )}
        </View>
      </AppCard>
    );
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['bottom']}>
      {/* Search and Filters Header */}
      <View style={[styles.headerBox, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <TextInput
          style={[styles.searchInput, { backgroundColor: colors.card, color: colors.textPrimary, borderColor: colors.border }]}
          placeholder="🔍 Search verified members by name..."
          placeholderTextColor={colors.textMuted}
          value={searchQuery}
          onChangeText={setSearchQuery}
        />

        <View style={styles.filterRow}>
          {['ALL', 'POLICE', 'MODERATORS', 'VERIFIED'].map((f) => (
            <TouchableOpacity
              key={f}
              style={[
                styles.filterPill,
                selectedRoleFilter === f && { backgroundColor: colors.primary }
              ]}
              onPress={() => setSelectedRoleFilter(f)}
            >
              <Text style={[styles.filterText, selectedRoleFilter === f && { color: '#FFFFFF' }]}>
                {f === 'ALL' ? `All (${members.length})` : f}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {loading ? (
        <LoadingIndicator message="Loading verified group members..." />
      ) : (
        <FlatList
          data={filteredMembers}
          keyExtractor={(item) => item._id}
          renderItem={renderMember}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            <EmptyState
              title="No Members Found"
              description="No community members match your search criteria."
            />
          }
        />
      )}
    </SafeAreaView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerBox: { padding: 12, borderBottomWidth: 1 },
  searchInput: {
    height: 40,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 14,
    marginBottom: 10
  },
  filterRow: { flexDirection: 'row', gap: 6 },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: '#E2E8F0'
  },
  filterText: { fontSize: 11, fontWeight: '700', color: '#475569' },
  listContent: { padding: 12 },
  memberCard: { padding: 12, marginBottom: 8, borderWidth: 1, borderRadius: 10 },
  memberRow: { flexDirection: 'row', alignItems: 'center' },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center'
  },
  avatarText: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  verifiedTag: {
    marginLeft: 6,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#10B981'
  },
  verifiedTagText: { fontSize: 9, fontWeight: '800', color: '#047857' },
  rolePill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  rolePillText: { fontSize: 10, fontWeight: '700' },
  chatBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6
  },
  chatBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' }
});

export default GroupMembersScreen;
