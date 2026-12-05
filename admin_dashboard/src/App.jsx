import React, { useState, useEffect } from 'react';
import { api } from './api';
import SosLiveMap, { getSosCoordinates, formatSosTypeLabel } from './components/SosLiveMap';

const TABS = [
  { id: 'overview', label: 'Live City Map & Dashboard', icon: '🗺️' },
  { id: 'sos_monitoring', label: 'SOS Emergency Alerts', icon: '🚨' },
  { id: 'emergency_convos', label: 'Emergency Threads', icon: '📡' },
  { id: 'reports', label: 'Incident Reports', icon: '📝' },
  { id: 'clusters', label: 'Incident Clusters', icon: '🔍' },
  { id: 'users', label: 'Users & Restrictions', icon: '👥' },
  { id: 'chat_moderation', label: 'Chat Moderation', icon: '💬' },
  { id: 'police_stations', label: 'Police Stations', icon: '🚓' },
  { id: 'audit_logs', label: 'Audit Logs', icon: '📜' }
];

export default function App() {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem('safecircle_admin_token'));
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  // Login form state
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');

  // City / Map state
  const [localities, setLocalities] = useState([]);
  const [cityCenter, setCityCenter] = useState(null);

  // Overview state
  const [overviewData, setOverviewData] = useState(null);

  // Reports & Clusters state
  const [reports, setReports] = useState([]);
  const [clusters, setClusters] = useState([]);

  // Users state
  const [usersList, setUsersList] = useState([]);
  const [userSearch, setUserSearch] = useState('');
  const [selectedUserToRestrict, setSelectedUserToRestrict] = useState(null);
  const [restrictMinutes, setRestrictMinutes] = useState(60);
  const [restrictReason, setRestrictReason] = useState('Repeated inappropriate messages');

  // Chat Moderation state
  const [reportedMessages, setReportedMessages] = useState([]);

  // SOS state
  const [sosAlerts, setSosAlerts] = useState([]);
  const [selectedSosConvo, setSelectedSosConvo] = useState(null);
  const [convoDetails, setConvoDetails] = useState(null);
  const [focusedSosId, setFocusedSosId] = useState(null);
  const [sosMapFilter, setSosMapFilter] = useState('ACTIVE'); // 'ACTIVE' | 'ALL'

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

  useEffect(() => {
    if (token) {
      loadCurrentUser();
    }
  }, [token]);

  // Set default city center from officer's assigned locality or browser city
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
          showNotification(`Map centered on ${d.city || 'your city'}`);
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

  useEffect(() => {
    if (user) {
      fetchTabData(activeTab);
    }
  }, [activeTab, user]);

  // Continuous live SOS & overview polling every 4 seconds for instant map updates
  useEffect(() => {
    if (!user) return;
    const pollLive = async () => {
      try {
        const [sosRes, stRes, ovRes] = await Promise.all([
          api.getSosAlerts(),
          stations.length === 0 ? api.getPoliceStations() : Promise.resolve(null),
          activeTab === 'overview' ? api.getOverview() : Promise.resolve(null)
        ]);
        if (sosRes?.alerts) setSosAlerts(sosRes.alerts);
        if (stRes?.stations) setStations(stRes.stations);
        if (ovRes) setOverviewData(ovRes);
      } catch (e) {}
    };
    pollLive();
    const timer = setInterval(pollLive, 4000);
    return () => clearInterval(timer);
  }, [user, activeTab]);

  const loadCurrentUser = async () => {
    try {
      const me = await api.getMe();
      if (me?.data) {
        setUser(me.data.user || me.data);
      } else {
        handleLogout();
      }
    } catch (err) {
      handleLogout();
    }
  };

  const handleLogin = async (e) => {
    e?.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.login(emailInput, passwordInput);
      const authToken = res.token || res.data?.token;
      if (authToken) {
        localStorage.setItem('safecircle_admin_token', authToken);
        setToken(authToken);
        setUser(res.data?.user || { email: emailInput, role: 'POLICE_ADMIN' });
        showNotification('Signed in as ' + (res.data?.user?.fullName || emailInput));
      } else {
        setError('Login failed: Token not received');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Authentication error');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('safecircle_admin_token');
    setToken(null);
    setUser(null);
  };

  const showNotification = (msg) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(null), 4000);
  };

  const fetchTabData = async (tab) => {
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
        const data = await api.getReports({});
        setReports(data.reports || []);
      } else if (tab === 'clusters') {
        const data = await api.getClusters();
        setClusters(data.clusters || []);
      } else if (tab === 'users') {
        const data = await api.getUsers({ search: userSearch });
        setUsersList(data.users || []);
      } else if (tab === 'chat_moderation') {
        const data = await api.getReportedMessages();
        setReportedMessages(data.messages || []);
      } else if (tab === 'sos_monitoring' || tab === 'emergency_convos') {
        const [data, stData] = await Promise.all([api.getSosAlerts(), api.getPoliceStations()]);
        setSosAlerts(data.alerts || []);
        if (stData?.stations) setStations(stData.stations);
      } else if (tab === 'police_stations') {
        const data = await api.getPoliceStations();
        setStations(data.stations || []);
      } else if (tab === 'audit_logs') {
        const data = await api.getAuditLogs();
        setAuditLogs(data.logs || []);
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to load ' + tab);
    }
  };

  const handleRestrict = async () => {
    if (!selectedUserToRestrict) return;
    try {
      await api.restrictUser(selectedUserToRestrict._id, restrictMinutes, restrictReason);
      showNotification(`User restricted from messaging for ${restrictMinutes} minutes`);
      setSelectedUserToRestrict(null);
      fetchTabData('users');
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

  const handleResolveSos = async (sosId) => {
    try {
      await api.closeSosAlert(sosId);
      showNotification('SOS emergency marked as CLOSED.');
      fetchTabData(activeTab);
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const activeSosAlerts = sosAlerts.filter((a) =>
    ['ACTIVE', 'RESPONDER_ACKNOWLEDGED', 'ASSISTANCE_IN_PROGRESS'].includes(a.status)
  );

  // Login screen
  if (!token || !user) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-2xl">
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-500 text-white font-extrabold text-2xl mb-4 shadow-lg shadow-blue-500/30">
              SC
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              SafeCircle Police & Command Console
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Live City SOS Map & Incident Response Portal
            </p>
          </div>

          {error && (
            <div className="mb-4 p-3 bg-red-950/80 border border-red-800/80 rounded-lg text-xs text-red-200">
              {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Official Email
              </label>
              <input
                type="email"
                placeholder="Enter official email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                required
                className="w-full px-4 py-2.5 bg-slate-800/90 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Password
              </label>
              <input
                type="password"
                placeholder="Enter password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                required
                className="w-full px-4 py-2.5 bg-slate-800/90 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-medium rounded-lg text-sm shadow-md transition disabled:opacity-50"
            >
              {loading ? 'Authenticating...' : 'Sign In to Command Map'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {/* Top Header */}
      <header className="bg-slate-900 border-b border-slate-800 px-6 py-3 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-40">
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center font-bold text-white shadow-md">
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
            <p className="text-xs text-slate-400">
              City Watch: <span className="text-slate-200 font-medium">{cityCenter.name}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <div className="text-right">
            <p className="text-xs font-semibold text-slate-200">{user.fullName || user.email}</p>
            <p className="text-[10px] font-bold text-blue-400 uppercase tracking-wider">{user.role}</p>
          </div>
          <button
            onClick={handleLogout}
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 rounded-lg border border-slate-700 transition"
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
        {/* Sidebar Navigation */}
        <aside className="w-64 bg-slate-900/70 border-r border-slate-800 p-3 space-y-1 overflow-y-auto">
          <div className="px-3 py-2 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
            Command Navigation
          </div>
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs font-medium text-left transition ${
                activeTab === tab.id
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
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

        {/* Content Pane */}
        <main className="flex-1 overflow-y-auto p-6 bg-slate-950">
          {/* TAB 1: LIVE CITY MAP & COMMAND DASHBOARD (Open Immediately) */}
          {activeTab === 'overview' && (
            <div className="space-y-5">
              {/* Top City Map Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    🗺️ Live City SOS Command Map
                  </h2>
                  <p className="text-xs text-slate-400">
                    Monitoring {cityCenter?.name || 'your command jurisdiction'} — Active SOS alerts appear automatically with symbol & emergency type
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
                      className="px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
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
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold"
                  >
                    🎯 My City GPS
                  </button>
                </div>
              </div>

              {/* LIVE CITY MAP + ACTIVE SOS SIDEBAR */}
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

                {/* Live Active SOS Queue beside the Map */}
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col h-[460px]">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-800">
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
                              : 'bg-slate-950 border-slate-800'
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
                                GPS: {coords.lat.toFixed(5)}°N, {coords.lon.toFixed(5)}°E ({coords.isPrecise ? 'Exact' : 'Approx'})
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
                              💬 Thread
                            </button>
                            <button
                              onClick={() => handleResolveSos(s._id)}
                              className="px-2 py-1 bg-slate-700 hover:bg-slate-600 text-white rounded text-[11px] font-semibold"
                            >
                              ✓ Resolve
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {activeSosAlerts.length === 0 && (
                      <div className="text-center py-16 text-slate-500 text-xs space-y-2">
                        <div className="text-3xl">🛡️</div>
                        <p className="font-semibold text-slate-400">No Active SOS Alerts</p>
                        <p>When any citizen presses SOS, their location symbol and emergency type will appear here and on the map immediately.</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* KPI Strip & Recent Feed */}
              {overviewData && (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <button
                      type="button"
                      onClick={() => setActiveTab('sos_monitoring')}
                      className="text-left bg-slate-900 border border-slate-800 hover:border-red-700 rounded-xl p-4 transition"
                    >
                      <p className="text-xs text-slate-400 font-medium">Active SOS Alerts</p>
                      <p className="text-2xl font-bold text-red-500 mt-1">{activeSosAlerts.length}</p>
                      <p className="text-[10px] text-red-400 mt-1">Auto-updating every 4s</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('reports')}
                      className="text-left bg-slate-900 border border-slate-800 hover:border-blue-700 rounded-xl p-4 transition"
                    >
                      <p className="text-xs text-slate-400 font-medium">Citizen Incident Reports</p>
                      <p className="text-2xl font-bold text-white mt-1">{overviewData.counts?.reports || 0}</p>
                      <p className="text-[10px] text-blue-400 mt-1">View all incident reports ›</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('clusters')}
                      className="text-left bg-slate-900 border border-slate-800 hover:border-indigo-700 rounded-xl p-4 transition"
                    >
                      <p className="text-xs text-slate-400 font-medium">Incident Clusters</p>
                      <p className="text-2xl font-bold text-indigo-400 mt-1">{overviewData.counts?.clusters || 0}</p>
                      <p className="text-[10px] text-indigo-300 mt-1">Hotspot clusters ›</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('police_stations')}
                      className="text-left bg-slate-900 border border-slate-800 hover:border-emerald-700 rounded-xl p-4 transition"
                    >
                      <p className="text-xs text-slate-400 font-medium">Police Stations Mapped</p>
                      <p className="text-2xl font-bold text-emerald-400 mt-1">{stations.length}</p>
                      <p className="text-[10px] text-emerald-300 mt-1">Manage directory ›</p>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                      <h3 className="text-sm font-semibold text-slate-200 mb-3">Recent Incident Reports</h3>
                      <div className="space-y-2">
                        {overviewData.recentReports?.length > 0 ? (
                          overviewData.recentReports.map((r) => (
                            <div
                              key={r._id}
                              className="p-3 bg-slate-800/50 rounded-lg border border-slate-700/50 flex justify-between items-center"
                            >
                              <div className="min-w-0 pr-3">
                                <span className="text-xs font-semibold text-white">{r.category}</span>
                                <p className="text-[11px] text-slate-400 truncate">
                                  {r.sanitizedDescription || r.description}
                                </p>
                              </div>
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-700 text-slate-300 shrink-0">
                                {r.reportStatus || r.status}
                              </span>
                            </div>
                          ))
                        ) : (
                          <p className="text-xs text-slate-500">No recent reports found.</p>
                        )}
                      </div>
                    </div>

                    <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                      <h3 className="text-sm font-semibold text-slate-200 mb-3">Recent Command Audit Trail</h3>
                      <div className="space-y-2">
                        {overviewData.recentAudits?.length > 0 ? (
                          overviewData.recentAudits.map((a) => (
                            <div key={a._id} className="p-3 bg-slate-800/50 rounded-lg border border-slate-700/50 text-xs">
                              <div className="flex justify-between items-center text-slate-400 text-[10px]">
                                <span className="font-mono text-blue-400">{a.action}</span>
                                <span>{new Date(a.createdAt).toLocaleTimeString()}</span>
                              </div>
                              <p className="text-slate-200 mt-1 font-medium">{a.details || a.action}</p>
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
                      All active and resolved SOS alerts plotted with symbol, SOS type, and exact coordinates
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setSosMapFilter('ACTIVE')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                        sosMapFilter === 'ACTIVE' ? 'bg-red-600 text-white' : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      🚨 Active ({activeSosAlerts.length})
                    </button>
                    <button
                      onClick={() => setSosMapFilter('ALL')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                        sosMapFilter === 'ALL' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      All History ({sosAlerts.length})
                    </button>
                    <button
                      onClick={() => fetchTabData('sos_monitoring')}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200"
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
                  heightClass="h-[420px]"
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
                        className={`bg-slate-900 border rounded-xl p-5 space-y-3 transition ${
                          focusedSosId === s._id ? 'border-red-500 ring-1 ring-red-500' : 'border-slate-800'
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
                            Verified Responders: <span className="text-emerald-400 font-bold">{s.responders?.length || 0}</span>
                          </p>
                        </div>

                        <div className="pt-2 border-t border-slate-800 flex flex-wrap justify-between items-center gap-2">
                          <span className="text-[10px] text-slate-500 font-mono">
                            {new Date(s.createdAt).toLocaleString()}
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {coords && (
                              <button
                                onClick={() => setFocusedSosId(s._id)}
                                className="px-2.5 py-1 bg-red-600 hover:bg-red-500 rounded text-xs text-white font-medium"
                              >
                                📍 Locate on Map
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
                              Inspect Thread →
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
                    <div className="col-span-2 p-8 text-center bg-slate-900 border border-slate-800 rounded-xl text-slate-500 text-xs">
                      No SOS emergency alerts match this filter.
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* TAB 3: EMERGENCY CONVERSATIONS */}
          {activeTab === 'emergency_convos' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-bold text-white">Emergency SOS Threads</h2>
                <p className="text-xs text-slate-400">
                  Live emergency responder-citizen conversation channels
                </p>
              </div>

              {selectedSosConvo && convoDetails ? (
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
                  <div className="flex justify-between items-center pb-4 border-b border-slate-800">
                    <div>
                      <h3 className="text-sm font-bold text-white">
                        SOS #{selectedSosConvo.slice(-6)} • {formatSosTypeLabel(convoDetails.alert?.emergencyType).label}
                      </h3>
                      <p className="text-xs text-slate-400">
                        Status: <span className="text-red-400 font-semibold">{convoDetails.alert?.status}</span> • Responders:{' '}
                        {convoDetails.alert?.responders?.length || 0}
                      </p>
                    </div>
                    <button
                      onClick={() => setSelectedSosConvo(null)}
                      className="px-3 py-1 bg-slate-800 text-xs text-slate-300 rounded"
                    >
                      Back
                    </button>
                  </div>

                  <div className="h-72 overflow-y-auto space-y-3 p-3 bg-slate-950 rounded-lg border border-slate-800">
                    {convoDetails.messages?.length > 0 ? (
                      convoDetails.messages.map((m) => (
                        <div key={m._id} className="p-3 bg-slate-900 border border-slate-800 rounded-lg text-xs">
                          <div className="flex justify-between text-[10px] text-slate-400 mb-1">
                            <span className="font-bold text-blue-400">
                              {m.sender?.fullName || 'Responder'} ({m.sender?.role || 'CITIZEN'})
                            </span>
                            <span>{new Date(m.createdAt).toLocaleTimeString()}</span>
                          </div>
                          <p className="text-slate-200">{m.text || m.content}</p>
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-slate-500 text-center py-8">
                        No messages sent in this emergency thread yet.
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {sosAlerts.map((s) => (
                    <button
                      key={s._id}
                      onClick={() => openEmergencyConvo(s._id)}
                      className="text-left p-4 bg-slate-900 border border-slate-800 hover:border-blue-600 rounded-xl transition"
                    >
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-bold text-red-400">
                          🚨 {formatSosTypeLabel(s.emergencyType).label}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">{s.status}</span>
                      </div>
                      <p className="text-xs text-white mt-1">{s.sender?.fullName || 'Citizen'}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {s.locality?.name || 'City Area'} • {new Date(s.createdAt).toLocaleString()}
                      </p>
                    </button>
                  ))}
                  {sosAlerts.length === 0 && (
                    <div className="col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-6 text-center text-slate-400 text-xs">
                      No SOS emergency threads available yet.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: INCIDENT REPORTS */}
          {activeTab === 'reports' && (
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <div>
                  <h2 className="text-xl font-bold text-white">Citizen Incident Reports</h2>
                  <p className="text-xs text-slate-400">Submitted safety hazard & incident reports</p>
                </div>
                <button
                  onClick={() => fetchTabData('reports')}
                  className="px-3 py-1.5 bg-slate-800 rounded-lg text-xs hover:bg-slate-700"
                >
                  Refresh
                </button>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-800/60 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                    <tr>
                      <th className="p-3">Category</th>
                      <th className="p-3">Locality</th>
                      <th className="p-3">Description (Sanitized)</th>
                      <th className="p-3">Severity</th>
                      <th className="p-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {reports.map((r) => (
                      <tr key={r._id} className="hover:bg-slate-800/30">
                        <td className="p-3 font-semibold text-white">{r.category}</td>
                        <td className="p-3 text-slate-400">{r.locality?.name || r.localityName || 'N/A'}</td>
                        <td className="p-3 text-slate-300 max-w-sm truncate">{r.sanitizedDescription || r.description}</td>
                        <td className="p-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              r.severity === 'CRITICAL'
                                ? 'bg-red-950 text-red-400 border border-red-800'
                                : r.severity === 'HIGH'
                                ? 'bg-orange-950 text-orange-400'
                                : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {r.severity || 'MEDIUM'}
                          </span>
                        </td>
                        <td className="p-3">
                          <span className="px-2 py-0.5 rounded text-[10px] bg-blue-950 text-blue-400 border border-blue-800">
                            {r.reportStatus || r.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                    {reports.length === 0 && (
                      <tr>
                        <td colSpan="5" className="p-6 text-center text-slate-500">
                          No reports found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 5: CLUSTERS */}
          {activeTab === 'clusters' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-bold text-white">Incident Clusters</h2>
                <p className="text-xs text-slate-400">Related incident reports grouped by geographic proximity</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {clusters.map((c) => (
                  <div key={c._id} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-xs font-bold text-white uppercase">{c.category || 'Incident Cluster'}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-indigo-950 text-indigo-400 border border-indigo-800">
                        {c.status || 'ACTIVE'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">
                      Locality: <span className="text-slate-200">{c.locality?.name || c.localityCode}</span>
                    </p>
                    <p className="text-xs text-slate-400">
                      Report Count: <span className="text-slate-200 font-semibold">{c.reportCount || c.reports?.length || 1}</span>
                    </p>
                    <p className="text-[10px] text-slate-500 mt-2">
                      First Reported: {new Date(c.firstReportedAt || c.createdAt).toLocaleString()}
                    </p>
                  </div>
                ))}
                {clusters.length === 0 && (
                  <div className="col-span-2 p-8 text-center bg-slate-900 border border-slate-800 rounded-xl text-slate-500 text-xs">
                    No active incident clusters detected.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 6: USERS & RESTRICTIONS */}
          {activeTab === 'users' && (
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <div>
                  <h2 className="text-xl font-bold text-white">Users & Messaging Controls</h2>
                  <p className="text-xs text-slate-400">Search accounts and restrict spam/abusive messaging</p>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Search by name/email..."
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    className="px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs text-white"
                  />
                  <button
                    onClick={() => fetchTabData('users')}
                    className="px-3 py-1.5 bg-blue-600 rounded-lg text-xs text-white font-medium"
                  >
                    Search
                  </button>
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-800/60 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                    <tr>
                      <th className="p-3">User</th>
                      <th className="p-3">Role</th>
                      <th className="p-3">Messaging Status</th>
                      <th className="p-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {usersList.map((u) => (
                      <tr key={u._id} className="hover:bg-slate-800/30">
                        <td className="p-3">
                          <p className="font-semibold text-white">{u.fullName || u.name}</p>
                          <p className="text-[10px] text-slate-400 font-mono">{u.email}</p>
                        </td>
                        <td className="p-3">
                          <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                            {u.role}
                          </span>
                        </td>
                        <td className="p-3">
                          {u.messagingRestrictedUntil && new Date(u.messagingRestrictedUntil) > new Date() ? (
                            <span className="px-2 py-0.5 rounded text-[10px] bg-red-950 text-red-400">
                              Restricted until {new Date(u.messagingRestrictedUntil).toLocaleTimeString()}
                            </span>
                          ) : (
                            <span className="text-emerald-400 text-[10px]">Active</span>
                          )}
                        </td>
                        <td className="p-3">
                          <button
                            onClick={() => setSelectedUserToRestrict(u)}
                            className="px-2.5 py-1 bg-amber-950/70 hover:bg-amber-900 border border-amber-800 rounded text-[10px] text-amber-200"
                          >
                            Restrict Messaging
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {selectedUserToRestrict && (
                <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 max-w-sm w-full space-y-4">
                    <h3 className="text-sm font-bold text-white">
                      Restrict Messaging for {selectedUserToRestrict.fullName || selectedUserToRestrict.name}
                    </h3>
                    <div>
                      <label className="text-xs text-slate-400">Duration (Minutes)</label>
                      <input
                        type="number"
                        value={restrictMinutes}
                        onChange={(e) => setRestrictMinutes(Number(e.target.value))}
                        className="w-full mt-1 px-3 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-slate-400">Reason</label>
                      <input
                        type="text"
                        value={restrictReason}
                        onChange={(e) => setRestrictReason(e.target.value)}
                        className="w-full mt-1 px-3 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white"
                      />
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        onClick={() => setSelectedUserToRestrict(null)}
                        className="px-3 py-1.5 bg-slate-800 text-xs text-slate-300 rounded"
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

          {/* TAB 7: CHAT MODERATION */}
          {activeTab === 'chat_moderation' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-bold text-white">Chat Moderation</h2>
                <p className="text-xs text-slate-400">Review reported messages and remove spam or abuse</p>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-800/60 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                    <tr>
                      <th className="p-3">Sender</th>
                      <th className="p-3">Content</th>
                      <th className="p-3">Spam Score</th>
                      <th className="p-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {reportedMessages.map((m) => (
                      <tr key={m._id} className="hover:bg-slate-800/30">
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

          {/* TAB 8: POLICE STATIONS */}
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
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold"
                >
                  + Add Police Station
                </button>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-800/60 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                    <tr>
                      <th className="p-3">Station Name</th>
                      <th className="p-3">City / Code</th>
                      <th className="p-3">Address</th>
                      <th className="p-3">Phone</th>
                      <th className="p-3">Status</th>
                      <th className="p-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {stations.map((st) => (
                      <tr key={st._id || st.stationId} className="hover:bg-slate-800/30">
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
                            className="px-2 py-1 bg-slate-800 hover:bg-slate-700 rounded text-[10px] text-slate-200"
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
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 max-w-sm w-full space-y-4">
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
                        className="w-full mt-1 px-3 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white"
                      />
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        onClick={() => setFlagModalStation(null)}
                        className="px-3 py-1.5 bg-slate-800 text-xs text-slate-300 rounded"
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
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 max-w-md w-full space-y-4">
                    <h3 className="text-sm font-bold text-white">Add Police Station</h3>
                    <form onSubmit={handleCreateStation} className="space-y-3">
                      <div>
                        <label className="text-xs text-slate-400">Station Name</label>
                        <input
                          type="text"
                          required
                          value={newStation.name}
                          onChange={(e) => setNewStation({ ...newStation, name: e.target.value })}
                          className="w-full mt-1 px-3 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white"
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
                            className="w-full mt-1 px-3 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="text-xs text-slate-400">Phone</label>
                          <input
                            type="text"
                            required
                            value={newStation.phone}
                            onChange={(e) => setNewStation({ ...newStation, phone: e.target.value })}
                            className="w-full mt-1 px-3 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white"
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
                            className="w-full mt-1 px-3 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white"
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
                            className="w-full mt-1 px-3 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white"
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
                          className="w-full mt-1 px-3 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white"
                        />
                      </div>
                      <div className="flex justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => setShowAddStationModal(false)}
                          className="px-3 py-1.5 bg-slate-800 text-xs text-slate-300 rounded"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-xs text-white rounded font-medium"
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

          {/* TAB 9: AUDIT LOGS */}
          {activeTab === 'audit_logs' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-bold text-white">Administrative Audit Trail</h2>
                <p className="text-xs text-slate-400">Recorded SOS dispatches, restrictions, and moderation actions</p>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-800/60 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                    <tr>
                      <th className="p-3">Timestamp</th>
                      <th className="p-3">Action</th>
                      <th className="p-3">Actor</th>
                      <th className="p-3">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 font-mono text-[11px]">
                    {auditLogs.map((log) => (
                      <tr key={log._id} className="hover:bg-slate-800/30">
                        <td className="p-3 text-slate-400">{new Date(log.createdAt).toLocaleString()}</td>
                        <td className="p-3 text-blue-400 font-bold">{log.action}</td>
                        <td className="p-3 text-slate-300">
                          {log.actor?.email || log.performedByEmail || 'System'}
                        </td>
                        <td className="p-3 text-slate-200">{log.details || JSON.stringify(log.metadata || {})}</td>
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
