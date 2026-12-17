import React, { useState, useEffect, useCallback, useRef } from 'react';
import { api } from './api';
import SosLiveMap, { getSosCoordinates, formatSosTypeLabel } from './components/SosLiveMap';

const TABS = [
  { id: 'overview', label: 'Live City Map & Dashboard', icon: '🗺️' },
  { id: 'sos_monitoring', label: 'SOS Emergency Alerts', icon: '🚨' },
  { id: 'emergency_convos', label: 'Emergency Threads', icon: '📡' },
  { id: 'reports', label: 'Incident Reports & Actions', icon: '📝' },
  { id: 'clusters', label: 'Incident Clusters', icon: '🔍' },
  { id: 'users', label: 'Users & Verification', icon: '👥' },
  { id: 'notices', label: 'Safety Bulletins', icon: '📢' },
  { id: 'chat_moderation', label: 'Chat Moderation', icon: '💬' },
  { id: 'police_stations', label: 'Police Stations', icon: '🚓' },
  { id: 'audit_logs', label: 'Audit Logs', icon: '📜' }
];

const REPORT_STATUS_STYLES = {
  REPORTED: 'bg-slate-100 text-slate-800 border border-slate-300',
  COMMUNITY_VERIFIED: 'bg-sky-50 text-sky-800 border border-sky-200',
  UNDER_REVIEW: 'bg-[#FFE3B3]/60 text-amber-900 border border-[#FFB173]',
  RESOLVED: 'bg-emerald-50 text-emerald-800 border border-emerald-200',
  DISMISSED: 'bg-rose-50 text-[#CA2851] border border-rose-200'
};

const QUICK_ACTION_PRESETS = {
  COMMUNITY_VERIFIED: 'Confirmed incident report & alerted local ward patrol',
  UNDER_REVIEW: 'Police & Moderator inspection initiated at reported site',
  RESOLVED: 'Problem resolved and hazard cleared by response team',
  DISMISSED: 'Reviewed and closed — no active hazard present'
};

function formatAuditSummary(log) {
  if (log.details) return log.details;
  const meta = log.metadata || {};
  if (meta.newStatus) {
    const base = `Status: ${meta.previousStatus || '?'} → ${meta.newStatus}`;
    const action = meta.actionTaken ? ` • Action: ${meta.actionTaken}` : '';
    const notes = meta.notes ? ` (${meta.notes})` : '';
    return `${base}${action}${notes}`;
  }
  if (meta.targetUserEmail) {
    return `${meta.targetUserEmail}: ${meta.previousStatus || ''} → ${meta.newStatus || ''}`;
  }
  if (meta.durationMinutes !== undefined) {
    return `Restricted ${meta.durationMinutes}m — ${meta.reason || ''}`;
  }
  return Object.keys(meta).length ? JSON.stringify(meta) : log.resourceType || 'System Event';
}

export default function App() {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem('safecircle_admin_token'));
  const [themeMode, setThemeMode] = useState(() => localStorage.getItem('safecircle_admin_theme_v2') || 'light');
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);
  const chatEndRef = useRef(null);

  useEffect(() => {
    try {
      const meta = document.querySelector('meta[name="color-scheme"]');
      if (meta) meta.setAttribute('content', themeMode);
      localStorage.setItem('safecircle_admin_theme_v2', themeMode);
    } catch (e) {}
  }, [themeMode]);

  // Login form state
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');

  // City / Map state
  const [localities, setLocalities] = useState([]);
  const [cityCenter, setCityCenter] = useState(null);

  // Overview state
  const [overviewData, setOverviewData] = useState(null);

  // Reports state & action modal
  const [reports, setReports] = useState([]);
  const [reportStatusFilter, setReportStatusFilter] = useState('ALL');
  const [reportSearch, setReportSearch] = useState('');
  const [actionModalReport, setActionModalReport] = useState(null);
  const [actionStatus, setActionStatus] = useState('RESOLVED');
  const [actionTakenText, setActionTakenText] = useState(QUICK_ACTION_PRESETS.RESOLVED);
  const [actionNotesText, setActionNotesText] = useState('');
  const [submittingReportAction, setSubmittingReportAction] = useState(false);

  // Clusters state
  const [clusters, setClusters] = useState([]);

  // Users & Video KYC state
  const [usersList, setUsersList] = useState([]);
  const [userSearch, setUserSearch] = useState('');
  const [userVerificationFilter, setUserVerificationFilter] = useState('ALL');
  const [selectedUserToRestrict, setSelectedUserToRestrict] = useState(null);
  const [restrictMinutes, setRestrictMinutes] = useState(60);
  const [restrictReason, setRestrictReason] = useState('Repeated inappropriate messages');
  const [kycSubmissions, setKycSubmissions] = useState([]);
  const [pendingKycCount, setPendingKycCount] = useState(0);
  const [kycFilter, setKycFilter] = useState('PENDING');
  const [selectedKyc, setSelectedKyc] = useState(null);
  const [kycReviewNotes, setKycReviewNotes] = useState('');
  const [submittingKycReview, setSubmittingKycReview] = useState(false);
  const [selectedUserDetails, setSelectedUserDetails] = useState(null);
  const [loadingUserDetails, setLoadingUserDetails] = useState(false);

  // Notices state
  const [notices, setNotices] = useState([]);
  const [noticeForm, setNoticeForm] = useState({ title: '', content: '', locality: '' });

  // Chat Moderation state
  const [reportedMessages, setReportedMessages] = useState([]);

  // SOS state
  const [sosAlerts, setSosAlerts] = useState([]);
  const [selectedSosConvo, setSelectedSosConvo] = useState(null);
  const [convoDetails, setConvoDetails] = useState(null);
  const [sosReplyInput, setSosReplyInput] = useState('');
  const [sendingSosReply, setSendingSosReply] = useState(false);
  const [focusedSosId, setFocusedSosId] = useState(null);
  const [sosMapFilter, setSosMapFilter] = useState('ACTIVE');
  const [sosThreadFilter, setSosThreadFilter] = useState('LIVE');
  const [showArchivedTranscript, setShowArchivedTranscript] = useState(false);

  const getSosSenderName = (s) =>
    s?.sender?.fullName ||
    s?.senderName ||
    s?.sender?.email ||
    (s?._id ? `Citizen #${String(s._id).slice(-4)}` : 'Citizen');

  // Police stations state
  const [stations, setStations] = useState([]);
  const [flagModalStation, setFlagModalStation] = useState(null);
  const [flagReason, setFlagReason] = useState('Phone number unreachable or office relocated');
  const [showAddStationModal, setShowAddStationModal] = useState(false);
  const [newStation, setNewStation] = useState({
    stationId: '',
    name: '',
    city: '',
    localityCode: '',
    address: '',
    phone: '',
    latitude: '',
    longitude: ''
  });

  // Audit Logs state
  const [auditLogs, setAuditLogs] = useState([]);

  const showNotification = (msg) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(null), 4500);
  };

  const handleLogout = useCallback(() => {
    localStorage.removeItem('safecircle_admin_token');
    setToken(null);
    setUser(null);
  }, []);

  const loadCurrentUser = useCallback(async () => {
    try {
      const me = await api.getMe();
      const loadedUser = me?.data?.user || me?.data;
      if (loadedUser) {
        setUser(loadedUser);
      } else {
        handleLogout();
      }
    } catch (err) {
      handleLogout();
    }
  }, [handleLogout]);

  useEffect(() => {
    if (token) {
      loadCurrentUser();
    }
  }, [token, loadCurrentUser]);

  const detectOfficerCityGps = async () => {
    try {
      if (navigator?.geolocation) {
        const pos = await new Promise((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 4000 })
        );
        setCityCenter({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          name: 'My Current City GPS'
        });
        setFocusedSosId(null);
        showNotification('Map centered on your current city GPS');
        return;
      }
    } catch (e) {}

    try {
      const ipRes = await fetch('https://ipwho.is/');
      if (ipRes.ok) {
        const d = await ipRes.json();
        if (d?.latitude && d?.longitude) {
          setCityCenter({
            latitude: Number(d.latitude),
            longitude: Number(d.longitude),
            name: [d.city, d.region].filter(Boolean).join(', ') || 'Current City'
          });
          setFocusedSosId(null);
        }
      }
    } catch (e) {}
  };

  useEffect(() => {
    if (!user) return;
    if (user.locality?.centerLatitude && user.locality?.centerLongitude) {
      setCityCenter({
        latitude: Number(user.locality.centerLatitude),
        longitude: Number(user.locality.centerLongitude),
        name: user.locality.name || 'Assigned City'
      });
    } else {
      detectOfficerCityGps();
    }

    api
      .getLocalities()
      .then((res) => {
        if (Array.isArray(res?.localities)) {
          setLocalities(res.localities);
          if (res.localities.length > 0) {
            setNoticeForm((prev) => ({
              ...prev,
              locality: prev.locality || user.locality?._id || res.localities[0]._id
            }));
          }
          if (!user.locality?.centerLatitude && res.localities.length > 0) {
            const first = res.localities[0];
            setCityCenter((prev) =>
              prev || {
                latitude: first.centerLatitude,
                longitude: first.centerLongitude,
                name: first.name
              }
            );
          }
        }
      })
      .catch(() => {});
  }, [user]);

  const fetchTabData = useCallback(async (tab) => {
    setError(null);
    try {
      if (tab === 'overview') {
        const [ov, sosData, stData] = await Promise.all([
          api.getOverview(),
          api.getSosAlerts(),
          api.getPoliceStations()
        ]);
        setOverviewData(ov);
        if (typeof ov?.stats?.pendingKycCount === 'number') {
          setPendingKycCount(ov.stats.pendingKycCount);
        }
        if (sosData?.alerts) setSosAlerts(sosData.alerts);
        if (stData?.stations) setStations(stData.stations);
      } else if (tab === 'reports') {
        const data = await api.getReports({ limit: 50 });
        setReports(data?.reports || []);
      } else if (tab === 'clusters') {
        const data = await api.getClusters();
        setClusters(data?.clusters || []);
      } else if (tab === 'users') {
        const params = { search: userSearch || undefined };
        if (userVerificationFilter !== 'ALL') {
          params.verificationStatus = userVerificationFilter;
        }
        const [data, kycData] = await Promise.all([
          api.getUsers(params),
          api.getKycSubmissions({ status: kycFilter })
        ]);
        setUsersList(data?.users || []);
        setKycSubmissions(kycData?.submissions || []);
        if (typeof kycData?.pendingCount === 'number') {
          setPendingKycCount(kycData.pendingCount);
        }
      } else if (tab === 'notices') {
        const data = await api.getNotices({});
        setNotices(data?.notices || []);
      } else if (tab === 'chat_moderation') {
        const data = await api.getReportedMessages();
        setReportedMessages(data?.messages || []);
      } else if (tab === 'sos_monitoring' || tab === 'emergency_convos') {
        const [data, stData] = await Promise.all([api.getSosAlerts(), api.getPoliceStations()]);
        setSosAlerts(data?.alerts || []);
        if (stData?.stations) setStations(stData.stations);
      } else if (tab === 'police_stations') {
        const data = await api.getPoliceStations();
        setStations(data?.stations || []);
      } else if (tab === 'audit_logs') {
        const data = await api.getAuditLogs();
        setAuditLogs(data?.logs || []);
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to load ' + tab);
    }
  }, [userSearch, userVerificationFilter, kycFilter]);

  useEffect(() => {
    if (user) {
      fetchTabData(activeTab);
    }
  }, [activeTab, user, fetchTabData]);

  // Live SOS & overview polling every 5 seconds
  useEffect(() => {
    if (!user) return;
    const pollLive = async () => {
      try {
        const [sosRes, ovRes, convoRes] = await Promise.all([
          api.getSosAlerts(),
          activeTab === 'overview' ? api.getOverview() : Promise.resolve(null),
          activeTab === 'emergency_convos' && selectedSosConvo
            ? api.getSosConversation(selectedSosConvo).catch(() => null)
            : Promise.resolve(null)
        ]);
        if (sosRes?.alerts) setSosAlerts(sosRes.alerts);
        if (ovRes) setOverviewData(ovRes);
        if (convoRes) {
          if (
            sosThreadFilter === 'LIVE' &&
            ['CLOSED', 'CANCELLED'].includes(convoRes.alert?.status)
          ) {
            setSelectedSosConvo(null);
            setConvoDetails(null);
            setShowArchivedTranscript(false);
          } else {
            setConvoDetails(convoRes);
          }
        }
      } catch (e) {}
    };
    const timer = setInterval(pollLive, 4000);
    return () => clearInterval(timer);
  }, [user, activeTab, selectedSosConvo, sosThreadFilter]);

  const handleLogin = async (e) => {
    e?.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.login(emailInput, passwordInput);
      const loggedUser = res?.data?.user || res?.user;
      if (loggedUser && !['MODERATOR', 'POLICE_ADMIN'].includes(loggedUser.role)) {
        setError('Access denied: Please sign in with a Police Admin or Moderator account.');
        return;
      }
      const authToken = res.token || res.data?.token;
      if (authToken) {
        localStorage.setItem('safecircle_admin_token', authToken);
        setToken(authToken);
        setUser(loggedUser || { email: emailInput, role: 'POLICE_ADMIN' });
        showNotification('Signed in as ' + (loggedUser?.fullName || emailInput));
      } else {
        setError('Login failed: Token not received');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Authentication error');
    } finally {
      setLoading(false);
    }
  };

  // Report verification / Action / Resolution
  const openReportActionModal = (report, presetStatus = 'RESOLVED') => {
    setActionModalReport(report);
    setActionStatus(presetStatus);
    setActionTakenText(QUICK_ACTION_PRESETS[presetStatus] || report.actionTaken || '');
    setActionNotesText(report.resolutionNotes || '');
  };

  const handleQuickVerifyReport = async (report) => {
    if (['COMMUNITY_VERIFIED', 'UNDER_REVIEW', 'RESOLVED'].includes(report.reportStatus)) return;
    try {
      const res = await api.updateReportStatus(
        report._id,
        'COMMUNITY_VERIFIED',
        QUICK_ACTION_PRESETS.COMMUNITY_VERIFIED,
        'Verified via Police & Moderator Portal'
      );
      const updated = res?.data?.report;
      if (updated) {
        setReports((prev) => prev.map((r) => (r._id === updated._id ? updated : r)));
      }
      showNotification('Report verified once and synced to citizen app.');
      if (activeTab === 'overview') fetchTabData('overview');
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleSubmitReportAction = async (e) => {
    e.preventDefault();
    if (!actionModalReport || submittingReportAction) return;
    setSubmittingReportAction(true);
    try {
      const res = await api.updateReportStatus(
        actionModalReport._id,
        actionStatus,
        actionTakenText,
        actionNotesText
      );
      const updated = res?.data?.report;
      if (updated) {
        setReports((prev) => prev.map((r) => (r._id === updated._id ? updated : r)));
      }
      showNotification(`Report updated to ${actionStatus.replace(/_/g, ' ')} and visible on citizen app.`);
      setActionModalReport(null);
      fetchTabData('reports');
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    } finally {
      setSubmittingReportAction(false);
    }
  };

  // Cluster lifecycle action
  const handleClusterStatusUpdate = async (clusterId, nextStatus) => {
    try {
      await api.updateClusterStatus(
        clusterId,
        nextStatus,
        `Updated to ${nextStatus} by ${user?.role || 'Authority'}`
      );
      showNotification(`Cluster updated to ${nextStatus}`);
      fetchTabData('clusters');
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  // Citizen Verification / Restriction
  const handleToggleUserVerification = async (targetUser, nextStatus) => {
    try {
      await api.verifyUser(
        targetUser._id,
        nextStatus,
        nextStatus === 'VERIFIED' ? 'Approved by Authority Console' : 'Revoked by Moderator'
      );
      showNotification(`${targetUser.fullName || targetUser.email} set to ${nextStatus}`);
      fetchTabData('users');
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleRestrict = async () => {
    if (!selectedUserToRestrict) return;
    try {
      await api.restrictUser(selectedUserToRestrict._id, restrictMinutes, restrictReason);
      showNotification(
        restrictMinutes > 0
          ? `User restricted from messaging for ${restrictMinutes} minutes`
          : 'User messaging restriction lifted'
      );
      setSelectedUserToRestrict(null);
      fetchTabData('users');
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleReviewKyc = async (decision) => {
    if (!selectedKyc) return;
    const notes = kycReviewNotes.trim();
    if (decision === 'REJECTED' && !notes) {
      setError('Please enter a clear reason before rejecting a Video KYC submission.');
      return;
    }
    try {
      setSubmittingKycReview(true);
      await api.reviewKycSubmission(selectedKyc._id, decision, notes);
      showNotification(
        decision === 'APPROVED'
          ? `Police Verified: ${selectedKyc.fullName} is now a VERIFIED citizen`
          : `Video KYC rejected for ${selectedKyc.fullName}`
      );
      setSelectedKyc(null);
      setKycReviewNotes('');
      fetchTabData('users');
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to review KYC');
    } finally {
      setSubmittingKycReview(false);
    }
  };

  const handleInspectUser = async (userId) => {
    if (!userId) return;
    try {
      setLoadingUserDetails(true);
      const data = await api.getUserDetails(userId);
      setSelectedUserDetails(data);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to load user KYC details');
    } finally {
      setLoadingUserDetails(false);
    }
  };

  const handleLiftRestriction = async (u) => {
    try {
      await api.restrictUser(u._id, 0, 'Restriction lifted by Moderator');
      showNotification(`Restriction lifted for ${u.fullName || u.email}`);
      fetchTabData('users');
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  // Notices
  const handlePublishNotice = async (e) => {
    e.preventDefault();
    if (!noticeForm.title.trim() || !noticeForm.content.trim()) return;
    try {
      await api.createNotice(noticeForm);
      showNotification('Official Safety Bulletin published to neighborhood feed.');
      setNoticeForm((prev) => ({ ...prev, title: '', content: '' }));
      fetchTabData('notices');
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleDeleteMessage = async (msgId) => {
    if (!window.confirm('Are you sure you want to delete this message?')) return;
    try {
      await api.deleteChatMessage(msgId, 'Violates community guidelines / Spam');
      showNotification('Message deleted and removed from group feed');
      fetchTabData('chat_moderation');
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleFlagStation = async () => {
    if (!flagModalStation) return;
    try {
      const newFlagState = !flagModalStation.isFlaggedOutdated;
      await api.flagPoliceStation(
        flagModalStation._id || flagModalStation.stationId,
        newFlagState,
        flagReason
      );
      showNotification(
        `Station "${flagModalStation.name}" ${newFlagState ? 'flagged as outdated' : 'flag cleared'}`
      );
      setFlagModalStation(null);
      fetchTabData('police_stations');
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleCreateStation = async (e) => {
    e.preventDefault();
    try {
      await api.createPoliceStation(newStation);
      showNotification(`Station "${newStation.name}" created and verified`);
      setShowAddStationModal(false);
      fetchTabData('police_stations');
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const openEmergencyConvo = async (alertId) => {
    setSelectedSosConvo(alertId);
    setShowArchivedTranscript(false);
    try {
      const data = await api.getSosConversation(alertId);
      setConvoDetails(data);
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleRespondToSos = async (sosId) => {
    try {
      await api.respondToSos(sosId, 'Official police/moderator responder acknowledged & dispatched.');
      showNotification('SOS acknowledged — unit dispatch status sent to citizen.');
      fetchTabData(activeTab);
      if (selectedSosConvo === sosId) openEmergencyConvo(sosId);
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleSendSosReply = async (e) => {
    e.preventDefault();
    if (!selectedSosConvo || !sosReplyInput.trim() || sendingSosReply) return;
    setSendingSosReply(true);
    try {
      const replyText = sosReplyInput.trim();
      await api.sendSosMessage(selectedSosConvo, replyText);
      setSosReplyInput('');
      showNotification('Emergency message sent to citizen.');
      await openEmergencyConvo(selectedSosConvo);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to send reply.');
    } finally {
      setSendingSosReply(false);
    }
  };

  const handleResolveSos = async (sosId) => {
    try {
      await api.closeSosAlert(sosId);
      showNotification('SOS emergency marked as CLOSED.');
      fetchTabData(activeTab);
      if (selectedSosConvo === sosId) {
        if (sosThreadFilter === 'LIVE') {
          setSelectedSosConvo(null);
          setConvoDetails(null);
          setShowArchivedTranscript(false);
        } else {
          openEmergencyConvo(sosId);
        }
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const activeSosAlerts = sosAlerts.filter((a) =>
    ['ACTIVE', 'RESPONDER_ACKNOWLEDGED', 'ASSISTANCE_IN_PROGRESS'].includes(a.status)
  );
  const closedSosAlerts = sosAlerts.filter((a) =>
    ['CLOSED', 'CANCELLED'].includes(a.status)
  );

  // Auto-select latest LIVE SOS thread when visiting Emergency Threads tab if none selected
  useEffect(() => {
    if (activeTab === 'emergency_convos' && !selectedSosConvo && sosThreadFilter === 'LIVE' && activeSosAlerts.length > 0) {
      const firstActive = activeSosAlerts[0];
      if (firstActive?._id) {
        openEmergencyConvo(firstActive._id);
      }
    }
  }, [activeTab, selectedSosConvo, sosThreadFilter, activeSosAlerts.length]);

  useEffect(() => {
    if (convoDetails?.messages?.length > 0) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [convoDetails?.messages?.length, selectedSosConvo]);

  const filteredReports = reports.filter((r) => {
    const matchStatus = reportStatusFilter === 'ALL' || r.reportStatus === reportStatusFilter;
    const q = reportSearch.trim().toLowerCase();
    const matchSearch =
      !q ||
      (r.category || '').toLowerCase().includes(q) ||
      (r.sanitizedDescription || r.description || '').toLowerCase().includes(q) ||
      (r.locality?.name || '').toLowerCase().includes(q);
    return matchStatus && matchSearch;
  });

  // Login screen
  if (!token || !user) {
    return (
      <div className="min-h-screen sc-shell flex items-center justify-center p-6">
        <div className="max-w-md w-full sc-card rounded-2xl p-8">
          <div className="flex justify-end mb-2">
            <button
              type="button"
              onClick={() => setThemeMode((m) => (m === 'light' ? 'dark' : 'light'))}
              className="px-2.5 py-1 sc-btn-soft rounded-full text-[11px] font-semibold"
            >
              {themeMode === 'light' ? '🌙 Dark Mode' : '☀️ White Mode'}
            </button>
          </div>
          <div className="text-center mb-7">
            <img
              src="/safecircle-logo.png"
              alt="SafeCircle"
              className="w-20 h-20 mx-auto mb-3 rounded-2xl object-contain shadow-md bg-white p-1 border border-[var(--sc-border)]"
            />
            <h1 className="text-2xl font-bold tracking-tight sc-text">
              SafeCircle Command Console
            </h1>
            <p className="text-xs sc-muted mt-1.5">
              Live City SOS Map, Incident Resolution & Dispatch Portal
            </p>
          </div>

          {error && (
            <div className="mb-4 p-3 bg-rose-50 border border-[#FF6766] rounded-lg text-xs text-[#CA2851] font-medium">
              ⚠ {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold sc-text-2 uppercase tracking-wider mb-1">
                Official Police / Moderator Email
              </label>
              <input
                type="email"
                placeholder="police@safecircle.local"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                required
                className="w-full px-4 py-2.5 sc-input rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold sc-text-2 uppercase tracking-wider mb-1">
                Password
              </label>
              <input
                type="password"
                placeholder="Enter password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                required
                className="w-full px-4 py-2.5 sc-input rounded-xl text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 sc-marple-btn font-semibold rounded-xl text-sm disabled:opacity-50"
            >
              {loading ? 'Authenticating...' : 'Sign In to Command Portal'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen sc-shell flex flex-col font-sans">
      {/* Top Header */}
      <header className="sc-header px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 sm:gap-3 sticky top-0 z-40">
        <div className="flex items-center space-x-2.5 sm:space-x-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden px-2.5 py-1.5 sc-btn-soft rounded-xl text-sm font-bold"
            aria-label="Toggle navigation menu"
          >
            ☰
          </button>
          <img
            src="/safecircle-logo.png"
            alt="SafeCircle"
            className="w-9 h-9 rounded-xl object-contain bg-white p-0.5 shadow-sm border border-[var(--sc-border)] shrink-0"
          />
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold tracking-tight sc-text flex flex-wrap items-center gap-1.5 sm:gap-2 truncate">
              <span className="truncate">SafeCircle Police &amp; Moderator</span>
              {activeSosAlerts.length > 0 && (
                <span className="text-[10px] uppercase font-extrabold bg-[#CA2851] text-white px-2 py-0.5 rounded-full animate-pulse shadow-sm">
                  🚨 {activeSosAlerts.length} LIVE SOS
                </span>
              )}
            </h1>
            <p className="text-[11px] sm:text-xs sc-muted truncate">
              Jurisdiction: <span className="sc-text font-semibold">{cityCenter?.name || 'All Jurisdictions'}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2 sm:space-x-3">
          <button
            type="button"
            onClick={() => setThemeMode((m) => (m === 'light' ? 'dark' : 'light'))}
            className="px-2.5 sm:px-3 py-1.5 sc-btn-soft rounded-full text-xs font-semibold"
            title="Switch Light / Dark theme"
          >
            {themeMode === 'light' ? '🌙 Dark' : '☀️ White'}
          </button>
          <div className="text-right hidden sm:block">
            <p className="text-xs font-semibold sc-text">{user.fullName || user.email}</p>
            <p className="text-[10px] font-bold text-[#CA2851] uppercase tracking-wider">{user.role}</p>
          </div>
          <button
            onClick={handleLogout}
            className="px-2.5 sm:px-3 py-1.5 sc-btn-soft text-xs font-semibold rounded-lg"
          >
            Sign Out
          </button>
        </div>
      </header>

      {/* Banners */}
      {successMsg && (
        <div className="bg-emerald-50 border-b border-emerald-200 text-emerald-800 px-6 py-2 text-xs font-medium flex justify-between items-center">
          <span>✓ {successMsg}</span>
          <button onClick={() => setSuccessMsg(null)} className="font-bold">×</button>
        </div>
      )}
      {error && (
        <div className="bg-rose-50 border-b border-[#FF6766] text-[#CA2851] px-6 py-2 text-xs font-medium flex justify-between items-center">
          <span>⚠ {error}</span>
          <button onClick={() => setError(null)} className="font-bold">×</button>
        </div>
      )}

      {/* Main Body */}
      <div className="flex-1 flex overflow-hidden relative">
        {mobileMenuOpen && (
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-black/45 z-40 lg:hidden"
          />
        )}
        <aside
          className={`fixed inset-y-0 left-0 z-50 lg:static lg:z-auto w-64 sc-sidebar p-3 space-y-1 overflow-y-auto shrink-0 transform transition-transform duration-200 ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          }`}
        >
          <div className="px-3 py-2 flex items-center justify-between text-[10px] font-bold sc-muted uppercase tracking-wider">
            <span>Command Navigation</span>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden text-xs font-bold sc-text"
            >
              ✕
            </button>
          </div>
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                setActiveTab(tab.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-left transition ${
                activeTab === tab.id ? 'sc-marple-btn' : 'sc-nav-idle'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <span>{tab.icon}</span>
                <span className="truncate">{tab.label}</span>
              </span>
              {tab.id === 'sos_monitoring' && activeSosAlerts.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-[#CA2851] text-white border border-white/40 animate-pulse">
                  {activeSosAlerts.length}
                </span>
              )}
              {tab.id === 'users' && pendingKycCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-[#FFE3B3] text-[#9E1B3D] border border-[#FFB173]">
                  {pendingKycCount} KYC
                </span>
              )}
            </button>
          ))}
        </aside>

        <main className="flex-1 overflow-y-auto p-3 sm:p-6 sc-shell">
          {/* TAB 1: LIVE CITY MAP & COMMAND DASHBOARD */}
          {activeTab === 'overview' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold sc-text flex items-center gap-2">
                    🗺️ Live City SOS Command Map
                  </h2>
                  <p className="text-xs sc-muted">
                    Monitoring {cityCenter?.name || 'all city areas'} — Active SOS alerts update every 4s
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {localities.length > 0 && (
                    <select
                      value={cityCenter?.name || ''}
                      onChange={(e) => {
                        const chosen = localities.find((l) => l.name === e.target.value);
                        if (chosen) {
                          setFocusedSosId(null);
                          setCityCenter({
                            latitude: chosen.centerLatitude,
                            longitude: chosen.centerLongitude,
                            name: chosen.name
                          });
                        }
                      }}
                      className="px-3 py-1.5 sc-input rounded-xl text-xs font-medium"
                    >
                      {!cityCenter?.name && <option value="">Select City / Locality...</option>}
                      {cityCenter?.name && <option value={cityCenter.name}>City: {cityCenter.name}</option>}
                      {localities
                        .filter((l) => l.name !== cityCenter?.name)
                        .map((l) => (
                          <option key={l._id} value={l.name}>
                            {l.name} ({l.areaCode})
                          </option>
                        ))}
                    </select>
                  )}

                  <button
                    onClick={detectOfficerCityGps}
                    className="px-3.5 py-1.5 sc-marple-btn rounded-xl text-xs font-semibold"
                  >
                    🎯 My City GPS
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div className="lg:col-span-2">
                  <SosLiveMap
                    sosAlerts={activeSosAlerts}
                    stations={stations}
                    cityCenter={cityCenter}
                    focusedAlertId={focusedSosId}
                    onSelectAlert={(id) => setFocusedSosId(id)}
                    heightClass="h-[460px]"
                  />
                </div>

                <div className="sc-card rounded-2xl p-4 flex flex-col h-[460px]">
                  <div className="flex items-center justify-between pb-3 border-b border-[var(--sc-border)]">
                    <h3 className="text-sm font-bold sc-text">🚨 Live SOS Feed</h3>
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-50 text-[#CA2851] border border-[#FF6766]/40">
                      {activeSosAlerts.length} Active
                    </span>
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-3 mt-3 pr-1">
                    {activeSosAlerts.map((s) => {
                      const coords = getSosCoordinates(s);
                      const typeInfo = formatSosTypeLabel(s.emergencyType);
                      const navUrl = coords
                        ? `https://www.google.com/maps/dir/?api=1&destination=${coords.lat},${coords.lon}`
                        : null;

                      return (
                        <div
                          key={s._id}
                          className={`p-3 rounded-xl border space-y-2 transition ${
                            focusedSosId === s._id
                              ? 'bg-[#CA2851]/15 border-[#CA2851] ring-1 ring-[#CA2851]'
                              : 'sc-card-soft'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-[#CA2851]">
                              🚨 {typeInfo.icon} {typeInfo.label}
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#CA2851] text-white animate-pulse">
                              {s.status}
                            </span>
                          </div>

                          <div className="text-[11px] sc-text-2 space-y-0.5">
                            <p className="font-semibold sc-text">
                              Citizen: {getSosSenderName(s)}
                            </p>
                            <p className="sc-muted">
                              Area: {s.locality?.name || s.approximateLocation?.address || 'City Area'}
                            </p>
                            {coords && (
                              <p className="font-mono text-emerald-700 text-[10px]">
                                GPS: {coords.lat.toFixed(5)}°N, {coords.lon.toFixed(5)}°E
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {coords && (
                              <button
                                onClick={() => setFocusedSosId(s._id)}
                                className="px-2.5 py-1 bg-[#CA2851] hover:opacity-90 text-white rounded-lg text-[11px] font-semibold"
                              >
                                📍 Locate
                              </button>
                            )}
                            <button
                              onClick={() => handleRespondToSos(s._id)}
                              className="px-2.5 py-1 bg-[#FFB173] hover:opacity-90 text-[#1A1115] rounded-lg text-[11px] font-bold"
                            >
                              🚓 Dispatch
                            </button>
                            {navUrl && (
                              <a
                                href={navUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[11px] font-semibold"
                              >
                                🗺️ Navigate
                              </a>
                            )}
                            <button
                              onClick={() => {
                                setActiveTab('emergency_convos');
                                openEmergencyConvo(s._id);
                              }}
                              className="px-2.5 py-1 sc-marple-btn rounded-lg text-[11px] font-semibold"
                            >
                              💬 Communicate
                            </button>
                            <button
                              onClick={() => handleResolveSos(s._id)}
                              className="px-2.5 py-1 sc-btn-soft rounded-lg text-[11px] font-semibold"
                            >
                              ✓ Close
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {activeSosAlerts.length === 0 && (
                      <div className="text-center py-16 sc-muted text-xs space-y-2">
                        <div className="text-3xl">🛡️</div>
                        <p className="font-semibold sc-text">No Active SOS Alerts</p>
                        <p>When any citizen presses SOS, live location &amp; type appear immediately.</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {overviewData && (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <button
                      type="button"
                      onClick={() => setActiveTab('sos_monitoring')}
                      className="text-left sc-card hover:border-[#CA2851] rounded-2xl p-4 transition"
                    >
                      <p className="text-xs sc-muted font-medium">Active SOS Alerts</p>
                      <p className="text-2xl font-bold text-[#CA2851] mt-1">{activeSosAlerts.length}</p>
                      <p className="text-[11px] text-[#FF6766] font-semibold mt-1">Manage SOS queue ›</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('reports')}
                      className="text-left sc-card hover:border-[#CA2851] rounded-2xl p-4 transition"
                    >
                      <p className="text-xs sc-muted font-medium">Incident Reports</p>
                      <p className="text-2xl font-bold sc-text mt-1">
                        {overviewData.counts?.reports || 0}
                        <span className="text-xs font-semibold text-emerald-600 ml-2">
                          ({overviewData.counts?.resolvedReports || 0} resolved)
                        </span>
                      </p>
                      <p className="text-[11px] text-[#CA2851] font-semibold mt-1">Verify &amp; Resolve reports ›</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('users')}
                      className="text-left sc-card hover:border-[#FFB173] rounded-2xl p-4 transition"
                    >
                      <p className="text-xs sc-muted font-medium">Citizens Registered</p>
                      <p className="text-2xl font-bold sc-text mt-1">{overviewData.counts?.users || 0}</p>
                      <p className="text-[11px] text-[#CA2851] font-semibold mt-1">Verify or restrict users ›</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('police_stations')}
                      className="text-left sc-card hover:border-emerald-500 rounded-2xl p-4 transition"
                    >
                      <p className="text-xs sc-muted font-medium">Police Stations Mapped</p>
                      <p className="text-2xl font-bold text-emerald-600 mt-1">{stations.length}</p>
                      <p className="text-[11px] text-emerald-700 font-semibold mt-1">Manage directory ›</p>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="sc-card rounded-2xl p-5">
                      <div className="flex items-center justify-between mb-3">
                        <h3 className="text-sm font-bold sc-text">Recent Incident Reports</h3>
                        <button onClick={() => setActiveTab('reports')} className="text-xs text-[#CA2851] font-semibold hover:underline">
                          Open All ›
                        </button>
                      </div>
                      <div className="space-y-2">
                        {overviewData.recentReports?.length > 0 ? (
                          overviewData.recentReports.map((r) => (
                            <button
                              key={r._id}
                              type="button"
                              onClick={() => {
                                setActiveTab('reports');
                                openReportActionModal(r, r.reportStatus === 'REPORTED' ? 'UNDER_REVIEW' : 'RESOLVED');
                              }}
                              className="w-full text-left p-3 sc-card-soft hover:border-[#CA2851] rounded-xl flex justify-between items-center transition"
                            >
                              <div className="min-w-0 pr-3">
                                <span className="text-xs font-bold sc-text">{r.category}</span>
                                <p className="text-[11px] sc-muted truncate">
                                  {r.sanitizedDescription || r.description}
                                </p>
                              </div>
                              <span
                                className={`text-[10px] font-mono px-2 py-0.5 rounded shrink-0 ${
                                  REPORT_STATUS_STYLES[r.reportStatus] || REPORT_STATUS_STYLES.REPORTED
                                }`}
                              >
                                {r.reportStatus}
                              </span>
                            </button>
                          ))
                        ) : (
                          <p className="text-xs sc-muted">No recent reports found.</p>
                        )}
                      </div>
                    </div>

                    <div className="sc-card rounded-2xl p-5">
                      <h3 className="text-sm font-bold sc-text mb-3">Recent Command Audit Trail</h3>
                      <div className="space-y-2">
                        {overviewData.recentAudits?.length > 0 ? (
                          overviewData.recentAudits.map((a) => (
                            <div key={a._id} className="p-3 sc-card-soft rounded-xl text-xs">
                              <div className="flex justify-between items-center sc-muted text-[10px]">
                                <span className="font-mono font-bold text-[#CA2851]">{a.action}</span>
                                <span>{new Date(a.timestamp || a.createdAt).toLocaleString()}</span>
                              </div>
                              <p className="sc-text mt-1 font-medium">{formatAuditSummary(a)}</p>
                            </div>
                          ))
                        ) : (
                          <p className="text-xs sc-muted">No recent audit entries.</p>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 2: SOS EMERGENCY ALERTS */}
          {activeTab === 'sos_monitoring' && (() => {
            const visibleSos = sosMapFilter === 'ACTIVE' ? activeSosAlerts : sosAlerts;

            return (
              <div className="space-y-4">
                <div className="flex flex-wrap justify-between items-center gap-3">
                  <div>
                    <h2 className="text-xl font-bold sc-text">SOS Emergency Map &amp; Dispatch Log</h2>
                    <p className="text-xs sc-muted">
                      Acknowledge, communicate with citizens, navigate to GPS pins, and resolve alerts
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setSosMapFilter('ACTIVE')}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
                        sosMapFilter === 'ACTIVE' ? 'sc-marple-btn' : 'sc-btn-soft'
                      }`}
                    >
                      🚨 Active ({activeSosAlerts.length})
                    </button>
                    <button
                      onClick={() => setSosMapFilter('ALL')}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
                        sosMapFilter === 'ALL' ? 'sc-marple-btn' : 'sc-btn-soft'
                      }`}
                    >
                      All History ({sosAlerts.length})
                    </button>
                    <button
                      onClick={() => fetchTabData('sos_monitoring')}
                      className="px-3.5 py-1.5 rounded-xl text-xs font-semibold sc-btn-soft"
                    >
                      🔄 Refresh
                    </button>
                  </div>
                </div>

                <SosLiveMap
                  sosAlerts={visibleSos}
                  stations={stations}
                  cityCenter={cityCenter}
                  focusedAlertId={focusedSosId}
                  onSelectAlert={(id) => setFocusedSosId(id)}
                  heightClass="h-[400px]"
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {visibleSos.map((s) => {
                    const coords = getSosCoordinates(s);
                    const typeInfo = formatSosTypeLabel(s.emergencyType);
                    const isActive = ['ACTIVE', 'RESPONDER_ACKNOWLEDGED', 'ASSISTANCE_IN_PROGRESS'].includes(
                      s.status
                    );
                    const navUrl = coords
                      ? `https://www.google.com/maps/dir/?api=1&destination=${coords.lat},${coords.lon}`
                      : null;

                    return (
                      <div
                        key={s._id}
                        className={`sc-card rounded-2xl p-5 space-y-3 transition ${
                          focusedSosId === s._id ? 'border-[#CA2851] ring-2 ring-[#CA2851]/30' : ''
                        }`}
                      >
                        <div className="flex justify-between items-center">
                          <span className="text-xs font-extrabold text-[#CA2851] uppercase tracking-wide">
                            🚨 SOS • {typeInfo.icon} {typeInfo.label}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              isActive
                                ? 'bg-rose-50 text-[#CA2851] border border-[#FF6766] animate-pulse'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                          >
                            {s.status}
                          </span>
                        </div>

                        <div className="text-xs space-y-1">
                          <p className="sc-text font-semibold">
                            Citizen: {getSosSenderName(s)}{' '}
                            <span className="sc-muted font-normal">({s.sender?.email || s.senderEmail || 'No email'})</span>
                          </p>
                          <p className="sc-muted">
                            Locality: <span className="sc-text font-medium">{s.locality?.name || s.approximateLocation?.address || 'City Area'}</span>
                          </p>
                          <p className="sc-muted">
                            {coords?.isPrecise ? 'Exact GPS' : 'Approx Location'}:{' '}
                            <span className="text-emerald-700 font-mono font-semibold">
                              {coords ? `${coords.lat.toFixed(5)}°N, ${coords.lon.toFixed(5)}°E` : 'Unavailable'}
                            </span>
                          </p>
                          <p className="sc-muted">
                            Responders Assigned: <span className="text-emerald-700 font-bold">{s.responders?.length || 0}</span>
                          </p>
                        </div>

                        <div className="pt-2.5 border-t border-[var(--sc-border)] flex flex-wrap justify-between items-center gap-2">
                          <span className="text-[10px] sc-muted font-mono">
                            {new Date(s.createdAt).toLocaleString()}
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {coords && (
                              <button
                                onClick={() => setFocusedSosId(s._id)}
                                className="px-2.5 py-1 bg-[#CA2851] hover:opacity-90 rounded-lg text-xs text-white font-semibold"
                              >
                                📍 Locate
                              </button>
                            )}
                            {isActive && (
                              <button
                                onClick={() => handleRespondToSos(s._id)}
                                className="px-2.5 py-1 bg-[#FFB173] hover:opacity-90 rounded-lg text-xs text-[#1A1115] font-bold"
                              >
                                🚓 Acknowledge
                              </button>
                            )}
                            {navUrl && (
                              <a
                                href={navUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 rounded-lg text-xs text-white font-semibold"
                              >
                                🗺️ Directions
                              </a>
                            )}
                            {isActive && (
                              <button
                                onClick={() => {
                                  setActiveTab('emergency_convos');
                                  setSosThreadFilter('LIVE');
                                  openEmergencyConvo(s._id);
                                }}
                                className="px-2.5 py-1 sc-marple-btn rounded-lg text-xs font-semibold"
                              >
                                💬 Communicate →
                              </button>
                            )}
                            {isActive && (
                              <button
                                onClick={() => handleResolveSos(s._id)}
                                className="px-2.5 py-1 sc-btn-soft rounded-lg text-xs font-semibold"
                              >
                                ✓ Resolve
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {visibleSos.length === 0 && (
                    <div className="col-span-2 p-8 text-center sc-card rounded-2xl sc-muted text-xs">
                      No SOS emergency alerts match this filter.
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* TAB 3: SPLIT-PANE EMERGENCY DISPATCH CHAT */}
          {activeTab === 'emergency_convos' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold sc-text">Emergency SOS Dispatch Center</h2>
                  <p className="text-xs sc-muted">
                    Real-time bidirectional responder communication with live SOS citizens
                  </p>
                </div>
                <button
                  onClick={() => fetchTabData('emergency_convos')}
                  className="px-3.5 py-1.5 sc-btn-soft rounded-xl text-xs font-semibold"
                >
                  🔄 Sync Threads
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                {/* Left Thread List */}
                <div className="lg:col-span-4 sc-card rounded-2xl overflow-hidden flex flex-col min-h-[560px] max-h-[75vh]">
                  <div className="px-4 py-3.5 border-b border-[var(--sc-border)] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider sc-text-2">
                        Incident Threads ({sosThreadFilter === 'LIVE' ? activeSosAlerts.length : closedSosAlerts.length})
                      </span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-[#CA2851] border border-[#FF6766]/30">
                        {activeSosAlerts.length} Live
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl sc-card-soft">
                      <button
                        type="button"
                        onClick={() => {
                          setSosThreadFilter('LIVE');
                          setSelectedSosConvo(null);
                          setConvoDetails(null);
                          setShowArchivedTranscript(false);
                        }}
                        className={`py-1.5 rounded-lg text-[11px] font-bold transition ${
                          sosThreadFilter === 'LIVE' ? 'sc-marple-btn' : 'sc-muted'
                        }`}
                      >
                        Live ({activeSosAlerts.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSosThreadFilter('ARCHIVED');
                          setSelectedSosConvo(null);
                          setConvoDetails(null);
                          setShowArchivedTranscript(false);
                        }}
                        className={`py-1.5 rounded-lg text-[11px] font-bold transition ${
                          sosThreadFilter === 'ARCHIVED' ? 'sc-marple-btn' : 'sc-muted'
                        }`}
                      >
                        Closed ({closedSosAlerts.length})
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto divide-y divide-[var(--sc-border)]">
                    {(sosThreadFilter === 'LIVE' ? activeSosAlerts : closedSosAlerts).map((s) => {
                      const isSelected = selectedSosConvo === s._id;
                      const isLive = ['ACTIVE', 'RESPONDER_ACKNOWLEDGED', 'ASSISTANCE_IN_PROGRESS'].includes(s.status);
                      const typeInfo = formatSosTypeLabel(s.emergencyType);
                      const senderName = getSosSenderName(s);
                      return (
                        <button
                          key={s._id}
                          type="button"
                          onClick={() => openEmergencyConvo(s._id)}
                          className={`w-full text-left p-4 flex items-start gap-3 transition ${
                            isSelected
                              ? 'bg-[#CA2851]/15 border-l-4 border-l-[#CA2851]'
                              : 'sc-row-hover'
                          }`}
                        >
                          <div
                            className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold text-sm shrink-0 shadow-sm"
                            style={{ background: 'var(--sc-gradient-sunset)' }}
                          >
                            {senderName[0]?.toUpperCase() || 'C'}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold sc-text truncate">{senderName}</span>
                              <span className="text-[10px] sc-muted shrink-0">
                                {new Date(s.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 mt-1">
                              <span className="text-[11px] font-semibold text-[#CA2851]">
                                {typeInfo.icon} {typeInfo.label}
                              </span>
                              <span className="text-[10px] sc-muted">•</span>
                              <span className="text-[11px] sc-muted truncate">{s.locality?.name || 'Locality'}</span>
                            </div>
                            <div className="mt-1.5 flex items-center justify-between">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  isLive
                                    ? 'bg-[#FFE3B3]/70 text-[#9E1B3D] border border-[#FFB173]'
                                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                                }`}
                              >
                                {isLive && <span className="w-1.5 h-1.5 rounded-full bg-[#CA2851] animate-pulse" />}
                                {s.status.replace(/_/g, ' ')}
                              </span>
                              <span className="text-[10px] sc-muted font-medium">
                                👥 {s.responders?.length || 0}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}

                    {(sosThreadFilter === 'LIVE' ? activeSosAlerts : closedSosAlerts).length === 0 && (
                      <div className="p-8 text-center sc-muted text-xs space-y-2">
                        <div className="text-3xl">{sosThreadFilter === 'LIVE' ? '🛡️' : '📦'}</div>
                        <p className="font-semibold sc-text">
                          {sosThreadFilter === 'LIVE' ? 'No Live SOS Threads' : 'No Closed Threads'}
                        </p>
                        <p>
                          {sosThreadFilter === 'LIVE'
                            ? 'All active emergencies have been resolved or closed.'
                            : 'Resolved and cancelled SOS threads appear here.'}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Active Chat Workspace */}
                <div className="lg:col-span-8 sc-card rounded-2xl overflow-hidden flex flex-col min-h-[560px] max-h-[75vh]">
                  {selectedSosConvo && convoDetails ? (
                    <>
                      {/* Sticky Dispatch Header */}
                      <div className="px-5 py-3.5 border-b border-[var(--sc-border)] flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-11 h-11 rounded-full flex items-center justify-center text-white font-extrabold text-base shrink-0 shadow-sm"
                            style={{ background: 'var(--sc-gradient-sunset)' }}
                          >
                            {getSosSenderName(convoDetails.alert)[0]?.toUpperCase() || 'C'}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-bold sc-text truncate">
                                {getSosSenderName(convoDetails.alert)}
                              </h3>
                              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#FFF0F2] text-[#CA2851] border border-[#FF6766]/40">
                                SOS #{selectedSosConvo.slice(-6)}
                              </span>
                            </div>
                            <p className="text-xs sc-muted mt-0.5">
                              {formatSosTypeLabel(convoDetails.alert?.emergencyType).icon}{' '}
                              {formatSosTypeLabel(convoDetails.alert?.emergencyType).label} • Status:{' '}
                              <span className="font-semibold text-[#CA2851]">
                                {convoDetails.alert?.status?.replace(/_/g, ' ')}
                              </span>{' '}
                              • 👥 {convoDetails.alert?.responders?.length || 0} Responders
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {convoDetails.alert?.mapPreviewUrl && (
                            <a
                              href={convoDetails.alert.mapPreviewUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="px-3 py-1.5 sc-btn-soft rounded-xl text-xs font-semibold"
                            >
                              🗺️ Maps
                            </a>
                          )}
                          {['ACTIVE', 'RESPONDER_ACKNOWLEDGED', 'ASSISTANCE_IN_PROGRESS'].includes(
                            convoDetails.alert?.status
                          ) && (
                            <>
                              <button
                                onClick={() => handleRespondToSos(selectedSosConvo)}
                                className="px-3 py-1.5 bg-[#FFB173] hover:opacity-90 text-xs text-[#1A1115] rounded-xl font-bold shadow-sm"
                              >
                                🚓 Acknowledge / Dispatch
                              </button>
                              <button
                                onClick={() => handleResolveSos(selectedSosConvo)}
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs text-white rounded-xl font-semibold shadow-sm"
                              >
                                ✓ Close SOS
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {['CLOSED', 'CANCELLED'].includes(convoDetails.alert?.status) && !showArchivedTranscript ? (
                        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3 sc-chat-canvas">
                          <div className="w-14 h-14 rounded-full flex items-center justify-center bg-emerald-500/15 text-emerald-500 text-2xl">
                            ✓
                          </div>
                          <p className="text-sm font-bold sc-text">
                            Incident {convoDetails.alert?.status} — Police Chat Closed
                          </p>
                          <p className="text-xs sc-muted max-w-md">
                            This SOS alert has been resolved/closed. Live police dispatch messaging is disabled.
                          </p>
                          <div className="flex items-center gap-2 pt-2">
                            <button
                              type="button"
                              onClick={() => setShowArchivedTranscript(true)}
                              className="px-3.5 py-1.5 sc-btn-soft rounded-xl text-xs font-semibold"
                            >
                              View Archived Transcript
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSosThreadFilter('LIVE');
                                setSelectedSosConvo(null);
                                setConvoDetails(null);
                              }}
                              className="px-3.5 py-1.5 sc-marple-btn rounded-xl text-xs font-semibold"
                            >
                              Back to Live Threads
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          {/* Full-Flex Airy Chat Canvas */}
                          <div className="flex-1 overflow-y-auto sc-chat-canvas p-5 space-y-3 flex flex-col">
                            {convoDetails.messages?.length > 0 ? (
                              convoDetails.messages.map((m) => {
                                const isSystem = ['SYSTEM_UPDATE', 'ALERT_BROADCAST'].includes(m.messageType);
                                const isAuthority =
                                  ['POLICE_ADMIN', 'MODERATOR'].includes(m.sender?.role) || m.isStaff;

                                if (isSystem) {
                                  return (
                                    <div
                                      key={m._id}
                                      className="self-center max-w-xl w-full bg-[#FFE3B3]/45 border border-[#FFB173] rounded-2xl px-4 py-2.5 text-xs"
                                    >
                                      <div className="flex items-center justify-between gap-2 mb-0.5">
                                        <span className="font-extrabold text-[#CA2851] uppercase tracking-wide text-[10px]">
                                          🛡️ {m.messageType === 'ALERT_BROADCAST' ? 'Official SOS Broadcast' : 'Dispatch System Update'}
                                        </span>
                                        <span className="text-[10px] sc-muted">
                                          {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                        </span>
                                      </div>
                                      <p className="sc-text font-medium leading-relaxed">{m.text || m.content || m.message}</p>
                                    </div>
                                  );
                                }

                                return (
                                  <div
                                    key={m._id}
                                    className={`max-w-[78%] flex flex-col ${isAuthority ? 'self-end items-end' : 'self-start items-start'}`}
                                  >
                                    <div className="flex items-center gap-1.5 mb-1 px-1 text-[11px]">
                                      <span className={`font-bold ${isAuthority ? 'text-[#CA2851]' : 'sc-text-2'}`}>
                                        {m.sender?.fullName || (isAuthority ? 'Dispatch Officer' : getSosSenderName(convoDetails.alert))}
                                      </span>
                                      {isAuthority && (
                                        <span className="px-1.5 py-0.2 rounded text-[9px] font-extrabold bg-[#CA2851] text-white uppercase">
                                          {m.sender?.role === 'POLICE_ADMIN' ? 'Police' : 'Mod'}
                                        </span>
                                      )}
                                      <span className="sc-muted text-[10px]">
                                        {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                      </span>
                                    </div>
                                    <div
                                      className={`px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${
                                        isAuthority
                                          ? 'sc-bubble-staff rounded-br-sm'
                                          : 'sc-bubble-peer rounded-bl-sm'
                                      }`}
                                    >
                                      <p>{m.text || m.content || m.message}</p>
                                    </div>
                                  </div>
                                );
                              })
                            ) : (
                              <div className="flex-1 flex flex-col items-center justify-center sc-muted text-xs space-y-2 py-12">
                                <div className="text-3xl">💬</div>
                                <p className="font-semibold sc-text">Dispatch Channel Ready</p>
                                <p>Send immediate instructions or reassurance to the citizen.</p>
                              </div>
                            )}
                            <div ref={chatEndRef} />
                          </div>

                          {/* Quick Presets + IME-Safe Composer */}
                          {['CLOSED', 'CANCELLED'].includes(convoDetails.alert?.status) ? (
                            <div className="p-4 border-t border-[var(--sc-border)] bg-[var(--sc-surface-soft)] text-xs sc-muted text-center font-medium">
                              🔒 This SOS incident is {convoDetails.alert?.status} — messaging is archived.
                            </div>
                          ) : (
                            <div className="p-3.5 border-t border-[var(--sc-border)] space-y-2.5">
                              <div className="flex flex-wrap gap-1.5">
                                {[
                                  '🚓 Patrol unit dispatched — ETA 5 mins',
                                  '🛡️ Stay in a well-lit spot, we are tracking your SOS',
                                  '📞 Keep your phone line open, help is arriving'
                                ].map((preset) => (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() => setSosReplyInput(preset)}
                                    className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#FFE3B3]/55 hover:bg-[#FFB173]/40 text-[#9E1B3D] border border-[#FFB173]/60 transition"
                                  >
                                    {preset}
                                  </button>
                                ))}
                              </div>

                              <form onSubmit={handleSendSosReply} className="flex items-end gap-2.5">
                                <label htmlFor="sos-dispatch-input" className="sr-only">
                                  Police dispatch message
                                </label>
                                <textarea
                                  id="sos-dispatch-input"
                                  rows={1}
                                  value={sosReplyInput}
                                  onChange={(e) => setSosReplyInput(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' && !e.shiftKey) {
                                      if (e.nativeEvent?.isComposing || e.keyCode === 229) return;
                                      e.preventDefault();
                                      handleSendSosReply(e);
                                    }
                                  }}
                                  placeholder="Type dispatch message to citizen (Enter to send)..."
                                  className="flex-1 px-4 py-2.5 sc-input rounded-2xl text-sm resize-none leading-snug"
                                />
                                <button
                                  type="submit"
                                  disabled={sendingSosReply || !sosReplyInput.trim()}
                                  className="px-5 py-2.5 sc-marple-btn text-xs font-bold rounded-full disabled:opacity-45 shrink-0"
                                >
                                  {sendingSosReply ? 'Sending...' : 'Send Dispatch ➤'}
                                </button>
                              </form>
                            </div>
                          )}
                        </>
                      )}
                    </>
                  ) : (
                    <div className="flex-1 flex flex-col items-center justify-center sc-muted text-xs space-y-2 p-8">
                      <div className="text-4xl">📡</div>
                      <p className="text-sm font-bold sc-text">Select an Emergency Thread</p>
                      <p>Choose an SOS incident from the left list to inspect messages and reply live.</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: INCIDENT REPORTS & POLICE/MODERATOR ACTIONS */}
          {activeTab === 'reports' && (
            <div className="space-y-4">
              <div className="flex flex-wrap justify-between items-center gap-3">
                <div>
                  <h2 className="text-xl font-bold sc-text">Citizen Incident Reports &amp; Action Console</h2>
                  <p className="text-xs sc-muted">
                    Verify reports once, start investigation, or resolve problems — actions immediately sync to the Citizen Mobile App
                  </p>
                </div>
                <button
                  onClick={() => fetchTabData('reports')}
                  className="px-3.5 py-1.5 sc-btn-soft rounded-xl text-xs font-semibold"
                >
                  🔄 Refresh Reports
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5">
                  {['ALL', 'REPORTED', 'COMMUNITY_VERIFIED', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED'].map((st) => (
                    <button
                      key={st}
                      onClick={() => setReportStatusFilter(st)}
                      className={`px-3 py-1 rounded-full text-[11px] font-semibold transition ${
                        reportStatusFilter === st
                          ? 'sc-marple-btn'
                          : 'sc-btn-soft'
                      }`}
                    >
                      {st === 'COMMUNITY_VERIFIED' ? 'VERIFIED' : st.replace(/_/g, ' ')}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={reportSearch}
                  onChange={(e) => setReportSearch(e.target.value)}
                  placeholder="Search reports by locality or text..."
                  className="px-3.5 py-1.5 sc-input rounded-xl text-xs w-64"
                />
              </div>

              <div className="sc-card rounded-2xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sc-thead uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="p-3.5">Category &amp; Locality</th>
                      <th className="p-3.5">Incident Description</th>
                      <th className="p-3.5">Severity</th>
                      <th className="p-3.5">Status &amp; Verifications</th>
                      <th className="p-3.5">Authority Action / Notes</th>
                      <th className="p-3.5">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--sc-border)]">
                    {filteredReports.map((r) => {
                      const isAlreadyVerified = ['COMMUNITY_VERIFIED', 'UNDER_REVIEW', 'RESOLVED'].includes(
                        r.reportStatus
                      );
                      const isResolved = r.reportStatus === 'RESOLVED';

                      return (
                        <tr key={r._id} className="sc-row-hover">
                          <td className="p-3.5 align-top">
                            <p className="font-bold sc-text">{r.category}</p>
                            <p className="text-[11px] text-[#CA2851] font-medium">{r.locality?.name || 'N/A'}</p>
                            <p className="text-[10px] sc-muted mt-0.5">
                              {new Date(r.createdAt).toLocaleDateString()}
                            </p>
                          </td>
                          <td className="p-3.5 align-top sc-text-2 max-w-xs">
                            <p className="line-clamp-2">{r.sanitizedDescription || r.description}</p>
                            {r.latitude != null && r.longitude != null && (
                              <a
                                href={`https://www.google.com/maps?q=${r.latitude},${r.longitude}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-block text-[10px] text-emerald-700 font-semibold hover:underline mt-1"
                              >
                                📍 View Coords ›
                              </a>
                            )}
                          </td>
                          <td className="p-3.5 align-top">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                r.severity === 'CRITICAL'
                                  ? 'bg-rose-50 text-[#CA2851] border border-[#FF6766]'
                                  : r.severity === 'HIGH'
                                  ? 'bg-[#FFE3B3]/70 text-amber-900 border border-[#FFB173]'
                                  : 'bg-slate-100 text-slate-700 border border-slate-200'
                              }`}
                            >
                              {r.severity || 'MEDIUM'}
                            </span>
                          </td>
                          <td className="p-3.5 align-top space-y-1">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                REPORT_STATUS_STYLES[r.reportStatus] || REPORT_STATUS_STYLES.REPORTED
                              }`}
                            >
                              {(r.reportStatus || r.status || 'REPORTED').replace(/_/g, ' ')}
                            </span>
                            <p className="text-[10px] sc-muted">
                              ✓ {(r.verifiedBy?.length || r.verificationCount || 0)} verification(s)
                            </p>
                          </td>
                          <td className="p-3.5 align-top max-w-xs">
                            {r.actionTaken ? (
                              <div>
                                <p className="text-[11px] font-semibold text-emerald-700">{r.actionTaken}</p>
                                {r.resolutionNotes && (
                                  <p className="text-[10px] sc-muted mt-0.5">{r.resolutionNotes}</p>
                                )}
                                {r.reviewedBy?.fullName && (
                                  <p className="text-[10px] text-[#CA2851] mt-0.5">
                                    By {r.reviewedBy.fullName} ({r.reviewedBy.role})
                                  </p>
                                )}
                              </div>
                            ) : (
                              <span className="text-[11px] sc-muted italic">Pending review</span>
                            )}
                          </td>
                          <td className="p-3.5 align-top">
                            <div className="flex flex-wrap gap-1.5">
                              {isAlreadyVerified ? (
                                <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default">
                                  ✓ Verified
                                </span>
                              ) : (
                                <button
                                  onClick={() => handleQuickVerifyReport(r)}
                                  className="px-2.5 py-1 bg-[#FFB173] hover:opacity-90 text-[#1A1115] rounded-lg text-[10px] font-bold"
                                >
                                  Verify
                                </button>
                              )}

                              <button
                                onClick={() =>
                                  openReportActionModal(
                                    r,
                                    isResolved ? 'RESOLVED' : r.reportStatus === 'REPORTED' ? 'UNDER_REVIEW' : 'RESOLVED'
                                  )
                                }
                                className="px-2.5 py-1 sc-marple-btn rounded-lg text-[10px] font-semibold"
                              >
                                {isResolved ? 'Update Resolution' : 'Action / Resolve'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredReports.length === 0 && (
                      <tr>
                        <td colSpan="6" className="p-6 text-center sc-muted">
                          No reports match this filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {actionModalReport && (
                <div className="fixed inset-0 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 z-50">
                  <div className="sc-card rounded-2xl p-6 max-w-lg w-full space-y-4">
                    <div className="flex justify-between items-start">
                      <div>
                        <h3 className="text-base font-bold sc-text">
                          Take Authority Action / Resolve Problem
                        </h3>
                        <p className="text-xs sc-muted mt-0.5">
                          {actionModalReport.category} • {actionModalReport.locality?.name || 'Locality'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActionModalReport(null)}
                        className="sc-muted hover:text-[#CA2851] text-lg font-bold"
                      >
                        ×
                      </button>
                    </div>

                    <div className="p-3 sc-card-soft rounded-xl text-xs sc-text-2">
                      {actionModalReport.sanitizedDescription || actionModalReport.description}
                    </div>

                    <form onSubmit={handleSubmitReportAction} className="space-y-3">
                      <div>
                        <label className="text-xs font-semibold sc-text-2 block mb-1">
                          New Report Status (visible on Citizen Mobile App)
                        </label>
                        <select
                          value={actionStatus}
                          onChange={(e) => {
                            const val = e.target.value;
                            setActionStatus(val);
                            setActionTakenText(QUICK_ACTION_PRESETS[val] || '');
                          }}
                          className="w-full px-3 py-2 sc-input rounded-xl text-xs"
                        >
                          <option value="COMMUNITY_VERIFIED">VERIFIED (Confirmed Report)</option>
                          <option value="UNDER_REVIEW">UNDER REVIEW (Police / Team Inspecting)</option>
                          <option value="RESOLVED">RESOLVED (Problem Solved / Hazard Cleared)</option>
                          <option value="DISMISSED">DISMISSED (Closed / No Hazard)</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-xs font-semibold sc-text-2 block mb-1">
                          Official Action Taken (headline shown on Mobile App)
                        </label>
                        <input
                          type="text"
                          required
                          value={actionTakenText}
                          onChange={(e) => setActionTakenText(e.target.value)}
                          placeholder="e.g. Patrol unit dispatched &amp; broken streetlight repaired"
                          className="w-full px-3 py-2 sc-input rounded-xl text-xs"
                        />
                      </div>

                      <div>
                        <label className="text-xs font-semibold sc-text-2 block mb-1">
                          Detailed Resolution Notes (optional)
                        </label>
                        <textarea
                          rows={3}
                          value={actionNotesText}
                          onChange={(e) => setActionNotesText(e.target.value)}
                          placeholder="Enter resolution summary or citizen instructions..."
                          className="w-full px-3 py-2 sc-input rounded-xl text-xs"
                        />
                      </div>

                      <div className="flex justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => setActionModalReport(null)}
                          className="px-4 py-2 sc-btn-soft text-xs rounded-xl font-semibold"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={submittingReportAction}
                          className="px-4 py-2 sc-marple-btn text-xs rounded-xl font-semibold disabled:opacity-50"
                        >
                          {submittingReportAction ? 'Saving Action...' : 'Publish Status & Action'}
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 5: CLUSTERS */}
          {activeTab === 'clusters' && (
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <div>
                  <h2 className="text-xl font-bold sc-text">Incident Hotspot Clusters</h2>
                  <p className="text-xs sc-muted">
                    Manage overlapping incident hotspots and mark them Investigating or Resolved
                  </p>
                </div>
                <button
                  onClick={() => fetchTabData('clusters')}
                  className="px-3.5 py-1.5 sc-btn-soft rounded-xl text-xs font-semibold"
                >
                  🔄 Refresh
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {clusters.map((c) => {
                  const st = c.clusterStatus || c.status || 'ACTIVE';
                  return (
                    <div key={c._id} className="sc-card rounded-2xl p-5 space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-bold sc-text uppercase">{c.title || c.category || 'Incident Cluster'}</span>
                        <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#FFE3B3]/70 text-[#9E1B3D] border border-[#FFB173]">
                          {st}
                        </span>
                      </div>
                      <p className="text-xs sc-muted">
                        Locality: <span className="sc-text font-medium">{c.locality?.name || c.localityCode || 'Area'}</span>
                      </p>
                      <p className="text-xs sc-muted">
                        Report Count: <span className="sc-text font-bold">{c.reportCount || c.reports?.length || 1}</span>
                      </p>
                      <div className="flex flex-wrap gap-2 pt-2.5 border-t border-[var(--sc-border)]">
                        {st !== 'INVESTIGATING' && st !== 'RESOLVED' && (
                          <button
                            onClick={() => handleClusterStatusUpdate(c._id, 'INVESTIGATING')}
                            className="px-3 py-1 bg-[#FFB173] hover:opacity-90 text-[#1A1115] rounded-lg text-[11px] font-bold"
                          >
                            Start Investigation
                          </button>
                        )}
                        {st !== 'RESOLVED' && (
                          <button
                            onClick={() => handleClusterStatusUpdate(c._id, 'RESOLVED')}
                            className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[11px] font-semibold"
                          >
                            ✓ Mark Resolved
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {clusters.length === 0 && (
                  <div className="col-span-2 p-8 text-center sc-card rounded-2xl sc-muted text-xs">
                    No active incident clusters detected.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 6: USERS & VERIFICATION */}
          {activeTab === 'users' && (
            <div className="space-y-5">
              {/* VIDEO KYC POLICE REVIEW QUEUE */}
              <div className="sc-card rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap justify-between items-center gap-3">
                  <div>
                    <h2 className="text-lg font-bold sc-text flex items-center gap-2">
                      🎥 Police Video KYC Queue
                      {pendingKycCount > 0 && (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#CA2851] text-white">
                          {pendingKycCount} Pending Review
                        </span>
                      )}
                    </h2>
                    <p className="text-xs sc-muted">
                      Watch citizen video recordings, verify their ID &amp; spoken KYC code, and approve or reject verification
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={kycFilter}
                      onChange={(e) => setKycFilter(e.target.value)}
                      className="px-3 py-1.5 sc-input rounded-xl text-xs font-medium"
                    >
                      <option value="PENDING">Pending Video KYC</option>
                      <option value="APPROVED">Approved KYC</option>
                      <option value="REJECTED">Rejected KYC</option>
                      <option value="ALL">All Submissions</option>
                    </select>
                    <button
                      onClick={() => fetchTabData('users')}
                      className="px-3.5 py-1.5 sc-btn-soft rounded-xl text-xs font-semibold"
                    >
                      Refresh
                    </button>
                  </div>
                </div>

                {kycSubmissions.length === 0 ? (
                  <div className="p-6 text-center rounded-xl sc-card-soft text-xs sc-muted">
                    No {kycFilter === 'ALL' ? '' : kycFilter.toLowerCase()} Video KYC submissions right now.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                    {kycSubmissions.map((kyc) => (
                      <div key={kyc._id} className="sc-card-soft rounded-xl p-4 flex flex-col justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-bold text-sm sc-text">{kyc.fullName}</p>
                              <p className="text-[11px] sc-muted font-mono">{kyc.user?.email || 'Citizen'}</p>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                kyc.status === 'APPROVED'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : kyc.status === 'REJECTED'
                                  ? 'bg-rose-50 text-[#CA2851] border border-rose-200'
                                  : 'bg-[#FFE3B3]/75 text-amber-900 border border-[#FFB173]'
                              }`}
                            >
                              {kyc.status}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px]">
                            <div>
                              <span className="sc-muted">Phone: </span>
                              <span className="font-semibold sc-text">{kyc.phone}</span>
                            </div>
                            <div>
                              <span className="sc-muted">KYC Code: </span>
                              <span className="font-bold text-[#CA2851] font-mono">{kyc.verificationCode}</span>
                            </div>
                            <div>
                              <span className="sc-muted">ID: </span>
                              <span className="font-semibold sc-text">
                                {kyc.idType} ({kyc.idNumberMasked})
                              </span>
                            </div>
                            <div>
                              <span className="sc-muted">Area: </span>
                              <span className="font-semibold sc-text">{kyc.locality?.name || 'N/A'}</span>
                            </div>
                          </div>

                          <p className="text-[11px] sc-text-2 line-clamp-2">
                            <span className="sc-muted">Address: </span>
                            {kyc.address}
                          </p>
                          <p className="text-[10px] sc-muted">
                            Submitted: {new Date(kyc.createdAt).toLocaleString()} • Storage:{' '}
                            <span className="font-bold sc-text">{kyc.storageProvider || 'MONGODB'}</span>
                          </p>
                        </div>

                        <button
                          onClick={() => {
                            setSelectedKyc(kyc);
                            setKycReviewNotes(kyc.reviewNotes || '');
                          }}
                          className="w-full py-2 sc-marple-btn rounded-xl text-xs font-semibold"
                        >
                          🎥 Watch KYC Video &amp; Review
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap justify-between items-center gap-3">
                <div>
                  <h2 className="text-xl font-bold sc-text">Users, Citizen Verification &amp; Restrictions</h2>
                  <p className="text-xs sc-muted">
                    Approve verified citizens or restrict spam/abusive accounts
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={userVerificationFilter}
                    onChange={(e) => setUserVerificationFilter(e.target.value)}
                    className="px-3 py-1.5 sc-input rounded-xl text-xs"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="UNVERIFIED">Unverified</option>
                    <option value="PENDING">Pending Verification</option>
                    <option value="VERIFIED">Verified</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Search by name/email..."
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    className="px-3 py-1.5 sc-input rounded-xl text-xs"
                  />
                  <button
                    onClick={() => fetchTabData('users')}
                    className="px-3.5 py-1.5 sc-marple-btn rounded-xl text-xs font-semibold"
                  >
                    Search
                  </button>
                </div>
              </div>

              <div className="sc-card rounded-2xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sc-thead uppercase text-[10px]">
                    <tr>
                      <th className="p-3.5">User</th>
                      <th className="p-3.5">Role</th>
                      <th className="p-3.5">Verification</th>
                      <th className="p-3.5">Messaging</th>
                      <th className="p-3.5">Authority Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--sc-border)]">
                    {usersList.map((u) => {
                      const isRestricted =
                        u.messagingRestrictedUntil && new Date(u.messagingRestrictedUntil) > new Date();
                      const isVerified = u.verificationStatus === 'VERIFIED';

                      return (
                        <tr
                          key={u._id}
                          onClick={() => handleInspectUser(u._id)}
                          className="sc-row-hover cursor-pointer"
                        >
                          <td className="p-3.5">
                            <p className="font-bold sc-text hover:text-[#CA2851] transition">
                              {u.fullName || u.name}
                            </p>
                            <p className="text-[10px] sc-muted font-mono">{u.email}</p>
                            <p className="text-[10px] text-[#CA2851] font-semibold mt-0.5">
                              {u.latestKycId ? `🪪 ${u.latestKycId.idType} • Tap to view KYC details` : 'Tap for profile details'}
                            </p>
                          </td>
                          <td className="p-3.5">
                            <span className="font-mono text-[10px] px-2.5 py-0.5 rounded-full sc-card-soft sc-text-2 font-semibold">
                              {u.role}
                            </span>
                          </td>
                          <td className="p-3.5">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                isVerified
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-[#FFE3B3]/70 text-amber-900 border border-[#FFB173]'
                              }`}
                            >
                              {u.verificationStatus || 'UNVERIFIED'}
                            </span>
                          </td>
                          <td className="p-3.5">
                            {isRestricted ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-[#CA2851] border border-[#FF6766]">
                                Restricted until {new Date(u.messagingRestrictedUntil).toLocaleTimeString()}
                              </span>
                            ) : (
                              <span className="text-emerald-700 font-semibold text-[10px]">Active</span>
                            )}
                          </td>
                          <td className="p-3.5">
                            <div className="flex flex-wrap gap-1.5" onClick={(e) => e.stopPropagation()}>
                              <button
                                onClick={() => handleInspectUser(u._id)}
                                className="px-2.5 py-1 sc-btn-soft rounded-lg text-[10px] font-semibold"
                              >
                                👤 Details &amp; KYC
                              </button>
                              {u.latestKycId && (
                                <button
                                  onClick={async () => {
                                    try {
                                      const res = await api.getKycSubmissions({ status: 'ALL', limit: 100 });
                                      const match = (res?.submissions || []).find(
                                        (k) => String(k._id) === String(u.latestKycId?._id || u.latestKycId)
                                      );
                                      if (match) {
                                        setSelectedKyc(match);
                                        setKycReviewNotes(match.reviewNotes || '');
                                      } else {
                                        setError('KYC recording could not be loaded.');
                                      }
                                    } catch (e) {
                                      setError(e?.message || 'Failed to load KYC video');
                                    }
                                  }}
                                  className="px-2.5 py-1 sc-marple-btn rounded-lg text-[10px] font-semibold"
                                >
                                  🎥 KYC Video
                                </button>
                              )}

                              {isVerified ? (
                                <button
                                  onClick={() => handleToggleUserVerification(u, 'UNVERIFIED')}
                                  className="px-2.5 py-1 sc-btn-soft rounded-lg text-[10px] font-semibold"
                                >
                                  Revoke Verify
                                </button>
                              ) : (
                                <button
                                  onClick={() => handleToggleUserVerification(u, 'VERIFIED')}
                                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 rounded-lg text-[10px] text-white font-semibold"
                                >
                                  ✓ Verify Citizen
                                </button>
                              )}

                              {isRestricted ? (
                                <button
                                  onClick={() => handleLiftRestriction(u)}
                                  className="px-2.5 py-1 sc-marple-btn rounded-lg text-[10px] font-semibold"
                                >
                                  Lift Restriction
                                </button>
                              ) : (
                                <button
                                  onClick={() => setSelectedUserToRestrict(u)}
                                  className="px-2.5 py-1 bg-[#FFE3B3]/75 hover:bg-[#FFB173]/60 border border-[#FFB173] rounded-lg text-[10px] text-[#9E1B3D] font-bold"
                                >
                                  Restrict
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {usersList.length === 0 && (
                      <tr>
                        <td colSpan="5" className="p-6 text-center sc-muted">
                          No users match this query.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {selectedKyc && (
                <div className="fixed inset-0 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4 z-50">
                  <div className="sc-card rounded-2xl p-6 max-w-3xl w-full max-h-[92vh] overflow-y-auto space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-bold sc-text">
                          🎥 Police Video KYC Inspection — {selectedKyc.fullName}
                        </h3>
                        <p className="text-xs sc-muted">
                          Verify citizen face, ID proof, residential details, and spoken challenge code before approving
                        </p>
                      </div>
                      <button
                        onClick={() => setSelectedKyc(null)}
                        className="px-2.5 py-1 sc-btn-soft rounded-lg text-xs font-bold"
                      >
                        ✕
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Left: Embedded Video Player + Uploaded Aadhaar/ID Photo */}
                      <div className="space-y-3">
                        <div className="rounded-xl overflow-hidden bg-black border border-[var(--sc-border)] flex flex-col items-center justify-center min-h-[220px]">
                          <video
                            key={selectedKyc._id}
                            controls
                            autoPlay
                            playsInline
                            className="w-full max-h-[260px] object-contain bg-black"
                            src={api.getKycVideoUrl(selectedKyc)}
                          />
                        </div>

                        <div className="sc-card-soft rounded-xl p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold sc-text">
                              🪪 Uploaded {selectedKyc.idType || 'ID'} Document Photo
                            </span>
                            <a
                              href={api.getKycDocumentUrl(selectedKyc)}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[11px] font-bold text-[#CA2851] hover:underline"
                            >
                              Full View ↗
                            </a>
                          </div>
                          <img
                            src={api.getKycDocumentUrl(selectedKyc)}
                            alt="Uploaded KYC ID Document"
                            className="w-full max-h-[190px] object-contain rounded-lg bg-white border border-[var(--sc-border)]"
                          />
                          <p className="text-[10px] sc-muted">
                            Media Storage: <span className="font-bold sc-text">{selectedKyc.storageProvider || 'MONGODB'}</span>
                          </p>
                        </div>
                      </div>

                      {/* Right: Citizen Submitted Details */}
                      <div className="space-y-3">
                        <div className="p-3.5 rounded-xl bg-[#FFE3B3]/45 border border-[#FFB173]">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-[#9E1B3D]">
                            Expected Spoken Challenge Code in Video
                          </p>
                          <p className="text-2xl font-black font-mono tracking-widest text-[#CA2851] mt-1">
                            {selectedKyc.verificationCode}
                          </p>
                        </div>

                        <div className="sc-card-soft rounded-xl p-3.5 space-y-2 text-xs">
                          <div className="flex justify-between">
                            <span className="sc-muted">Full Name:</span>
                            <span className="font-bold sc-text">{selectedKyc.fullName}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="sc-muted">Email:</span>
                            <span className="font-mono sc-text">{selectedKyc.user?.email || 'N/A'}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="sc-muted">Phone:</span>
                            <span className="font-bold sc-text">{selectedKyc.phone}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="sc-muted">ID Proof:</span>
                            <span className="font-bold sc-text">
                              {selectedKyc.idType} • {selectedKyc.idNumberMasked}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="sc-muted">Locality:</span>
                            <span className="font-bold sc-text">{selectedKyc.locality?.name || 'N/A'}</span>
                          </div>
                          <div className="pt-1 border-t border-[var(--sc-border)]">
                            <span className="sc-muted block mb-0.5">Address:</span>
                            <span className="font-semibold sc-text">{selectedKyc.address}</span>
                          </div>
                        </div>

                        <div>
                          <label className="text-xs font-semibold sc-text-2 block mb-1">
                            Police Inspection Notes / Rejection Reason
                          </label>
                          <textarea
                            rows={2}
                            value={kycReviewNotes}
                            onChange={(e) => setKycReviewNotes(e.target.value)}
                            placeholder="e.g. Face & Aadhaar matched spoken code SC-XXXX (required if rejecting)"
                            className="w-full px-3 py-2 sc-input rounded-xl text-xs"
                          />
                        </div>

                        <div className="flex flex-wrap justify-end gap-2 pt-1">
                          <button
                            disabled={submittingKycReview}
                            onClick={() => handleReviewKyc('REJECTED')}
                            className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-50 text-[#CA2851] border border-[#FF6766] hover:bg-rose-100 disabled:opacity-50"
                          >
                            ✕ Reject KYC
                          </button>
                          <button
                            disabled={submittingKycReview}
                            onClick={() => handleReviewKyc('APPROVED')}
                            className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50"
                          >
                            ✓ Approve &amp; Verify Citizen
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {loadingUserDetails && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
                  <div className="sc-card rounded-2xl px-6 py-5 text-xs font-semibold sc-text">
                    Loading citizen details &amp; recorded KYC...
                  </div>
                </div>
              )}

              {selectedUserDetails && (
                <div className="fixed inset-0 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50">
                  <div className="sc-card rounded-2xl p-5 sm:p-6 max-w-4xl w-full max-h-[92vh] overflow-y-auto space-y-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base sm:text-lg font-bold sc-text flex flex-wrap items-center gap-2">
                          👤 {selectedUserDetails.user?.fullName || 'Citizen Profile'}
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              selectedUserDetails.user?.verificationStatus === 'VERIFIED'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-[#FFE3B3]/75 text-amber-900 border border-[#FFB173]'
                            }`}
                          >
                            {selectedUserDetails.user?.verificationStatus || 'UNVERIFIED'}
                          </span>
                        </h3>
                        <p className="text-xs sc-muted">
                          {selectedUserDetails.user?.email} • Role: {selectedUserDetails.user?.role}
                        </p>
                      </div>
                      <button
                        onClick={() => setSelectedUserDetails(null)}
                        className="px-2.5 py-1 sc-btn-soft rounded-lg text-xs font-bold"
                      >
                        ✕
                      </button>
                    </div>

                    {/* Account & Activity Summary */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                      <div className="sc-card-soft rounded-xl p-3">
                        <p className="text-[10px] sc-muted uppercase font-bold">Locality</p>
                        <p className="font-bold sc-text mt-0.5">
                          {selectedUserDetails.user?.locality?.name || 'Not assigned'}
                        </p>
                      </div>
                      <div className="sc-card-soft rounded-xl p-3">
                        <p className="text-[10px] sc-muted uppercase font-bold">KYC Status</p>
                        <p className="font-bold sc-text mt-0.5">
                          {selectedUserDetails.user?.kycStatus || 'NOT_SUBMITTED'}
                        </p>
                      </div>
                      <div className="sc-card-soft rounded-xl p-3">
                        <p className="text-[10px] sc-muted uppercase font-bold">Incident Reports</p>
                        <p className="font-bold sc-text mt-0.5">
                          {selectedUserDetails.activityStats?.reportsCount ?? 0}
                        </p>
                      </div>
                      <div className="sc-card-soft rounded-xl p-3">
                        <p className="text-[10px] sc-muted uppercase font-bold">SOS Alerts Triggered</p>
                        <p className="font-bold text-[#CA2851] mt-0.5">
                          {selectedUserDetails.activityStats?.sosCount ?? 0}
                        </p>
                      </div>
                    </div>

                    {/* Recorded KYC Details */}
                    {selectedUserDetails.latestKyc ? (
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-sm font-bold sc-text">
                            🎥 Recorded Video KYC &amp; Submitted Document Details
                          </h4>
                          <span className="text-[11px] sc-muted">
                            Submitted: {new Date(selectedUserDetails.latestKyc.createdAt).toLocaleString()}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="space-y-3">
                            <div className="rounded-xl overflow-hidden bg-black border border-[var(--sc-border)] flex items-center justify-center min-h-[210px]">
                              <video
                                key={selectedUserDetails.latestKyc._id}
                                controls
                                playsInline
                                className="w-full max-h-[250px] object-contain bg-black"
                                src={api.getKycVideoUrl(selectedUserDetails.latestKyc)}
                              />
                            </div>

                            <div className="sc-card-soft rounded-xl p-3 space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-bold sc-text">
                                  🪪 Uploaded {selectedUserDetails.latestKyc.idType} Photo
                                </span>
                                <a
                                  href={api.getKycDocumentUrl(selectedUserDetails.latestKyc)}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[11px] font-bold text-[#CA2851] hover:underline"
                                >
                                  Open Full Image ↗
                                </a>
                              </div>
                              <img
                                src={api.getKycDocumentUrl(selectedUserDetails.latestKyc)}
                                alt="Uploaded KYC ID"
                                className="w-full max-h-[180px] object-contain rounded-lg bg-white border border-[var(--sc-border)]"
                              />
                            </div>
                          </div>

                          <div className="space-y-3 text-xs">
                            <div className="p-3 rounded-xl bg-[#FFE3B3]/45 border border-[#FFB173]">
                              <p className="text-[10px] font-bold uppercase tracking-wider text-[#9E1B3D]">
                                Spoken KYC Challenge Code
                              </p>
                              <p className="text-xl font-black font-mono tracking-widest text-[#CA2851] mt-0.5">
                                {selectedUserDetails.latestKyc.verificationCode}
                              </p>
                            </div>

                            <div className="sc-card-soft rounded-xl p-3.5 space-y-2">
                              <div className="flex justify-between gap-2">
                                <span className="sc-muted">Full Legal Name:</span>
                                <span className="font-bold sc-text text-right">{selectedUserDetails.latestKyc.fullName}</span>
                              </div>
                              <div className="flex justify-between gap-2">
                                <span className="sc-muted">Mobile Number:</span>
                                <span className="font-bold sc-text">{selectedUserDetails.latestKyc.phone}</span>
                              </div>
                              <div className="flex justify-between gap-2">
                                <span className="sc-muted">ID Proof &amp; Number:</span>
                                <span className="font-bold sc-text">
                                  {selectedUserDetails.latestKyc.idType} • {selectedUserDetails.latestKyc.idNumberMasked}
                                </span>
                              </div>
                              <div className="flex justify-between gap-2">
                                <span className="sc-muted">KYC Locality:</span>
                                <span className="font-bold sc-text">
                                  {selectedUserDetails.latestKyc.locality?.name || 'N/A'}
                                </span>
                              </div>
                              <div className="flex justify-between gap-2">
                                <span className="sc-muted">Media Storage:</span>
                                <span className="font-bold sc-text">
                                  {selectedUserDetails.latestKyc.storageProvider || 'MONGODB'}
                                </span>
                              </div>
                              <div className="pt-1 border-t border-[var(--sc-border)]">
                                <span className="sc-muted block mb-0.5">Recorded Address:</span>
                                <span className="font-semibold sc-text">{selectedUserDetails.latestKyc.address}</span>
                              </div>
                              {selectedUserDetails.latestKyc.reviewNotes && (
                                <div className="pt-1 border-t border-[var(--sc-border)]">
                                  <span className="sc-muted block mb-0.5">
                                    Review Notes ({selectedUserDetails.latestKyc.status}):
                                  </span>
                                  <span className="font-semibold sc-text">
                                    {selectedUserDetails.latestKyc.reviewNotes}
                                  </span>
                                </div>
                              )}
                            </div>

                            <div className="flex flex-wrap justify-end gap-2">
                              <button
                                onClick={() => {
                                  const k = selectedUserDetails.latestKyc;
                                  setSelectedUserDetails(null);
                                  setSelectedKyc({ ...k, user: selectedUserDetails.user });
                                  setKycReviewNotes(k.reviewNotes || '');
                                }}
                                className="px-4 py-2 sc-marple-btn rounded-xl text-xs font-bold"
                              >
                                Approve / Reject This KYC →
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="sc-card-soft rounded-xl p-5 text-center text-xs sc-muted">
                        This citizen has not submitted a Video KYC recording or ID document yet.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {selectedUserToRestrict && (
                <div className="fixed inset-0 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 z-50">
                  <div className="sc-card rounded-2xl p-6 max-w-sm w-full space-y-4">
                    <h3 className="text-sm font-bold sc-text">
                      Restrict Messaging for {selectedUserToRestrict.fullName || selectedUserToRestrict.name}
                    </h3>
                    <div>
                      <label className="text-xs sc-muted">Duration (Minutes)</label>
                      <input
                        type="number"
                        value={restrictMinutes}
                        onChange={(e) => setRestrictMinutes(Number(e.target.value))}
                        className="w-full mt-1 px-3 py-2 sc-input rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-xs sc-muted">Reason</label>
                      <input
                        type="text"
                        value={restrictReason}
                        onChange={(e) => setRestrictReason(e.target.value)}
                        className="w-full mt-1 px-3 py-2 sc-input rounded-xl text-xs"
                      />
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        onClick={() => setSelectedUserToRestrict(null)}
                        className="px-3.5 py-1.5 sc-btn-soft text-xs rounded-xl font-semibold"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleRestrict}
                        className="px-3.5 py-1.5 sc-marple-btn text-xs rounded-xl font-semibold"
                      >
                        Confirm Restriction
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 7: SAFETY BULLETINS / NOTICES */}
          {activeTab === 'notices' && (
            <div className="space-y-5">
              <div>
                <h2 className="text-xl font-bold sc-text">Official Safety Bulletins</h2>
                <p className="text-xs sc-muted">
                  Publish public advisories directly to citizens&apos; Notification Bell and Safety Bulletins screen
                </p>
              </div>

              <form onSubmit={handlePublishNotice} className="sc-card rounded-2xl p-5 space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs sc-text-2 font-semibold block mb-1">Bulletin Title</label>
                    <input
                      type="text"
                      required
                      value={noticeForm.title}
                      onChange={(e) => setNoticeForm({ ...noticeForm, title: e.target.value })}
                      placeholder="e.g. Night Patrol Alert / Road Hazard Advisory"
                      className="w-full px-3.5 py-2 sc-input rounded-xl text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-xs sc-text-2 font-semibold block mb-1">Target Locality</label>
                    <select
                      required
                      value={noticeForm.locality}
                      onChange={(e) => setNoticeForm({ ...noticeForm, locality: e.target.value })}
                      className="w-full px-3.5 py-2 sc-input rounded-xl text-xs"
                    >
                      {localities.map((l) => (
                        <option key={l._id} value={l._id}>
                          {l.name} ({l.areaCode})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="text-xs sc-text-2 font-semibold block mb-1">Advisory Message</label>
                  <textarea
                    rows={3}
                    required
                    value={noticeForm.content}
                    onChange={(e) => setNoticeForm({ ...noticeForm, content: e.target.value })}
                    placeholder="Write official safety instructions for neighborhood residents..."
                    className="w-full px-3.5 py-2 sc-input rounded-xl text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 sc-marple-btn text-xs font-semibold rounded-xl"
                >
                  📢 Publish Safety Bulletin
                </button>
              </form>

              <div className="space-y-3">
                {notices.map((n) => (
                  <div key={n._id} className="sc-card rounded-2xl p-4">
                    <div className="flex justify-between items-center">
                      <h4 className="text-sm font-bold sc-text">{n.title}</h4>
                      <span className="text-[10px] sc-muted">
                        {n.locality?.name || 'Ward'} • {new Date(n.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-xs sc-text-2 mt-1.5">{n.content}</p>
                    <p className="text-[10px] text-[#CA2851] font-semibold mt-2">
                      Issued by {n.author?.fullName || 'Authority'} ({n.author?.role || 'STAFF'})
                    </p>
                  </div>
                ))}
                {notices.length === 0 && (
                  <div className="sc-card rounded-2xl p-6 text-center text-xs sc-muted">
                    No active safety bulletins posted yet.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 8: CHAT MODERATION */}
          {activeTab === 'chat_moderation' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-bold sc-text">Chat Moderation</h2>
                <p className="text-xs sc-muted">Review reported messages and remove spam or abuse</p>
              </div>

              <div className="sc-card rounded-2xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="sc-thead uppercase text-[10px]">
                    <tr>
                      <th className="p-3.5">Sender</th>
                      <th className="p-3.5">Content</th>
                      <th className="p-3.5">Spam Score</th>
                      <th className="p-3.5">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--sc-border)]">
                    {reportedMessages.map((m) => (
                      <tr key={m._id} className="sc-row-hover">
                        <td className="p-3.5">
                          <p className="font-bold sc-text">{m.sender?.fullName || m.senderName || 'Citizen'}</p>
                        </td>
                        <td className="p-3.5 sc-text-2 max-w-sm">{m.text || m.content}</td>
                        <td className="p-3.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              (m.spamScore || 0) > 0.7
                                ? 'bg-rose-50 text-[#CA2851] border border-[#FF6766]'
                                : 'bg-[#FFE3B3]/70 text-amber-900 border border-[#FFB173]'
                            }`}
                          >
                            {m.spamScore ? (m.spamScore * 100).toFixed(0) + '%' : 'Flagged'}
                          </span>
                        </td>
                        <td className="p-3.5">
                          <button
                            onClick={() => handleDeleteMessage(m._id)}
                            className="px-2.5 py-1 bg-[#CA2851] hover:opacity-90 rounded-lg text-[10px] text-white font-semibold"
                          >
                            Remove Message
                          </button>
                        </td>
                      </tr>
                    ))}
                    {reportedMessages.length === 0 && (
                      <tr>
                        <td colSpan="4" className="p-6 text-center sc-muted">
                          No reported or flagged chat messages.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 9: POLICE STATIONS */}
          {activeTab === 'police_stations' && (
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <div>
                  <h2 className="text-xl font-bold sc-text">Police Station Directory</h2>
                  <p className="text-xs sc-muted">
                    Verified police station pins plotted on the command map
                  </p>
                </div>
                <button
                  onClick={() => setShowAddStationModal(true)}
                  className="px-3.5 py-1.5 sc-marple-btn rounded-xl text-xs font-semibold"
                >
                  + Add Police Station
                </button>
              </div>

              <div className="sc-card rounded-2xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sc-thead uppercase text-[10px]">
                    <tr>
                      <th className="p-3.5">Station Name</th>
                      <th className="p-3.5">City / Code</th>
                      <th className="p-3.5">Address</th>
                      <th className="p-3.5">Phone</th>
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--sc-border)]">
                    {stations.map((st) => (
                      <tr key={st._id || st.stationId} className="sc-row-hover">
                        <td className="p-3.5 font-bold sc-text">{st.name}</td>
                        <td className="p-3.5 sc-muted">{st.localityCode} • {st.city}</td>
                        <td className="p-3.5 sc-text-2 max-w-xs truncate">{st.address}</td>
                        <td className="p-3.5 font-mono text-[#CA2851] font-semibold">{st.phone}</td>
                        <td className="p-3.5">
                          {st.isFlaggedOutdated ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FFE3B3]/75 text-amber-900 border border-[#FFB173]">
                              Flagged Outdated
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Verified
                            </span>
                          )}
                        </td>
                        <td className="p-3.5">
                          <button
                            onClick={() => setFlagModalStation(st)}
                            className="px-2.5 py-1 sc-btn-soft rounded-lg text-[10px] font-semibold"
                          >
                            {st.isFlaggedOutdated ? 'Unflag' : 'Flag Outdated'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {flagModalStation && (
                <div className="fixed inset-0 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 z-50">
                  <div className="sc-card rounded-2xl p-6 max-w-sm w-full space-y-4">
                    <h3 className="text-sm font-bold sc-text">
                      {flagModalStation.isFlaggedOutdated ? 'Clear Outdated Flag' : 'Flag Station Outdated'}
                    </h3>
                    <p className="text-xs sc-muted">{flagModalStation.name}</p>
                    <div>
                      <label className="text-xs sc-muted">Reason</label>
                      <input
                        type="text"
                        value={flagReason}
                        onChange={(e) => setFlagReason(e.target.value)}
                        className="w-full mt-1 px-3 py-2 sc-input rounded-xl text-xs"
                      />
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        onClick={() => setFlagModalStation(null)}
                        className="px-3.5 py-1.5 sc-btn-soft text-xs rounded-xl font-semibold"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleFlagStation}
                        className="px-3.5 py-1.5 bg-[#FFB173] hover:opacity-90 text-xs text-[#1A1115] rounded-xl font-bold"
                      >
                        Confirm
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {showAddStationModal && (
                <div className="fixed inset-0 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 z-50">
                  <div className="sc-card rounded-2xl p-6 max-w-md w-full space-y-4">
                    <h3 className="text-sm font-bold sc-text">Add Police Station</h3>
                    <form onSubmit={handleCreateStation} className="space-y-3">
                      <div>
                        <label className="text-xs sc-muted">Station Name</label>
                        <input
                          type="text"
                          required
                          value={newStation.name}
                          onChange={(e) => setNewStation({ ...newStation, name: e.target.value })}
                          className="w-full mt-1 px-3 py-2 sc-input rounded-xl text-xs"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-xs sc-muted">City</label>
                          <input
                            type="text"
                            required
                            value={newStation.city}
                            onChange={(e) => setNewStation({ ...newStation, city: e.target.value })}
                            className="w-full mt-1 px-3 py-2 sc-input rounded-xl text-xs"
                          />
                        </div>
                        <div>
                          <label className="text-xs sc-muted">Phone</label>
                          <input
                            type="text"
                            required
                            value={newStation.phone}
                            onChange={(e) => setNewStation({ ...newStation, phone: e.target.value })}
                            className="w-full mt-1 px-3 py-2 sc-input rounded-xl text-xs"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-xs sc-muted">Latitude</label>
                          <input
                            type="number"
                            step="any"
                            required
                            value={newStation.latitude}
                            onChange={(e) => setNewStation({ ...newStation, latitude: parseFloat(e.target.value) })}
                            className="w-full mt-1 px-3 py-2 sc-input rounded-xl text-xs"
                          />
                        </div>
                        <div>
                          <label className="text-xs sc-muted">Longitude</label>
                          <input
                            type="number"
                            step="any"
                            required
                            value={newStation.longitude}
                            onChange={(e) => setNewStation({ ...newStation, longitude: parseFloat(e.target.value) })}
                            className="w-full mt-1 px-3 py-2 sc-input rounded-xl text-xs"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="text-xs sc-muted">Address</label>
                        <input
                          type="text"
                          required
                          value={newStation.address}
                          onChange={(e) => setNewStation({ ...newStation, address: e.target.value })}
                          className="w-full mt-1 px-3 py-2 sc-input rounded-xl text-xs"
                        />
                      </div>
                      <div className="flex justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => setShowAddStationModal(false)}
                          className="px-3.5 py-1.5 sc-btn-soft text-xs rounded-xl font-semibold"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="px-4 py-1.5 sc-marple-btn text-xs rounded-xl font-semibold"
                        >
                          Save Station
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 10: AUDIT LOGS */}
          {activeTab === 'audit_logs' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-bold sc-text">Administrative Audit Trail</h2>
                <p className="text-xs sc-muted">Recorded SOS dispatches, report resolutions, and moderation actions</p>
              </div>

              <div className="sc-card rounded-2xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="sc-thead uppercase text-[10px]">
                    <tr>
                      <th className="p-3.5">Timestamp</th>
                      <th className="p-3.5">Action</th>
                      <th className="p-3.5">Actor</th>
                      <th className="p-3.5">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--sc-border)] font-mono text-[11px]">
                    {auditLogs.map((log) => (
                      <tr key={log._id} className="sc-row-hover">
                        <td className="p-3.5 sc-muted">{new Date(log.timestamp || log.createdAt).toLocaleString()}</td>
                        <td className="p-3.5 text-[#CA2851] font-bold">{log.action}</td>
                        <td className="p-3.5 sc-text-2">
                          {log.actor?.email || log.performedByEmail || 'System'}
                        </td>
                        <td className="p-3.5 sc-text font-sans">{formatAuditSummary(log)}</td>
                      </tr>
                    ))}
                    {auditLogs.length === 0 && (
                      <tr>
                        <td colSpan="4" className="p-6 text-center sc-muted font-sans">
                          No audit logs recorded yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
