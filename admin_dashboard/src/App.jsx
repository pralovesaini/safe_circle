import React, { useState, useEffect, useCallback } from 'react';
import { api, getApiBaseUrl, setApiBaseUrl } from './api';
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
  REPORTED: 'bg-slate-800 text-slate-200 border border-slate-700',
  COMMUNITY_VERIFIED: 'bg-blue-950 text-blue-300 border border-blue-700',
  UNDER_REVIEW: 'bg-amber-950 text-amber-300 border border-amber-700',
  RESOLVED: 'bg-emerald-950 text-emerald-300 border border-emerald-700',
  DISMISSED: 'bg-rose-950 text-rose-300 border border-rose-700'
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
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  // Server connection switcher
  const [apiTarget, setApiTarget] = useState(getApiBaseUrl());
  const [showApiInput, setShowApiInput] = useState(false);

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

  // Users state
  const [usersList, setUsersList] = useState([]);
  const [userSearch, setUserSearch] = useState('');
  const [userVerificationFilter, setUserVerificationFilter] = useState('ALL');
  const [selectedUserToRestrict, setSelectedUserToRestrict] = useState(null);
  const [restrictMinutes, setRestrictMinutes] = useState(60);
  const [restrictReason, setRestrictReason] = useState('Repeated inappropriate messages');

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
        const data = await api.getUsers(params);
        setUsersList(data?.users || []);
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
  }, [userSearch, userVerificationFilter]);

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
        if (convoRes) setConvoDetails(convoRes);
      } catch (e) {}
    };
    const timer = setInterval(pollLive, 4000);
    return () => clearInterval(timer);
  }, [user, activeTab, selectedSosConvo]);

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
      if (selectedSosConvo === sosId) openEmergencyConvo(sosId);
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const activeSosAlerts = sosAlerts.filter((a) =>
    ['ACTIVE', 'RESPONDER_ACKNOWLEDGED', 'ASSISTANCE_IN_PROGRESS'].includes(a.status)
  );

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
      <div className="min-h-screen bg-[#130B0E] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#1E1217] border border-rose-900/50 rounded-2xl p-8 shadow-2xl">
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-tr from-[#F46484] to-[#C81938] text-white font-extrabold text-2xl mb-4 shadow-lg shadow-rose-600/30">
              SC
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              SafeCircle Police & Command Console
            </h1>
            <p className="text-sm text-rose-200/70 mt-1">
              Live City SOS Map, Incident Resolution & Moderator Portal
            </p>
          </div>

          {error && (
            <div className="mb-4 p-3 bg-red-950/80 border border-red-800/80 rounded-lg text-xs text-red-200">
              {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-rose-200/80 uppercase tracking-wider mb-1">
                Official Police / Moderator Email
              </label>
              <input
                type="email"
                placeholder="police@safecircle.local"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                required
                className="w-full px-4 py-2.5 bg-[#170E12] border border-rose-900/50 rounded-lg text-sm text-white focus:outline-none focus:border-[#F46484]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-rose-200/80 uppercase tracking-wider mb-1">
                Password
              </label>
              <input
                type="password"
                placeholder="Enter password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                required
                className="w-full px-4 py-2.5 bg-[#170E12] border border-rose-900/50 rounded-lg text-sm text-white focus:outline-none focus:border-[#F46484]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 bg-gradient-to-r from-[#F46484] to-[#C81938] hover:opacity-95 text-white font-semibold rounded-lg text-sm shadow-md transition disabled:opacity-50"
            >
              {loading ? 'Authenticating (Render wakes ~45s if idle)...' : 'Sign In to Command Portal'}
            </button>
          </form>

          <div className="mt-6 pt-4 border-t border-rose-900/40 text-xs text-rose-200/70">
            <div className="flex items-center justify-between">
              <span className="truncate max-w-[240px]">API: {apiTarget}</span>
              <button
                type="button"
                onClick={() => setShowApiInput((p) => !p)}
                className="text-[#F46484] font-semibold hover:underline"
              >
                {showApiInput ? 'Close' : 'Switch Server'}
              </button>
            </div>
            {showApiInput && (
              <div className="mt-3 space-y-2">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setApiTarget(setApiBaseUrl('https://safe-circle-p590.onrender.com/api'))}
                    className="px-2 py-1 bg-[#29171E] border border-rose-800/40 rounded text-[11px] hover:border-[#F46484]"
                  >
                    Use Render Cloud
                  </button>
                  <button
                    type="button"
                    onClick={() => setApiTarget(setApiBaseUrl('/api'))}
                    className="px-2 py-1 bg-[#29171E] border border-rose-800/40 rounded text-[11px] hover:border-[#F46484]"
                  >
                    Use Local Proxy
                  </button>
                </div>
                <input
                  type="text"
                  value={apiTarget}
                  onChange={(e) => setApiTarget(e.target.value)}
                  onBlur={() => setApiTarget(setApiBaseUrl(apiTarget))}
                  placeholder="https://safe-circle-p590.onrender.com/api"
                  className="w-full px-3 py-1.5 bg-[#170E12] border border-rose-900/50 rounded text-xs text-white"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#130B0E] text-slate-100 flex flex-col font-sans">
      {/* Top Header */}
      <header className="bg-[#180E12] border-b border-rose-900/40 px-6 py-3 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-40">
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#F46484] to-[#C81938] flex items-center justify-center font-bold text-white shadow-md">
            SC
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight text-white flex items-center gap-2">
              SafeCircle Police & Moderator Command
              {activeSosAlerts.length > 0 && (
                <span className="text-[10px] uppercase font-extrabold bg-red-600 text-white px-2.5 py-0.5 rounded-full animate-pulse">
                  🚨 {activeSosAlerts.length} LIVE SOS
                </span>
              )}
            </h1>
            <p className="text-xs text-rose-200/65">
              Jurisdiction: <span className="text-slate-200 font-medium">{cityCenter?.name || 'All Jurisdictions'}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <div className="text-right">
            <p className="text-xs font-semibold text-slate-100">{user.fullName || user.email}</p>
            <p className="text-[10px] font-bold text-[#F46484] uppercase tracking-wider">{user.role}</p>
          </div>
          <button
            onClick={handleLogout}
            className="px-3 py-1.5 bg-[#29171E] hover:bg-[#381E28] text-xs text-slate-100 rounded-lg border border-rose-900/50 transition"
          >
            Sign Out
          </button>
        </div>
      </header>

      {/* Banners */}
      {successMsg && (
        <div className="bg-emerald-950 border-b border-emerald-800 text-emerald-300 px-6 py-2 text-xs flex justify-between items-center">
          <span>✓ {successMsg}</span>
          <button onClick={() => setSuccessMsg(null)} className="text-emerald-400 font-bold">×</button>
        </div>
      )}
      {error && (
        <div className="bg-red-950 border-b border-red-800 text-red-300 px-6 py-2 text-xs flex justify-between items-center">
          <span>⚠ {error}</span>
          <button onClick={() => setError(null)} className="text-red-400 font-bold">×</button>
        </div>
      )}

      {/* Main Body */}
      <div className="flex-1 flex overflow-hidden">
        <aside className="w-64 bg-[#180E12] border-r border-rose-900/40 p-3 space-y-1 overflow-y-auto shrink-0">
          <div className="px-3 py-2 text-[10px] font-bold text-rose-200/50 uppercase tracking-wider">
            Command Navigation
          </div>
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs font-medium text-left transition ${
                activeTab === tab.id
                  ? 'bg-gradient-to-r from-[#F46484] to-[#C81938] text-white shadow-sm'
                  : 'text-slate-300 hover:bg-[#29171E] hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <span>{tab.icon}</span>
                <span className="truncate">{tab.label}</span>
              </span>
              {tab.id === 'sos_monitoring' && activeSosAlerts.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-red-600 text-white animate-pulse">
                  {activeSosAlerts.length}
                </span>
              )}
            </button>
          ))}
        </aside>

        <main className="flex-1 overflow-y-auto p-6 bg-[#130B0E]">
          {/* TAB 1: LIVE CITY MAP & COMMAND DASHBOARD */}
          {activeTab === 'overview' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    🗺️ Live City SOS Command Map
                  </h2>
                  <p className="text-xs text-rose-200/65">
                    Monitoring {cityCenter?.name || 'all city areas'} — Active SOS alerts update every 5s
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
                      className="px-3 py-1.5 bg-[#1E1217] border border-rose-900/50 rounded-lg text-xs text-white"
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
                    className="px-3 py-1.5 bg-[#F46484] hover:opacity-90 text-white rounded-lg text-xs font-semibold"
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

                <div className="bg-[#1E1217] border border-rose-900/40 rounded-xl p-4 flex flex-col h-[460px]">
                  <div className="flex items-center justify-between pb-3 border-b border-rose-900/40">
                    <h3 className="text-sm font-bold text-white">🚨 Live SOS Feed</h3>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-red-950 text-red-400 border border-red-800">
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
                          className={`p-3 rounded-lg border space-y-2 transition ${
                            focusedSosId === s._id
                              ? 'bg-red-950/40 border-red-500'
                              : 'bg-[#170E12] border-rose-900/30'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-red-400">
                              🚨 {typeInfo.icon} {typeInfo.label}
                            </span>
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-600 text-white animate-pulse">
                              {s.status}
                            </span>
                          </div>

                          <div className="text-[11px] text-slate-300 space-y-0.5">
                            <p className="font-semibold text-white">
                              Citizen: {s.sender?.fullName || 'SafeCircle User'}
                            </p>
                            <p className="text-slate-400">
                              Area: {s.locality?.name || s.approximateLocation?.address || 'City Area'}
                            </p>
                            {coords && (
                              <p className="font-mono text-emerald-300 text-[10px]">
                                GPS: {coords.lat.toFixed(5)}°N, {coords.lon.toFixed(5)}°E
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {coords && (
                              <button
                                onClick={() => setFocusedSosId(s._id)}
                                className="px-2 py-1 bg-red-600 hover:bg-red-500 text-white rounded text-[11px] font-semibold"
                              >
                                📍 Locate
                              </button>
                            )}
                            <button
                              onClick={() => handleRespondToSos(s._id)}
                              className="px-2 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded text-[11px] font-semibold"
                            >
                              🚓 Dispatch
                            </button>
                            {navUrl && (
                              <a
                                href={navUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-[11px] font-semibold"
                              >
                                🗺️ Navigate
                              </a>
                            )}
                            <button
                              onClick={() => {
                                setActiveTab('emergency_convos');
                                openEmergencyConvo(s._id);
                              }}
                              className="px-2 py-1 bg-blue-600 hover:bg-blue-500 text-white rounded text-[11px] font-semibold"
                            >
                              💬 Communicate
                            </button>
                            <button
                              onClick={() => handleResolveSos(s._id)}
                              className="px-2 py-1 bg-slate-700 hover:bg-slate-600 text-white rounded text-[11px] font-semibold"
                            >
                              ✓ Close
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {activeSosAlerts.length === 0 && (
                      <div className="text-center py-16 text-slate-400 text-xs space-y-2">
                        <div className="text-3xl">🛡️</div>
                        <p className="font-semibold">No Active SOS Alerts</p>
                        <p>When any citizen presses SOS, live location & type appear immediately.</p>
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
                      className="text-left bg-[#1E1217] border border-rose-900/40 hover:border-red-600 rounded-xl p-4 transition"
                    >
                      <p className="text-xs text-slate-400 font-medium">Active SOS Alerts</p>
                      <p className="text-2xl font-bold text-red-400 mt-1">{activeSosAlerts.length}</p>
                      <p className="text-[10px] text-red-300 mt-1">Manage SOS queue ›</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('reports')}
                      className="text-left bg-[#1E1217] border border-rose-900/40 hover:border-[#F46484] rounded-xl p-4 transition"
                    >
                      <p className="text-xs text-slate-400 font-medium">Incident Reports</p>
                      <p className="text-2xl font-bold text-white mt-1">
                        {overviewData.counts?.reports || 0}
                        <span className="text-xs font-normal text-emerald-400 ml-2">
                          ({overviewData.counts?.resolvedReports || 0} resolved)
                        </span>
                      </p>
                      <p className="text-[10px] text-[#F46484] mt-1">Verify & Resolve reports ›</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('users')}
                      className="text-left bg-[#1E1217] border border-rose-900/40 hover:border-indigo-500 rounded-xl p-4 transition"
                    >
                      <p className="text-xs text-slate-400 font-medium">Citizens Registered</p>
                      <p className="text-2xl font-bold text-indigo-300 mt-1">{overviewData.counts?.users || 0}</p>
                      <p className="text-[10px] text-indigo-300 mt-1">Verify or restrict users ›</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('police_stations')}
                      className="text-left bg-[#1E1217] border border-rose-900/40 hover:border-emerald-500 rounded-xl p-4 transition"
                    >
                      <p className="text-xs text-slate-400 font-medium">Police Stations Mapped</p>
                      <p className="text-2xl font-bold text-emerald-400 mt-1">{stations.length}</p>
                      <p className="text-[10px] text-emerald-300 mt-1">Manage directory ›</p>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="bg-[#1E1217] border border-rose-900/40 rounded-xl p-5">
                      <div className="flex items-center justify-between mb-3">
                        <h3 className="text-sm font-semibold text-slate-100">Recent Incident Reports</h3>
                        <button onClick={() => setActiveTab('reports')} className="text-xs text-[#F46484] hover:underline">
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
                              className="w-full text-left p-3 bg-[#29171E] hover:border-[#F46484] rounded-lg border border-rose-900/40 flex justify-between items-center transition"
                            >
                              <div className="min-w-0 pr-3">
                                <span className="text-xs font-semibold text-white">{r.category}</span>
                                <p className="text-[11px] text-slate-300 truncate">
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
                          <p className="text-xs text-slate-500">No recent reports found.</p>
                        )}
                      </div>
                    </div>

                    <div className="bg-[#1E1217] border border-rose-900/40 rounded-xl p-5">
                      <h3 className="text-sm font-semibold text-slate-100 mb-3">Recent Command Audit Trail</h3>
                      <div className="space-y-2">
                        {overviewData.recentAudits?.length > 0 ? (
                          overviewData.recentAudits.map((a) => (
                            <div key={a._id} className="p-3 bg-[#29171E] rounded-lg border border-rose-900/40 text-xs">
                              <div className="flex justify-between items-center text-slate-400 text-[10px]">
                                <span className="font-mono text-[#F46484]">{a.action}</span>
                                <span>{new Date(a.timestamp || a.createdAt).toLocaleString()}</span>
                              </div>
                              <p className="text-slate-200 mt-1 font-medium">{formatAuditSummary(a)}</p>
                            </div>
                          ))
                        ) : (
                          <p className="text-xs text-slate-500">No recent audit entries.</p>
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
                    <h2 className="text-xl font-bold text-white">SOS Emergency Map & Dispatch Log</h2>
                    <p className="text-xs text-slate-400">
                      Acknowledge, message, navigate to, and resolve active SOS alerts
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setSosMapFilter('ACTIVE')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                        sosMapFilter === 'ACTIVE' ? 'bg-red-600 text-white' : 'bg-[#29171E] text-slate-300'
                      }`}
                    >
                      🚨 Active ({activeSosAlerts.length})
                    </button>
                    <button
                      onClick={() => setSosMapFilter('ALL')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                        sosMapFilter === 'ALL' ? 'bg-[#F46484] text-white' : 'bg-[#29171E] text-slate-300'
                      }`}
                    >
                      All History ({sosAlerts.length})
                    </button>
                    <button
                      onClick={() => fetchTabData('sos_monitoring')}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#29171E] hover:bg-[#381E28] text-slate-200"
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
                        className={`bg-[#1E1217] border rounded-xl p-5 space-y-3 transition ${
                          focusedSosId === s._id ? 'border-red-500 ring-1 ring-red-500' : 'border-rose-900/40'
                        }`}
                      >
                        <div className="flex justify-between items-center">
                          <span className="text-xs font-bold text-red-400 uppercase tracking-wide">
                            🚨 SOS • {typeInfo.icon} {typeInfo.label}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              isActive
                                ? 'bg-red-950 text-red-400 border border-red-800 animate-pulse'
                                : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {s.status}
                          </span>
                        </div>

                        <div className="text-xs space-y-1">
                          <p className="text-white font-semibold">
                            Citizen: {s.sender?.fullName || 'SafeCircle User'}{' '}
                            <span className="text-slate-400 font-normal">({s.sender?.email || 'No email'})</span>
                          </p>
                          <p className="text-slate-400">
                            Locality: <span className="text-white font-medium">{s.locality?.name || s.approximateLocation?.address || 'City Area'}</span>
                          </p>
                          <p className="text-slate-400">
                            {coords?.isPrecise ? 'Exact GPS' : 'Approx Location'}:{' '}
                            <span className="text-emerald-300 font-mono">
                              {coords ? `${coords.lat.toFixed(5)}°N, ${coords.lon.toFixed(5)}°E` : 'Unavailable'}
                            </span>
                          </p>
                          <p className="text-slate-400">
                            Responders Assigned: <span className="text-emerald-400 font-bold">{s.responders?.length || 0}</span>
                          </p>
                        </div>

                        <div className="pt-2 border-t border-rose-900/40 flex flex-wrap justify-between items-center gap-2">
                          <span className="text-[10px] text-slate-500 font-mono">
                            {new Date(s.createdAt).toLocaleString()}
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {coords && (
                              <button
                                onClick={() => setFocusedSosId(s._id)}
                                className="px-2.5 py-1 bg-red-600 hover:bg-red-500 rounded text-xs text-white font-medium"
                              >
                                📍 Locate
                              </button>
                            )}
                            {isActive && (
                              <button
                                onClick={() => handleRespondToSos(s._id)}
                                className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 rounded text-xs text-white font-medium"
                              >
                                🚓 Acknowledge
                              </button>
                            )}
                            {navUrl && (
                              <a
                                href={navUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 rounded text-xs text-white font-medium"
                              >
                                🗺️ Directions
                              </a>
                            )}
                            <button
                              onClick={() => {
                                setActiveTab('emergency_convos');
                                openEmergencyConvo(s._id);
                              }}
                              className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 rounded text-xs text-white font-medium"
                            >
                              💬 Thread →
                            </button>
                            {isActive && (
                              <button
                                onClick={() => handleResolveSos(s._id)}
                                className="px-2.5 py-1 bg-slate-700 hover:bg-slate-600 rounded text-xs text-white font-medium"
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
                    <div className="col-span-2 p-8 text-center bg-[#1E1217] border border-rose-900/40 rounded-xl text-slate-500 text-xs">
                      No SOS emergency alerts match this filter.
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* TAB 3: EMERGENCY CONVERSATIONS (WITH LIVE RESPONDER REPLY) */}
          {activeTab === 'emergency_convos' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-bold text-white">Emergency SOS Threads</h2>
                <p className="text-xs text-slate-400">
                  Live emergency responder-citizen command communication
                </p>
              </div>

              {selectedSosConvo && convoDetails ? (
                <div className="bg-[#1E1217] border border-rose-900/40 rounded-xl p-6 space-y-4">
                  <div className="flex flex-wrap justify-between items-center gap-3 pb-4 border-b border-rose-900/40">
                    <div>
                      <h3 className="text-sm font-bold text-white">
                        SOS #{selectedSosConvo.slice(-6)} • {formatSosTypeLabel(convoDetails.alert?.emergencyType).label}
                      </h3>
                      <p className="text-xs text-slate-400">
                        Status: <span className="text-red-400 font-semibold">{convoDetails.alert?.status}</span> • Responders:{' '}
                        {convoDetails.alert?.responders?.length || 0}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {['ACTIVE', 'RESPONDER_ACKNOWLEDGED', 'ASSISTANCE_IN_PROGRESS'].includes(convoDetails.alert?.status) && (
                        <>
                          <button
                            onClick={() => handleRespondToSos(selectedSosConvo)}
                            className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-xs text-white rounded font-semibold"
                          >
                            🚓 Acknowledge / Dispatch
                          </button>
                          <button
                            onClick={() => handleResolveSos(selectedSosConvo)}
                            className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-xs text-white rounded font-semibold"
                          >
                            ✓ Close SOS
                          </button>
                        </>
                      )}
                      <button
                        onClick={() => setSelectedSosConvo(null)}
                        className="px-3 py-1.5 bg-[#29171E] text-xs text-slate-300 rounded"
                      >
                        Back
                      </button>
                    </div>
                  </div>

                  <div className="h-80 overflow-y-auto space-y-3 p-4 bg-[#130B0E] rounded-lg border border-rose-900/30 flex flex-col">
                    {convoDetails.messages?.length > 0 ? (
                      convoDetails.messages.map((m) => {
                        const isAuthority = ['POLICE_ADMIN', 'MODERATOR'].includes(m.sender?.role) || m.isStaff;
                        return (
                          <div
                            key={m._id}
                            className={`max-w-[82%] p-3 rounded-2xl text-xs ${
                              isAuthority
                                ? 'self-end bg-gradient-to-r from-[#F46484]/25 to-[#C81938]/25 border border-[#F46484]/50'
                                : 'self-start bg-[#1E1217] border border-rose-900/40'
                            }`}
                          >
                            <div className="flex justify-between gap-4 text-[10px] text-slate-400 mb-1">
                              <span className={`font-bold ${isAuthority ? 'text-[#F46484]' : 'text-emerald-300'}`}>
                                {m.sender?.fullName || 'Responder'} ({m.sender?.role || 'CITIZEN'})
                              </span>
                              <span>{new Date(m.createdAt).toLocaleTimeString()}</span>
                            </div>
                            <p className="text-slate-100 leading-relaxed">{m.text || m.content || m.message}</p>
                          </div>
                        );
                      })
                    ) : (
                      <p className="text-xs text-slate-500 text-center py-8">
                        No messages sent in this emergency thread yet.
                      </p>
                    )}
                  </div>

                  {['CLOSED', 'CANCELLED'].includes(convoDetails.alert?.status) ? (
                    <div className="p-3 bg-[#130B0E] border border-rose-900/30 rounded-lg text-xs text-slate-400 text-center">
                      This SOS emergency is {convoDetails.alert?.status} — messaging is closed.
                    </div>
                  ) : (
                    <form onSubmit={handleSendSosReply} className="flex gap-2">
                      <input
                        type="text"
                        value={sosReplyInput}
                        onChange={(e) => setSosReplyInput(e.target.value)}
                        placeholder="Send police dispatch update / communicate with citizen..."
                        className="flex-1 px-4 py-2.5 bg-[#130B0E] border border-rose-900/40 rounded-lg text-xs text-white focus:outline-none focus:border-[#F46484]"
                      />
                      <button
                        type="submit"
                        disabled={sendingSosReply || !sosReplyInput.trim()}
                        className="px-5 py-2.5 bg-gradient-to-r from-[#F46484] to-[#C81938] text-white text-xs font-semibold rounded-lg disabled:opacity-50"
                      >
                        {sendingSosReply ? 'Sending...' : 'Send Reply ➤'}
                      </button>
                    </form>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {sosAlerts.map((s) => (
                    <button
                      key={s._id}
                      onClick={() => openEmergencyConvo(s._id)}
                      className="text-left p-4 bg-[#1E1217] border border-rose-900/40 hover:border-[#F46484] rounded-xl transition"
                    >
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-bold text-red-400">
                          🚨 {formatSosTypeLabel(s.emergencyType).label}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-[#29171E] text-slate-300">{s.status}</span>
                      </div>
                      <p className="text-xs text-white mt-1">{s.sender?.fullName || 'Citizen'}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {s.locality?.name || 'City Area'} • {new Date(s.createdAt).toLocaleString()}
                      </p>
                    </button>
                  ))}
                  {sosAlerts.length === 0 && (
                    <div className="col-span-2 bg-[#1E1217] border border-rose-900/40 rounded-xl p-6 text-center text-slate-400 text-xs">
                      No SOS emergency threads available yet.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: INCIDENT REPORTS & POLICE/MODERATOR ACTIONS */}
          {activeTab === 'reports' && (
            <div className="space-y-4">
              <div className="flex flex-wrap justify-between items-center gap-3">
                <div>
                  <h2 className="text-xl font-bold text-white">Citizen Incident Reports & Action Console</h2>
                  <p className="text-xs text-slate-400">
                    Verify reports once, start investigation, or resolve problems — actions immediately sync to the Citizen Mobile App
                  </p>
                </div>
                <button
                  onClick={() => fetchTabData('reports')}
                  className="px-3 py-1.5 bg-[#29171E] rounded-lg text-xs hover:bg-[#381E28]"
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
                          ? 'bg-[#F46484] text-white'
                          : 'bg-[#1E1217] text-slate-300 border border-rose-900/40'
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
                  className="px-3 py-1.5 bg-[#1E1217] border border-rose-900/40 rounded-lg text-xs text-white w-64"
                />
              </div>

              <div className="bg-[#1E1217] border border-rose-900/40 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#29171E] text-rose-200/70 uppercase text-[10px] tracking-wider border-b border-rose-900/40">
                    <tr>
                      <th className="p-3">Category & Locality</th>
                      <th className="p-3">Incident Description</th>
                      <th className="p-3">Severity</th>
                      <th className="p-3">Status & Verifications</th>
                      <th className="p-3">Authority Action / Notes</th>
                      <th className="p-3">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rose-900/30">
                    {filteredReports.map((r) => {
                      const isAlreadyVerified = ['COMMUNITY_VERIFIED', 'UNDER_REVIEW', 'RESOLVED'].includes(
                        r.reportStatus
                      );
                      const isResolved = r.reportStatus === 'RESOLVED';

                      return (
                        <tr key={r._id} className="hover:bg-[#29171E]/60">
                          <td className="p-3 align-top">
                            <p className="font-semibold text-white">{r.category}</p>
                            <p className="text-[11px] text-rose-200/70">{r.locality?.name || 'N/A'}</p>
                            <p className="text-[10px] text-slate-500 mt-0.5">
                              {new Date(r.createdAt).toLocaleDateString()}
                            </p>
                          </td>
                          <td className="p-3 align-top text-slate-200 max-w-xs">
                            <p className="line-clamp-2">{r.sanitizedDescription || r.description}</p>
                            {r.latitude != null && r.longitude != null && (
                              <a
                                href={`https://www.google.com/maps?q=${r.latitude},${r.longitude}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-block text-[10px] text-emerald-400 hover:underline mt-1"
                              >
                                📍 View Coords ›
                              </a>
                            )}
                          </td>
                          <td className="p-3 align-top">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                r.severity === 'CRITICAL'
                                  ? 'bg-red-950 text-red-400 border border-red-800'
                                  : r.severity === 'HIGH'
                                  ? 'bg-orange-950 text-orange-400 border border-orange-800'
                                  : 'bg-[#29171E] text-slate-300'
                              }`}
                            >
                              {r.severity || 'MEDIUM'}
                            </span>
                          </td>
                          <td className="p-3 align-top space-y-1">
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                                REPORT_STATUS_STYLES[r.reportStatus] || REPORT_STATUS_STYLES.REPORTED
                              }`}
                            >
                              {(r.reportStatus || r.status || 'REPORTED').replace(/_/g, ' ')}
                            </span>
                            <p className="text-[10px] text-slate-400">
                              ✓ {(r.verifiedBy?.length || r.verificationCount || 0)} verification(s)
                            </p>
                          </td>
                          <td className="p-3 align-top max-w-xs">
                            {r.actionTaken ? (
                              <div>
                                <p className="text-[11px] font-semibold text-emerald-300">{r.actionTaken}</p>
                                {r.resolutionNotes && (
                                  <p className="text-[10px] text-slate-400 mt-0.5">{r.resolutionNotes}</p>
                                )}
                                {r.reviewedBy?.fullName && (
                                  <p className="text-[10px] text-rose-300/70 mt-0.5">
                                    By {r.reviewedBy.fullName} ({r.reviewedBy.role})
                                  </p>
                                )}
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-500 italic">Pending review</span>
                            )}
                          </td>
                          <td className="p-3 align-top">
                            <div className="flex flex-wrap gap-1.5">
                              {isAlreadyVerified ? (
                                <span className="px-2 py-1 rounded text-[10px] font-bold bg-emerald-950/60 text-emerald-400 border border-emerald-800/50 cursor-default">
                                  ✓ Verified
                                </span>
                              ) : (
                                <button
                                  onClick={() => handleQuickVerifyReport(r)}
                                  className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 text-white rounded text-[10px] font-semibold"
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
                                className="px-2.5 py-1 bg-gradient-to-r from-[#F46484] to-[#C81938] hover:opacity-90 text-white rounded text-[10px] font-semibold"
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
                        <td colSpan="6" className="p-6 text-center text-slate-500">
                          No reports match this filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {actionModalReport && (
                <div className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50">
                  <div className="bg-[#1E1217] border border-rose-800/60 rounded-2xl p-6 max-w-lg w-full space-y-4">
                    <div className="flex justify-between items-start">
                      <div>
                        <h3 className="text-base font-bold text-white">
                          Take Authority Action / Resolve Problem
                        </h3>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {actionModalReport.category} • {actionModalReport.locality?.name || 'Locality'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActionModalReport(null)}
                        className="text-slate-400 hover:text-white text-lg font-bold"
                      >
                        ×
                      </button>
                    </div>

                    <div className="p-3 bg-[#130B0E] rounded-lg border border-rose-900/40 text-xs text-slate-300">
                      {actionModalReport.sanitizedDescription || actionModalReport.description}
                    </div>

                    <form onSubmit={handleSubmitReportAction} className="space-y-3">
                      <div>
                        <label className="text-xs font-semibold text-rose-200/80 block mb-1">
                          New Report Status (visible on Citizen Mobile App)
                        </label>
                        <select
                          value={actionStatus}
                          onChange={(e) => {
                            const val = e.target.value;
                            setActionStatus(val);
                            setActionTakenText(QUICK_ACTION_PRESETS[val] || '');
                          }}
                          className="w-full px-3 py-2 bg-[#130B0E] border border-rose-900/50 rounded-lg text-xs text-white"
                        >
                          <option value="COMMUNITY_VERIFIED">VERIFIED (Confirmed Report)</option>
                          <option value="UNDER_REVIEW">UNDER REVIEW (Police / Team Inspecting)</option>
                          <option value="RESOLVED">RESOLVED (Problem Solved / Hazard Cleared)</option>
                          <option value="DISMISSED">DISMISSED (Closed / No Hazard)</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-xs font-semibold text-rose-200/80 block mb-1">
                          Official Action Taken (headline shown on Mobile App)
                        </label>
                        <input
                          type="text"
                          required
                          value={actionTakenText}
                          onChange={(e) => setActionTakenText(e.target.value)}
                          placeholder="e.g. Patrol unit dispatched & broken streetlight repaired"
                          className="w-full px-3 py-2 bg-[#130B0E] border border-rose-900/50 rounded-lg text-xs text-white"
                        />
                      </div>

                      <div>
                        <label className="text-xs font-semibold text-rose-200/80 block mb-1">
                          Detailed Resolution Notes (optional)
                        </label>
                        <textarea
                          rows={3}
                          value={actionNotesText}
                          onChange={(e) => setActionNotesText(e.target.value)}
                          placeholder="Enter resolution summary or citizen instructions..."
                          className="w-full px-3 py-2 bg-[#130B0E] border border-rose-900/50 rounded-lg text-xs text-white"
                        />
                      </div>

                      <div className="flex justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => setActionModalReport(null)}
                          className="px-4 py-2 bg-[#29171E] text-xs text-slate-300 rounded-lg"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={submittingReportAction}
                          className="px-4 py-2 bg-gradient-to-r from-[#F46484] to-[#C81938] text-xs text-white rounded-lg font-semibold disabled:opacity-50"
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
                  <h2 className="text-xl font-bold text-white">Incident Hotspot Clusters</h2>
                  <p className="text-xs text-slate-400">
                    Manage overlapping incident hotspots and mark them Investigating or Resolved
                  </p>
                </div>
                <button
                  onClick={() => fetchTabData('clusters')}
                  className="px-3 py-1.5 bg-[#29171E] rounded-lg text-xs hover:bg-[#381E28]"
                >
                  Refresh
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {clusters.map((c) => {
                  const st = c.clusterStatus || c.status || 'ACTIVE';
                  return (
                    <div key={c._id} className="bg-[#1E1217] border border-rose-900/40 rounded-xl p-4 space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-bold text-white uppercase">{c.title || c.category || 'Incident Cluster'}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-indigo-950 text-indigo-300 border border-indigo-800">
                          {st}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">
                        Locality: <span className="text-slate-200">{c.locality?.name || c.localityCode || 'Area'}</span>
                      </p>
                      <p className="text-xs text-slate-400">
                        Report Count: <span className="text-slate-200 font-semibold">{c.reportCount || c.reports?.length || 1}</span>
                      </p>
                      <div className="flex flex-wrap gap-2 pt-2 border-t border-rose-900/30">
                        {st !== 'INVESTIGATING' && st !== 'RESOLVED' && (
                          <button
                            onClick={() => handleClusterStatusUpdate(c._id, 'INVESTIGATING')}
                            className="px-2.5 py-1 bg-amber-700 hover:bg-amber-600 text-white rounded text-[11px] font-semibold"
                          >
                            Start Investigation
                          </button>
                        )}
                        {st !== 'RESOLVED' && (
                          <button
                            onClick={() => handleClusterStatusUpdate(c._id, 'RESOLVED')}
                            className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-600 text-white rounded text-[11px] font-semibold"
                          >
                            ✓ Mark Resolved
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {clusters.length === 0 && (
                  <div className="col-span-2 p-8 text-center bg-[#1E1217] border border-rose-900/40 rounded-xl text-slate-500 text-xs">
                    No active incident clusters detected.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 6: USERS & VERIFICATION */}
          {activeTab === 'users' && (
            <div className="space-y-4">
              <div className="flex flex-wrap justify-between items-center gap-3">
                <div>
                  <h2 className="text-xl font-bold text-white">Users, Citizen Verification & Restrictions</h2>
                  <p className="text-xs text-slate-400">
                    Approve verified citizens or restrict spam/abusive accounts
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={userVerificationFilter}
                    onChange={(e) => setUserVerificationFilter(e.target.value)}
                    className="px-3 py-1.5 bg-[#1E1217] border border-rose-900/40 rounded-lg text-xs text-white"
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
                    className="px-3 py-1.5 bg-[#1E1217] border border-rose-900/40 rounded-lg text-xs text-white"
                  />
                  <button
                    onClick={() => fetchTabData('users')}
                    className="px-3 py-1.5 bg-[#F46484] rounded-lg text-xs text-white font-semibold"
                  >
                    Search
                  </button>
                </div>
              </div>

              <div className="bg-[#1E1217] border border-rose-900/40 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#29171E] text-rose-200/70 uppercase text-[10px] border-b border-rose-900/40">
                    <tr>
                      <th className="p-3">User</th>
                      <th className="p-3">Role</th>
                      <th className="p-3">Verification</th>
                      <th className="p-3">Messaging</th>
                      <th className="p-3">Authority Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rose-900/30">
                    {usersList.map((u) => {
                      const isRestricted =
                        u.messagingRestrictedUntil && new Date(u.messagingRestrictedUntil) > new Date();
                      const isVerified = u.verificationStatus === 'VERIFIED';

                      return (
                        <tr key={u._id} className="hover:bg-[#29171E]/50">
                          <td className="p-3">
                            <p className="font-semibold text-white">{u.fullName || u.name}</p>
                            <p className="text-[10px] text-slate-400 font-mono">{u.email}</p>
                          </td>
                          <td className="p-3">
                            <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[#29171E] text-slate-300">
                              {u.role}
                            </span>
                          </td>
                          <td className="p-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                isVerified
                                  ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                                  : 'bg-amber-950 text-amber-300 border border-amber-800'
                              }`}
                            >
                              {u.verificationStatus || 'UNVERIFIED'}
                            </span>
                          </td>
                          <td className="p-3">
                            {isRestricted ? (
                              <span className="px-2 py-0.5 rounded text-[10px] bg-red-950 text-red-400">
                                Restricted until {new Date(u.messagingRestrictedUntil).toLocaleTimeString()}
                              </span>
                            ) : (
                              <span className="text-emerald-400 text-[10px]">Active</span>
                            )}
                          </td>
                          <td className="p-3">
                            <div className="flex flex-wrap gap-1.5">
                              {isVerified ? (
                                <button
                                  onClick={() => handleToggleUserVerification(u, 'UNVERIFIED')}
                                  className="px-2 py-1 bg-slate-800 hover:bg-slate-700 rounded text-[10px] text-slate-300"
                                >
                                  Revoke Verify
                                </button>
                              ) : (
                                <button
                                  onClick={() => handleToggleUserVerification(u, 'VERIFIED')}
                                  className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-600 rounded text-[10px] text-white font-semibold"
                                >
                                  ✓ Verify Citizen
                                </button>
                              )}

                              {isRestricted ? (
                                <button
                                  onClick={() => handleLiftRestriction(u)}
                                  className="px-2.5 py-1 bg-blue-700 hover:bg-blue-600 rounded text-[10px] text-white"
                                >
                                  Lift Restriction
                                </button>
                              ) : (
                                <button
                                  onClick={() => setSelectedUserToRestrict(u)}
                                  className="px-2.5 py-1 bg-amber-950/70 hover:bg-amber-900 border border-amber-800 rounded text-[10px] text-amber-200"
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
                        <td colSpan="5" className="p-6 text-center text-slate-500">
                          No users match this query.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {selectedUserToRestrict && (
                <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
                  <div className="bg-[#1E1217] border border-rose-900/50 rounded-xl p-6 max-w-sm w-full space-y-4">
                    <h3 className="text-sm font-bold text-white">
                      Restrict Messaging for {selectedUserToRestrict.fullName || selectedUserToRestrict.name}
                    </h3>
                    <div>
                      <label className="text-xs text-slate-400">Duration (Minutes)</label>
                      <input
                        type="number"
                        value={restrictMinutes}
                        onChange={(e) => setRestrictMinutes(Number(e.target.value))}
                        className="w-full mt-1 px-3 py-1.5 bg-[#130B0E] border border-rose-900/50 rounded text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-slate-400">Reason</label>
                      <input
                        type="text"
                        value={restrictReason}
                        onChange={(e) => setRestrictReason(e.target.value)}
                        className="w-full mt-1 px-3 py-1.5 bg-[#130B0E] border border-rose-900/50 rounded text-xs text-white"
                      />
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        onClick={() => setSelectedUserToRestrict(null)}
                        className="px-3 py-1.5 bg-[#29171E] text-xs text-slate-300 rounded"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleRestrict}
                        className="px-3 py-1.5 bg-red-600 hover:bg-red-500 text-xs text-white rounded font-medium"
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
                <h2 className="text-xl font-bold text-white">Official Safety Bulletins</h2>
                <p className="text-xs text-slate-400">
                  Publish public advisories directly to citizens&apos; Notification Bell and Safety Bulletins screen
                </p>
              </div>

              <form
                onSubmit={handlePublishNotice}
                className="bg-[#1E1217] border border-rose-900/40 rounded-xl p-5 space-y-3"
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-rose-200/80 font-semibold block mb-1">Bulletin Title</label>
                    <input
                      type="text"
                      required
                      value={noticeForm.title}
                      onChange={(e) => setNoticeForm({ ...noticeForm, title: e.target.value })}
                      placeholder="e.g. Night Patrol Alert / Road Hazard Advisory"
                      className="w-full px-3 py-2 bg-[#130B0E] border border-rose-900/50 rounded-lg text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-rose-200/80 font-semibold block mb-1">Target Locality</label>
                    <select
                      required
                      value={noticeForm.locality}
                      onChange={(e) => setNoticeForm({ ...noticeForm, locality: e.target.value })}
                      className="w-full px-3 py-2 bg-[#130B0E] border border-rose-900/50 rounded-lg text-xs text-white"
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
                  <label className="text-xs text-rose-200/80 font-semibold block mb-1">Advisory Message</label>
                  <textarea
                    rows={3}
                    required
                    value={noticeForm.content}
                    onChange={(e) => setNoticeForm({ ...noticeForm, content: e.target.value })}
                    placeholder="Write official safety instructions for neighborhood residents..."
                    className="w-full px-3 py-2 bg-[#130B0E] border border-rose-900/50 rounded-lg text-xs text-white"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 bg-gradient-to-r from-[#F46484] to-[#C81938] text-white text-xs font-semibold rounded-lg"
                >
                  📢 Publish Safety Bulletin
                </button>
              </form>

              <div className="space-y-3">
                {notices.map((n) => (
                  <div key={n._id} className="bg-[#1E1217] border border-rose-900/40 rounded-xl p-4">
                    <div className="flex justify-between items-center">
                      <h4 className="text-sm font-bold text-white">{n.title}</h4>
                      <span className="text-[10px] text-rose-200/70">
                        {n.locality?.name || 'Ward'} • {new Date(n.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 mt-1.5">{n.content}</p>
                    <p className="text-[10px] text-[#F46484] mt-2">
                      Issued by {n.author?.fullName || 'Authority'} ({n.author?.role || 'STAFF'})
                    </p>
                  </div>
                ))}
                {notices.length === 0 && (
                  <div className="bg-[#1E1217] border border-rose-900/40 rounded-xl p-6 text-center text-xs text-slate-500">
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
                <h2 className="text-xl font-bold text-white">Chat Moderation</h2>
                <p className="text-xs text-slate-400">Review reported messages and remove spam or abuse</p>
              </div>

              <div className="bg-[#1E1217] border border-rose-900/40 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#29171E] text-rose-200/70 uppercase text-[10px] border-b border-rose-900/40">
                    <tr>
                      <th className="p-3">Sender</th>
                      <th className="p-3">Content</th>
                      <th className="p-3">Spam Score</th>
                      <th className="p-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rose-900/30">
                    {reportedMessages.map((m) => (
                      <tr key={m._id} className="hover:bg-[#29171E]/50">
                        <td className="p-3">
                          <p className="font-semibold text-white">{m.sender?.fullName || m.senderName || 'Citizen'}</p>
                        </td>
                        <td className="p-3 text-slate-300 max-w-sm">{m.text || m.content}</td>
                        <td className="p-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              (m.spamScore || 0) > 0.7 ? 'bg-red-950 text-red-400' : 'bg-amber-950 text-amber-400'
                            }`}
                          >
                            {m.spamScore ? (m.spamScore * 100).toFixed(0) + '%' : 'Flagged'}
                          </span>
                        </td>
                        <td className="p-3">
                          <button
                            onClick={() => handleDeleteMessage(m._id)}
                            className="px-2.5 py-1 bg-red-950 hover:bg-red-900 border border-red-800 rounded text-[10px] text-red-300 font-semibold"
                          >
                            Remove Message
                          </button>
                        </td>
                      </tr>
                    ))}
                    {reportedMessages.length === 0 && (
                      <tr>
                        <td colSpan="4" className="p-6 text-center text-slate-500">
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
                  <h2 className="text-xl font-bold text-white">Police Station Directory</h2>
                  <p className="text-xs text-slate-400">
                    Verified police station pins plotted on the command map
                  </p>
                </div>
                <button
                  onClick={() => setShowAddStationModal(true)}
                  className="px-3 py-1.5 bg-[#F46484] hover:opacity-90 text-white rounded-lg text-xs font-semibold"
                >
                  + Add Police Station
                </button>
              </div>

              <div className="bg-[#1E1217] border border-rose-900/40 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#29171E] text-rose-200/70 uppercase text-[10px] border-b border-rose-900/40">
                    <tr>
                      <th className="p-3">Station Name</th>
                      <th className="p-3">City / Code</th>
                      <th className="p-3">Address</th>
                      <th className="p-3">Phone</th>
                      <th className="p-3">Status</th>
                      <th className="p-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rose-900/30">
                    {stations.map((st) => (
                      <tr key={st._id || st.stationId} className="hover:bg-[#29171E]/50">
                        <td className="p-3 font-semibold text-white">{st.name}</td>
                        <td className="p-3 text-slate-400">{st.localityCode} • {st.city}</td>
                        <td className="p-3 text-slate-300 max-w-xs truncate">{st.address}</td>
                        <td className="p-3 font-mono text-blue-400">{st.phone}</td>
                        <td className="p-3">
                          {st.isFlaggedOutdated ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-950 text-amber-400 border border-amber-800">
                              Flagged Outdated
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-950 text-emerald-400">
                              Verified
                            </span>
                          )}
                        </td>
                        <td className="p-3">
                          <button
                            onClick={() => setFlagModalStation(st)}
                            className="px-2 py-1 bg-[#29171E] hover:bg-[#381E28] rounded text-[10px] text-slate-200"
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
                <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
                  <div className="bg-[#1E1217] border border-rose-900/50 rounded-xl p-6 max-w-sm w-full space-y-4">
                    <h3 className="text-sm font-bold text-white">
                      {flagModalStation.isFlaggedOutdated ? 'Clear Outdated Flag' : 'Flag Station Outdated'}
                    </h3>
                    <p className="text-xs text-slate-400">{flagModalStation.name}</p>
                    <div>
                      <label className="text-xs text-slate-400">Reason</label>
                      <input
                        type="text"
                        value={flagReason}
                        onChange={(e) => setFlagReason(e.target.value)}
                        className="w-full mt-1 px-3 py-1.5 bg-[#130B0E] border border-rose-900/50 rounded text-xs text-white"
                      />
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        onClick={() => setFlagModalStation(null)}
                        className="px-3 py-1.5 bg-[#29171E] text-xs text-slate-300 rounded"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleFlagStation}
                        className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-xs text-white rounded font-medium"
                      >
                        Confirm
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {showAddStationModal && (
                <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
                  <div className="bg-[#1E1217] border border-rose-900/50 rounded-xl p-6 max-w-md w-full space-y-4">
                    <h3 className="text-sm font-bold text-white">Add Police Station</h3>
                    <form onSubmit={handleCreateStation} className="space-y-3">
                      <div>
                        <label className="text-xs text-slate-400">Station Name</label>
                        <input
                          type="text"
                          required
                          value={newStation.name}
                          onChange={(e) => setNewStation({ ...newStation, name: e.target.value })}
                          className="w-full mt-1 px-3 py-1.5 bg-[#130B0E] border border-rose-900/50 rounded text-xs text-white"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-xs text-slate-400">City</label>
                          <input
                            type="text"
                            required
                            value={newStation.city}
                            onChange={(e) => setNewStation({ ...newStation, city: e.target.value })}
                            className="w-full mt-1 px-3 py-1.5 bg-[#130B0E] border border-rose-900/50 rounded text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="text-xs text-slate-400">Phone</label>
                          <input
                            type="text"
                            required
                            value={newStation.phone}
                            onChange={(e) => setNewStation({ ...newStation, phone: e.target.value })}
                            className="w-full mt-1 px-3 py-1.5 bg-[#130B0E] border border-rose-900/50 rounded text-xs text-white"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-xs text-slate-400">Latitude</label>
                          <input
                            type="number"
                            step="any"
                            required
                            value={newStation.latitude}
                            onChange={(e) => setNewStation({ ...newStation, latitude: parseFloat(e.target.value) })}
                            className="w-full mt-1 px-3 py-1.5 bg-[#130B0E] border border-rose-900/50 rounded text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="text-xs text-slate-400">Longitude</label>
                          <input
                            type="number"
                            step="any"
                            required
                            value={newStation.longitude}
                            onChange={(e) => setNewStation({ ...newStation, longitude: parseFloat(e.target.value) })}
                            className="w-full mt-1 px-3 py-1.5 bg-[#130B0E] border border-rose-900/50 rounded text-xs text-white"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="text-xs text-slate-400">Address</label>
                        <input
                          type="text"
                          required
                          value={newStation.address}
                          onChange={(e) => setNewStation({ ...newStation, address: e.target.value })}
                          className="w-full mt-1 px-3 py-1.5 bg-[#130B0E] border border-rose-900/50 rounded text-xs text-white"
                        />
                      </div>
                      <div className="flex justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => setShowAddStationModal(false)}
                          className="px-3 py-1.5 bg-[#29171E] text-xs text-slate-300 rounded"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="px-3 py-1.5 bg-[#F46484] text-xs text-white rounded font-medium"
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
                <h2 className="text-xl font-bold text-white">Administrative Audit Trail</h2>
                <p className="text-xs text-slate-400">Recorded SOS dispatches, report resolutions, and moderation actions</p>
              </div>

              <div className="bg-[#1E1217] border border-rose-900/40 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#29171E] text-rose-200/70 uppercase text-[10px] border-b border-rose-900/40">
                    <tr>
                      <th className="p-3">Timestamp</th>
                      <th className="p-3">Action</th>
                      <th className="p-3">Actor</th>
                      <th className="p-3">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rose-900/30 font-mono text-[11px]">
                    {auditLogs.map((log) => (
                      <tr key={log._id} className="hover:bg-[#29171E]/50">
                        <td className="p-3 text-slate-400">{new Date(log.timestamp || log.createdAt).toLocaleString()}</td>
                        <td className="p-3 text-[#F46484] font-bold">{log.action}</td>
                        <td className="p-3 text-slate-300">
                          {log.actor?.email || log.performedByEmail || 'System'}
                        </td>
                        <td className="p-3 text-slate-200 font-sans">{formatAuditSummary(log)}</td>
                      </tr>
                    ))}
                    {auditLogs.length === 0 && (
                      <tr>
                        <td colSpan="4" className="p-6 text-center text-slate-500 font-sans">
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
