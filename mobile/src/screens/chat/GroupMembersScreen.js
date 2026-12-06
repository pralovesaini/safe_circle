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
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppCard } from '../../components/AppCard.js';
import { LoadingIndicator } from '../../components/LoadingIndicator.js';
import { EmptyState } from '../../components/EmptyState.js';
import chatApi from '../../services/chatApi.js';

export const GroupMembersScreen = ({ navigation, route }) => {
  const { colors, typography } = useTheme();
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
        return { label: 'Police Admin', bg: colors.infoBg, text: colors.info };
      case 'MODERATOR':
        return { label: 'Moderator', bg: colors.warningBg, text: colors.warning };
      default:
        return { label: 'Citizen', bg: colors.surfaceSecondary, text: colors.textSecondary };
    }
  };

  const filteredMembers = members.filter((m) => {
    const matchesSearch =
      m.fullName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.role?.toLowerCase().includes(searchQuery.toLowerCase());
    if (!matchesSearch) return false;

    if (selectedRoleFilter === 'ALL') return true;
    if (selectedRoleFilter === 'ONLINE') return Boolean(m.isOnline || m.locationSharing?.isEnabled);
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
          <LinearGradient colors={colors.gradientPrimary || ['#CA2851', '#FF6766']} style={styles.avatar}>
            <Text style={styles.avatarText}>{item.fullName ? item.fullName[0].toUpperCase() : '?'}</Text>
          </LinearGradient>

          <View style={{ flex: 1, marginLeft: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[typography.subtitle, { color: colors.textPrimary, fontWeight: '700' }]} numberOfLines={1}>
                {item.fullName} {isMe ? '(You)' : ''}
              </Text>
              {isVerified && (
                <Ionicons name="checkmark-circle" size={14} color={colors.success} style={{ marginLeft: 5 }} />
              )}
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
              <View style={[styles.rolePill, { backgroundColor: roleBadge.bg }]}>
                <Text style={[styles.rolePillText, { color: roleBadge.text }]}>{roleBadge.label}</Text>
              </View>
              {(item.isOnline || item.locationSharing?.isEnabled) && (
                <Text style={{ fontSize: 11, color: colors.success, marginLeft: 8, fontWeight: '700' }}>
                  ● {item.isOnline ? 'Online Now' : 'Live Nearby'}
                </Text>
              )}
            </View>
          </View>

          {!isMe && (
            <TouchableOpacity
              style={[styles.chatBtn, { backgroundColor: colors.primary }]}
              onPress={() => handleStartDirectChat(item)}
            >
              <Ionicons name="chatbubble-outline" size={13} color="#FFFFFF" style={{ marginRight: 5 }} />
              <Text style={styles.chatBtnText}>Message</Text>
            </TouchableOpacity>
          )}
        </View>
      </AppCard>
    );
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['bottom']}>
        <View style={[styles.headerBox, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
          <View
            style={[
              styles.searchWrap,
              { backgroundColor: colors.inputBg || colors.surfaceSecondary, borderColor: colors.border }
            ]}
          >
            <Ionicons name="search-outline" size={17} color={colors.textMuted} style={{ marginRight: 8 }} />
            <TextInput
              style={[styles.searchInput, { color: colors.textPrimary }]}
              placeholder="Search members by name..."
              placeholderTextColor={colors.textMuted}
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
          </View>

          <View style={styles.filterRow}>
            {['ALL', 'ONLINE', 'VERIFIED', 'POLICE', 'MODERATORS'].map((f) => {
              const active = selectedRoleFilter === f;
              return (
                <TouchableOpacity
                  key={f}
                  style={[
                    styles.filterPill,
                    {
                      backgroundColor: active ? colors.primary : colors.surfaceSecondary,
                      borderColor: active ? colors.primary : colors.border
                    }
                  ]}
                  onPress={() => setSelectedRoleFilter(f)}
                >
                  <Text style={[styles.filterText, { color: active ? '#FFFFFF' : colors.textSecondary }]}>
                    {f === 'ALL' ? `All (${members.length})` : f}
                  </Text>
                </TouchableOpacity>
              );
            })}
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
                icon="👥"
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
  searchWrap: {
    height: 42,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10
  },
  searchInput: {
    flex: 1,
    fontSize: 14
  },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  filterPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1
  },
  filterText: { fontSize: 11, fontWeight: '700' },
  listContent: { padding: 12, flexGrow: 1 },
  memberCard: { padding: 12, marginBottom: 10, borderWidth: 1, borderRadius: 16 },
  memberRow: { flexDirection: 'row', alignItems: 'center' },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center'
  },
  avatarText: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  rolePill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  rolePillText: { fontSize: 10, fontWeight: '700' },
  chatBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10
  },
  chatBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' }
});

export default GroupMembersScreen;
