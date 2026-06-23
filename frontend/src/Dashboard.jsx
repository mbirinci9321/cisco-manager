import React, { useState, useEffect, useRef } from 'react';
import axios from './api';
import { useNavigate } from 'react-router-dom';
import { LogOut, Activity, Settings, RefreshCw, Code, TerminalSquare, Save, Power, Edit3, Terminal, Server, Network, ShieldAlert, CheckSquare, Search, Download, Upload, Activity as PingIcon, Bookmark, LogIn, MapPin } from 'lucide-react';
import SwitchPanel from './SwitchPanel';

const COMMON_COMMANDS = [
  // Show Commands
  "show version", "show running-config", "show startup-config", "show interfaces status", 
  "show ip interface brief", "show vlan brief", "show mac address-table", "show arp", 
  "show cdp neighbors", "show cdp neighbors detail", "show lldp neighbors", "show inventory",
  "show environment", "show process cpu history", "show memory", "show logging",
  "show spanning-tree", "show etherchannel summary", "show crypto key mypubkey rsa",
  
  // Basic Config
  "configure terminal", "write memory", "copy running-config startup-config", 
  "reload", "ping ", "traceroute ", "hostname ", "enable secret ",
  
  // Interface Config
  "interface GigabitEthernet", "interface FastEthernet", "interface TenGigabitEthernet",
  "interface vlan ", "interface range ", "shutdown", "no shutdown", "description ",
  
  // Switchport
  "switchport mode access", "switchport mode trunk", "switchport access vlan ",
  "switchport trunk allowed vlan ", "switchport port-security", 
  "spanning-tree portfast", "spanning-tree bpduguard enable", "channel-group ",
  
  // Routing & Vlan
  "ip routing", "ip route ", "vlan ", "name ", "ip address ", "no ip address",
  
  // Line config
  "line console 0", "line vty 0 4", "transport input ssh", "login local",
  
  // Pipes
  "| include ", "| exclude ", "| begin ", "| section "
];

const matchesInterface = (a, b) => {
  if (!a || !b) return false;
  const normalize = (name) => name.toLowerCase()
    .replace('gigabitethernet', 'gi')
    .replace('tengigabitethernet', 'te')
    .replace('tengige', 'te')
    .replace('fastethernet', 'fa')
    .replace('ethernet', 'eth')
    .replace('port-channel', 'po')
    .replace(/\s+/g, '');
  return normalize(a) === normalize(b);
};

export default function Dashboard() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('interfaces');
  const [unsavedChanges, setUnsavedChanges] = useState(false);
  const [logs, setLogs] = useState([]);

  // Data States
  const [interfaces, setInterfaces] = useState([]);
  const [dashboardData, setDashboardData] = useState({ facts: {}, neighbors: [], vlans: [] });
  const [macArpData, setMacArpData] = useState({ mac_table: [], arp_table: [] });
  const [rawConfig, setRawConfig] = useState('');
  const [savedDevices, setSavedDevices] = useState([]);

  // UI States
  const [selectedInts, setSelectedInts] = useState([]);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showSavedModal, setShowSavedModal] = useState(false);
  const [intForm, setIntForm] = useState({ description: '', status: '', access_vlan: '', poe: '', port_security: '', macro: '' });
  const [updating, setUpdating] = useState(false);

  // Terminal & Tools
  const [customCommand, setCustomCommand] = useState('');
  const [commandOutput, setCommandOutput] = useState('');
  const [pingTarget, setPingTarget] = useState('');
  const [pingOutput, setPingOutput] = useState('');
  const [macSearch, setMacSearch] = useState('');
  
  // VLAN Manager
  const [showVlanModal, setShowVlanModal] = useState(false);
  const [vlanForm, setVlanForm] = useState({ vlan_id: '', name: '' });
  
  // Autocomplete
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  // Restore Modal
  const [showRestoreModal, setShowRestoreModal] = useState(false);
  const [restoreText, setRestoreText] = useState('');

  // Neighbor SSH States
  const [showNeighborModal, setShowNeighborModal] = useState(false);
  const [selectedNeighbor, setSelectedNeighbor] = useState(null);
  const [neighborForm, setNeighborForm] = useState({
    use_current_credentials: true,
    username: '',
    password: '',
    secret: ''
  });

  const navigate = useNavigate();
  const sessionId = localStorage.getItem('sessionId');
  const [hostname, setHostname] = useState(localStorage.getItem('hostname') || 'Switch');

  useEffect(() => {
    if (!sessionId) {
      navigate('/');
      return;
    }
    fetchAllData();
    fetchSavedDevices();
  }, [sessionId, navigate]);

  const fetchSavedDevices = async () => {
    try {
      const res = await axios.get('http://localhost:8000/api/devices');
      setSavedDevices(res.data.devices || []);
    } catch (e) {
      console.error("Failed to fetch saved devices", e);
    }
  };

  const fastSwitchDevice = async (device) => {
    try {
      setLoading(true);
      setShowSavedModal(false);
      const response = await axios.post(`http://localhost:8000/api/connect/saved/${device.id}`);
      if (response.data.success) {
        localStorage.setItem('sessionId', response.data.session_id);
        localStorage.setItem('hostname', response.data.hostname);
        window.location.reload(); // Hard reload to clear all states and re-initialize
      }
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to connect to saved device');
      setLoading(false);
    }
  };

  const handleNeighborConnect = (neighbor) => {
    setSelectedNeighbor(neighbor);
    setNeighborForm({
      use_current_credentials: true,
      username: '',
      password: '',
      secret: ''
    });
    setShowNeighborModal(true);
  };

  const submitNeighborConnect = async (e) => {
    e.preventDefault();
    if (!selectedNeighbor?.mgmt_ip) return;
    setUpdating(true);
    try {
      const payload = {
        host: selectedNeighbor.mgmt_ip,
        port: 22,
        connection_type: 'ssh',
        use_current_credentials: neighborForm.use_current_credentials,
        username: neighborForm.use_current_credentials ? null : neighborForm.username,
        password: neighborForm.use_current_credentials ? null : neighborForm.password,
        secret: neighborForm.use_current_credentials ? null : neighborForm.secret
      };
      
      const response = await axios.post('http://localhost:8000/api/connect/neighbor', payload, getHeaders());
      if (response.data.success) {
        localStorage.setItem('sessionId', response.data.session_id);
        localStorage.setItem('hostname', response.data.hostname);
        window.location.reload();
      }
    } catch (err) {
      alert("Neighbor connection failed: " + (err.response?.data?.detail || err.message));
    } finally {
      setUpdating(false);
    }
  };


  const getHeaders = () => ({ headers: { Authorization: `Bearer ${sessionId}` } });

  const addLog = (message) => {
    const time = new Date().toLocaleTimeString();
    setLogs(prev => [{ time, message }, ...prev].slice(0, 50));
  };

  const fetchAllData = async () => {
    setLoading(true);
    setError('');
    try {
      // Execute sequentially to avoid overloading the serial/ssh connection
      const dashRes = await axios.get('http://localhost:8000/api/dashboard-data', getHeaders());
      setDashboardData(dashRes.data);

      const intRes = await axios.get('http://localhost:8000/api/interfaces', getHeaders());
      if (intRes.data.parsed) setInterfaces(intRes.data.interfaces);

      const macRes = await axios.get('http://localhost:8000/api/mac-arp', getHeaders());
      setMacArpData(macRes.data);

      addLog("System data refreshed");
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to fetch data');
      if (err.response?.status === 401) navigate('/');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await axios.post('http://localhost:8000/api/disconnect', {}, getHeaders());
    } catch (e) {
      console.error(e);
    }
    localStorage.removeItem('sessionId');
    localStorage.removeItem('hostname');
    navigate('/');
  };

  // --- Bulk Edit Actions ---
  const toggleSelectInt = (port) => {
    setSelectedInts(prev => prev.includes(port) ? prev.filter(p => p !== port) : [...prev, port]);
  };
  const toggleSelectAll = () => {
    if (selectedInts.length === interfaces.length) setSelectedInts([]);
    else setSelectedInts(interfaces.map(i => i.port));
  };

  const submitBulkUpdate = async (e) => {
    e.preventDefault();
    setUpdating(true);
    try {
      const payload = {
        interface_ids: selectedInts,
        description: intForm.description || null,
        status: intForm.status || null,
        access_vlan: intForm.access_vlan ? parseInt(intForm.access_vlan) : null,
        poe: intForm.poe || null,
        port_security: intForm.port_security || null,
        macro: intForm.macro || null
      };
      await axios.post('http://localhost:8000/api/interfaces/bulk', payload, getHeaders());
      addLog(`Bulk configured ${selectedInts.length} ports`);
      setUnsavedChanges(true);
      setShowEditModal(false);
      setSelectedInts([]);
      fetchAllData();
    } catch (err) {
      alert("Failed to update: " + (err.response?.data?.detail || err.message));
    } finally {
      setUpdating(false);
    }
  };

  // --- VLAN Actions ---
  const submitVlan = async (e) => {
    e.preventDefault();
    setUpdating(true);
    try {
      const payload = {
        vlan_id: parseInt(vlanForm.vlan_id),
        name: vlanForm.name
      };
      await axios.post('http://localhost:8000/api/vlans', payload, getHeaders());
      addLog(`Created/Updated VLAN ${payload.vlan_id} (${payload.name})`);
      setUnsavedChanges(true);
      setShowVlanModal(false);
      fetchAllData();
    } catch (err) {
      alert("Failed to configure VLAN: " + (err.response?.data?.detail || err.message));
    } finally {
      setUpdating(false);
    }
  };

  const handleVlanDelete = async (vlanId) => {
    if (!window.confirm(`Are you sure you want to delete VLAN ${vlanId}?`)) return;
    setLoading(true);
    try {
      await axios.delete(`http://localhost:8000/api/vlans/${vlanId}`, getHeaders());
      addLog(`Deleted VLAN ${vlanId}`);
      setUnsavedChanges(true);
      fetchAllData();
    } catch (err) {
      alert("Failed to delete VLAN: " + (err.response?.data?.detail || err.message));
    } finally {
      setLoading(false);
    }
  };

  // --- Global Actions ---
  const performAction = async (actionType, value = null) => {
    try {
      if (actionType === 'reboot') {
        if (!window.confirm("Are you sure you want to reboot? Unsaved changes will be lost.")) return;
      }
      if (actionType === 'hostname') {
        value = window.prompt("Enter new hostname:");
        if (!value) return;
      }

      setLoading(true);
      const payload = { action: actionType, value };
      const response = await axios.post('http://localhost:8000/api/action', payload, getHeaders());
      
      if (actionType === 'hostname') {
        setHostname(value);
        localStorage.setItem('hostname', value);
        addLog(`Hostname changed to ${value}`);
        setUnsavedChanges(true);
      } else if (actionType === 'custom') {
        setCommandOutput(response.data.output);
        addLog(`Executed: ${value}`);
        if (value.startsWith("conf") || value.startsWith("int") || value.startsWith("vlan")) {
          setUnsavedChanges(true);
        }
      } else if (actionType === 'save') {
        addLog(`Configuration saved to memory`);
        setUnsavedChanges(false);
        alert("Config saved successfully.");
      } else {
        alert("Action successful: \n" + response.data.output);
      }
    } catch (err) {
      alert("Action failed: " + (err.response?.data?.detail || err.message));
    } finally {
      setLoading(false);
    }
  };

  // --- Autocomplete logic ---
  const handleCommandChange = (e) => {
    const val = e.target.value;
    setCustomCommand(val);
    
    if (val.trim().length > 0) {
      let searchPrefix = val.toLowerCase();
      
      if (val.includes('|')) {
        const parts = val.split('|');
        searchPrefix = '|' + parts[parts.length - 1].toLowerCase();
      }
      
      const matches = COMMON_COMMANDS.filter(cmd => cmd.toLowerCase().startsWith(searchPrefix));
      setSuggestions(matches);
      setShowSuggestions(matches.length > 0);
    } else {
      setShowSuggestions(false);
    }
  };
  
  const handleKeyDown = (e) => {
    if (e.key === 'Tab' && suggestions.length > 0) {
      e.preventDefault();
      if (customCommand.includes('|')) {
        const parts = customCommand.split('|');
        parts.pop(); // Remove the incomplete pipe part
        setCustomCommand(parts.join('|') + suggestions[0]);
      } else {
        setCustomCommand(suggestions[0]);
      }
      setShowSuggestions(false);
    }
  };

  // --- Ping/Traceroute ---
  const handlePing = async (e) => {
    e.preventDefault();
    if (!pingTarget) return;
    setPingOutput('Pinging...');
    try {
      const res = await axios.post('http://localhost:8000/api/ping', { target: pingTarget }, getHeaders());
      setPingOutput(res.data.output);
      addLog(`Pinged ${pingTarget}`);
    } catch (err) {
      setPingOutput("Error: " + (err.response?.data?.detail || err.message));
    }
  };

  // --- Backup / Restore ---
  const handleBackup = async () => {
    setLoading(true);
    try {
      const res = await axios.get('http://localhost:8000/api/config', getHeaders());
      const config = res.data.config;
      const blob = new Blob([config], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${hostname}-backup.cfg`;
      a.click();
      URL.revokeObjectURL(url);
      addLog("Configuration backup downloaded");
    } catch (err) {
      alert("Backup failed: " + (err.response?.data?.detail || err.message));
    } finally {
      setLoading(false);
    }
  };

  const handleRestore = async () => {
    if (!restoreText) return;
    setUpdating(true);
    try {
      const res = await axios.post('http://localhost:8000/api/config/restore', { config_text: restoreText }, getHeaders());
      alert("Restore completed:\n" + res.data.output);
      setShowRestoreModal(false);
      setUnsavedChanges(true);
      addLog("Configuration imported");
      fetchAllData();
    } catch (err) {
      alert("Restore failed: " + (err.response?.data?.detail || err.message));
    } finally {
      setUpdating(false);
    }
  };

  const isUplink = (portName) => {
    if (!dashboardData.neighbors || !Array.isArray(dashboardData.neighbors)) return false;
    return dashboardData.neighbors.some(n => matchesInterface(n.local_intf, portName));
  };

  const getVlanName = (vlanId) => {
    if (!dashboardData.vlans || !Array.isArray(dashboardData.vlans)) return '';
    const v = dashboardData.vlans.find(v => v.id === vlanId);
    return v ? v.name : '';
  };

  // Filter MAC/ARP
  const filteredMacs = Array.isArray(macArpData.mac_table) ? macArpData.mac_table.filter(m => 
    (m?.mac || '').toString().includes(macSearch) || (m?.port || '').toString().includes(macSearch)
  ) : [];
  
  const filteredArps = Array.isArray(macArpData.arp_table) ? macArpData.arp_table.filter(a => 
    (a?.mac || '').toString().includes(macSearch) || (a?.ip || '').toString().includes(macSearch)
  ) : [];


  return (
    <div className="app-container">
      <nav className="navbar">
        <h1><Activity size={20} color="var(--primary)" /> {hostname} Manager</h1>
        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
          <button className="btn-secondary" onClick={() => setShowSavedModal(true)} title="Saved Devices">
            <Bookmark size={14} /> Saved Devices
          </button>
          <button className={`btn-secondary ${unsavedChanges ? 'unsaved-glow' : ''}`} onClick={() => performAction('save')} title="Save Config (write memory)">
            <Save size={14} /> Save
          </button>
          <button className="btn-secondary" onClick={() => performAction('hostname')} title="Change Hostname">
            <Edit3 size={14} /> Rename
          </button>
          <button className="btn-secondary" onClick={() => performAction('reboot')} title="Reboot Switch" style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }}>
            <Power size={14} /> Reboot
          </button>
          <button className="btn-logout" onClick={handleLogout}>
            <LogOut size={16} style={{ display: 'inline', verticalAlign: 'text-bottom' }} /> Disconnect
          </button>
        </div>
      </nav>

      {/* Saved Devices Modal */}
      {showSavedModal && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: '600px' }}>
            <div className="modal-header">
              <h2>Saved Devices</h2>
              <button onClick={() => setShowSavedModal(false)} className="close-btn">&times;</button>
            </div>
            <div className="modal-body">
              {savedDevices.length === 0 ? (
                <p>No saved devices found.</p>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '1rem' }}>
                  {savedDevices.map(d => (
                    <div key={d.id} className="widget" style={{ cursor: 'pointer', padding: '1rem' }} onClick={() => fastSwitchDevice(d)}>
                      <div style={{ fontWeight: '600', color: 'var(--text-main)', marginBottom: '0.25rem' }}>{d.name}</div>
                      <div style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>{d.host}:{d.port} ({d.connection_type})</div>
                      {d.location && (
                        <div style={{ fontSize: '0.75rem', color: 'var(--primary)', marginTop: '0.25rem', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <MapPin size={10} /> {d.location}
                        </div>
                      )}
                      <button className="btn-primary" style={{ marginTop: '1rem', width: '100%', justifyContent: 'center' }}>
                        <LogIn size={14} /> Connect
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VLAN Modal */}
      {showVlanModal && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: '400px' }}>
            <div className="modal-header">
              <h2>{vlanForm.vlan_id && dashboardData.vlans?.find(v => String(v.id) === String(vlanForm.vlan_id)) ? 'Edit VLAN' : 'Create VLAN'}</h2>
              <button onClick={() => setShowVlanModal(false)} className="close-btn">&times;</button>
            </div>
            <div className="modal-body">
              <form onSubmit={submitVlan}>
                <div className="form-group">
                  <label>VLAN ID</label>
                  <input type="number" className="form-control" value={vlanForm.vlan_id} onChange={e => setVlanForm({...vlanForm, vlan_id: e.target.value})} required min="1" max="4094" />
                </div>
                <div className="form-group">
                  <label>VLAN Name</label>
                  <input type="text" className="form-control" value={vlanForm.name} onChange={e => setVlanForm({...vlanForm, name: e.target.value})} required />
                </div>
                <button type="submit" className="btn-primary" disabled={updating}>
                  {updating ? 'Saving...' : 'Save VLAN'}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Neighbor SSH Modal */}
      {showNeighborModal && selectedNeighbor && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: '400px' }}>
            <div className="modal-header">
              <h2>Connect to Neighbor Switch</h2>
              <button onClick={() => setShowNeighborModal(false)} className="close-btn">&times;</button>
            </div>
            <div className="modal-body">
              <form onSubmit={submitNeighborConnect}>
                <div style={{ marginBottom: '1.5rem', padding: '0.75rem', borderRadius: '6px', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border-color)' }}>
                  <div style={{ fontWeight: 'bold', fontSize: '1rem', color: 'white' }}>{selectedNeighbor.neighbor}</div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '4px' }}>IP: {selectedNeighbor.mgmt_ip}</div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Local Port: {selectedNeighbor.local_intf}</div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Remote Port: {selectedNeighbor.neighbor_intf}</div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Platform: {selectedNeighbor.platform}</div>
                </div>

                <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.25rem' }}>
                  <input 
                    type="checkbox" 
                    id="use_current_credentials"
                    style={{ width: 'auto', marginBottom: 0 }}
                    checked={neighborForm.use_current_credentials} 
                    onChange={e => setNeighborForm({ ...neighborForm, use_current_credentials: e.target.checked })} 
                  />
                  <label htmlFor="use_current_credentials" style={{ marginBottom: 0, userSelect: 'none', cursor: 'pointer' }}>Use current session credentials</label>
                </div>

                {!neighborForm.use_current_credentials && (
                  <>
                    <div className="form-group">
                      <label>Username</label>
                      <input 
                        type="text" 
                        className="form-control" 
                        value={neighborForm.username} 
                        onChange={e => setNeighborForm({ ...neighborForm, username: e.target.value })} 
                        required 
                      />
                    </div>
                    <div className="form-group">
                      <label>Password</label>
                      <input 
                        type="password" 
                        className="form-control" 
                        value={neighborForm.password} 
                        onChange={e => setNeighborForm({ ...neighborForm, password: e.target.value })} 
                        required 
                      />
                    </div>
                    <div className="form-group">
                      <label>Enable Secret (Optional)</label>
                      <input 
                        type="password" 
                        className="form-control" 
                        value={neighborForm.secret} 
                        onChange={e => setNeighborForm({ ...neighborForm, secret: e.target.value })} 
                      />
                    </div>
                  </>
                )}

                <button type="submit" className="btn-primary" disabled={updating} style={{ width: '100%', justifyContent: 'center' }}>
                  {updating ? 'Connecting...' : `SSH Connect`}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
      <div className="dashboard-layout">
        {/* Left Sidebar */}
        <aside className="sidebar">
          <div className="widget">
            <h3><Server size={16} /> Switch Facts</h3>
            <div className="fact-row"><span className="fact-label">Hostname</span><span className="fact-value">{dashboardData.facts?.hostname || '-'}</span></div>
            <div className="fact-row"><span className="fact-label">OS Version</span><span className="fact-value">{dashboardData.facts?.version || '-'}</span></div>
            <div className="fact-row"><span className="fact-label">Uptime</span><span className="fact-value">{dashboardData.facts?.uptime || '-'}</span></div>
            <div className="fact-row"><span className="fact-label">Model</span><span className="fact-value">{dashboardData.facts?.model || '-'}</span></div>
            <div className="fact-row"><span className="fact-label">Base MAC</span><span className="fact-value">{dashboardData.facts?.mac || '-'}</span></div>
            <div className="fact-row"><span className="fact-label">Serial Number</span><span className="fact-value">{dashboardData.facts?.serial || '-'}</span></div>
          </div>

          <div className="widget">
            <h3><Network size={16} /> CDP/LLDP Neighbors</h3>
            {(!dashboardData.neighbors || dashboardData.neighbors.length === 0) ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>No neighbors detected.</p>
            ) : (
              dashboardData.neighbors.map((n, i) => (
                <div key={i} style={{ marginBottom: '0.5rem', paddingBottom: '0.5rem', borderBottom: '1px solid var(--border-color)', fontSize: '0.875rem' }}>
                  <div style={{ fontWeight: 600, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>{n.neighbor}</span>
                    {n.mgmt_ip && (
                      <button 
                        className="btn-link" 
                        style={{ fontSize: '0.725rem', padding: '2px 6px', display: 'flex', alignItems: 'center', gap: '4px', background: 'rgba(37,99,235,0.2)', border: 'none', borderRadius: '4px', color: 'var(--primary)', cursor: 'pointer', fontWeight: 'bold' }}
                        onClick={() => handleNeighborConnect(n)}
                        title={`SSH to ${n.mgmt_ip}`}
                      >
                        <LogIn size={10} /> SSH
                      </button>
                    )}
                  </div>
                  <div style={{ color: 'var(--text-muted)' }}>{n.local_intf} → {n.neighbor_intf}</div>
                  {n.mgmt_ip && <div style={{ color: 'var(--primary)', fontSize: '0.8rem', fontWeight: '500', marginTop: '2px' }}>IP: {n.mgmt_ip}</div>}
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>{n.platform}</div>
                </div>
              ))
            )}
          </div>

          <div className="widget">
            <h3><PingIcon size={16} /> Ping / Traceroute</h3>
            <form onSubmit={handlePing}>
              <div className="form-group" style={{ marginBottom: '0.5rem' }}>
                <input type="text" className="form-control" placeholder="IP or Hostname" value={pingTarget} onChange={e => setPingTarget(e.target.value)} />
              </div>
              <button type="submit" className="btn-secondary" style={{ width: '100%', justifyContent: 'center' }}>Run Ping</button>
            </form>
            {pingOutput && <div className="config-box" style={{ marginTop: '0.5rem', padding: '0.5rem', maxHeight: '100px' }}>{pingOutput}</div>}
          </div>

          <div className="widget">
            <h3><Terminal size={16} /> Action Logs</h3>
            <div style={{ maxHeight: '150px', overflowY: 'auto' }}>
              {logs.length === 0 ? <span style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>No recent actions</span> : 
                logs.map((l, i) => (
                  <div key={i} className="log-item">
                    <span className="log-time">{l.time}</span>
                    <span>{l.message}</span>
                  </div>
                ))
              }
            </div>
          </div>
        </aside>

        {/* Main Content Area */}
        <main>
          <div className="tabs">
            <button className={`tab ${activeTab === 'interfaces' ? 'active' : ''}`} onClick={() => setActiveTab('interfaces')}>Interfaces & Ports</button>
            <button className={`tab ${activeTab === 'vlans' ? 'active' : ''}`} onClick={() => setActiveTab('vlans')}>VLAN Manager</button>
            <button className={`tab ${activeTab === 'macarp' ? 'active' : ''}`} onClick={() => setActiveTab('macarp')}>MAC & ARP Tracker</button>
            <button className={`tab ${activeTab === 'topology' ? 'active' : ''}`} onClick={() => setActiveTab('topology')}>Network Topology</button>
            <button className={`tab ${activeTab === 'config' ? 'active' : ''}`} onClick={() => setActiveTab('config')}>Terminal & Config</button>
          </div>

          {error && <div className="alert error">{error}</div>}
          {loading && <div style={{ textAlign: 'center', padding: '3rem' }}><RefreshCw size={32} className="spin" style={{ margin: '0 auto 1rem', display: 'block' }}/> Syncing with switch...</div>}

          {/* TAB: INTERFACES */}
          {!loading && activeTab === 'interfaces' && (
            <div>
              {interfaces && interfaces.length > 0 && (
                <SwitchPanel 
                  interfaces={interfaces} 
                  model={dashboardData.facts?.model}
                  onPortClick={(portData) => toggleSelectInt(portData.port)} 
                />
              )}
              
              <div className="header-actions">
                <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                  {selectedInts.length > 0 && (
                    <button className="btn-primary" onClick={() => setShowEditModal(true)}>
                      <Settings size={16} /> Edit {selectedInts.length} Ports
                    </button>
                  )}
                </div>
                <button className="btn-secondary" onClick={fetchAllData}><RefreshCw size={14}/> Refresh</button>
              </div>

              <div className="table-container">
                <table>
                  <thead>
                    <tr>
                      <th><input type="checkbox" onChange={toggleSelectAll} checked={selectedInts.length === interfaces.length && interfaces.length > 0}/></th>
                      <th>Port</th>
                      <th>Name / Desc</th>
                      <th>Status</th>
                      <th>VLAN</th>
                      <th>Speed/Duplex</th>
                      <th>Type</th>
                    </tr>
                  </thead>
                  <tbody>
                    {interfaces.map((intf, idx) => (
                      <tr key={idx} style={{ background: selectedInts.includes(intf.port) ? 'rgba(37,99,235,0.1)' : '' }}>
                        <td><input type="checkbox" checked={selectedInts.includes(intf.port)} onChange={() => toggleSelectInt(intf.port)} /></td>
                        <td style={{ fontWeight: 500, color: 'white' }}>
                          {intf.port}
                          {isUplink(intf.port) && <div className="badge uplink" style={{ marginLeft: '0.5rem' }}>🔗 Uplink</div>}
                          {(() => {
                            const neighbor = dashboardData.neighbors?.find(n => matchesInterface(n.local_intf, intf.port));
                            if (neighbor) {
                              return (
                                <div style={{ fontSize: '0.75rem', marginTop: '0.25rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <span>🔗 {neighbor.neighbor}</span>
                                  {neighbor.mgmt_ip && (
                                    <button 
                                      className="btn-link" 
                                      style={{ padding: '1px 5px', fontSize: '0.675rem', background: 'rgba(37,99,235,0.2)', border: 'none', borderRadius: '3px', color: 'var(--primary)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '2px', fontWeight: 'bold' }}
                                      onClick={() => handleNeighborConnect(neighbor)}
                                    >
                                      SSH ({neighbor.mgmt_ip})
                                    </button>
                                  )}
                                </div>
                              );
                            }
                            return null;
                          })()}
                        </td>
                        <td>{intf.name || '-'}</td>
                        <td><span className={`badge ${intf.status.toLowerCase()}`}>{intf.status}</span></td>
                        <td>
                          {intf.vlan}
                          {getVlanName(intf.vlan) && <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', display: 'block' }}>{getVlanName(intf.vlan)}</span>}
                        </td>
                        <td>{intf.speed} / {intf.duplex}</td>
                        <td>{intf.type}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB: VLANS */}
          {!loading && activeTab === 'vlans' && (
            <div>
              <div className="header-actions">
                <button className="btn-primary" onClick={() => { setVlanForm({vlan_id: '', name: ''}); setShowVlanModal(true); }}>
                  <Edit3 size={16} /> Create VLAN
                </button>
                <button className="btn-secondary" onClick={fetchAllData}><RefreshCw size={14}/> Refresh</button>
              </div>

              <div className="table-container">
                <table>
                  <thead>
                    <tr>
                      <th>VLAN ID</th>
                      <th>Name</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(dashboardData.vlans || []).map((v, i) => (
                      <tr key={i}>
                        <td>{v.id}</td>
                        <td>{v.name}</td>
                        <td>
                          <span style={{ 
                            padding: '0.25rem 0.5rem', 
                            borderRadius: '1rem', 
                            fontSize: '0.75rem', 
                            backgroundColor: v.status === 'active' ? 'var(--success)' : 'var(--danger)',
                            color: '#fff'
                          }}>
                            {v.status}
                          </span>
                        </td>
                        <td>
                          <button className="btn-secondary" style={{ padding: '0.25rem 0.5rem', marginRight: '0.5rem', fontSize: '0.75rem' }} onClick={() => { setVlanForm({vlan_id: v.id, name: v.name}); setShowVlanModal(true); }}>
                            Edit
                          </button>
                          <button className="btn-secondary" style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem', color: 'var(--danger)', borderColor: 'var(--danger)' }} onClick={() => handleVlanDelete(v.id)}>
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB: MAC/ARP */}
          {!loading && activeTab === 'macarp' && (
            <div>
              <div className="header-actions">
                <div className="form-group" style={{ flex: 1, maxWidth: '400px', marginBottom: 0 }}>
                  <div style={{ position: 'relative' }}>
                    <Search size={16} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--text-muted)' }} />
                    <input type="text" className="form-control" style={{ paddingLeft: '2rem' }} placeholder="Search IP, MAC, or Port..." value={macSearch} onChange={e => setMacSearch(e.target.value)} />
                  </div>
                </div>
                <button className="btn-secondary" onClick={fetchAllData}><RefreshCw size={14}/> Refresh</button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2rem' }}>
                <div className="table-container" style={{ maxHeight: '500px' }}>
                  <h3 style={{ padding: '1rem', margin: 0, background: 'rgba(0,0,0,0.2)' }}>MAC Address Table</h3>
                  <table>
                    <thead><tr><th>MAC Address</th><th>VLAN</th><th>Port</th><th>Type</th></tr></thead>
                    <tbody>
                      {filteredMacs.map((m, i) => (
                        <tr key={i}><td>{m.mac}</td><td>{m.vlan}</td><td>{m.port}</td><td>{m.type}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="table-container" style={{ maxHeight: '500px' }}>
                  <h3 style={{ padding: '1rem', margin: 0, background: 'rgba(0,0,0,0.2)' }}>ARP Table</h3>
                  <table>
                    <thead><tr><th>IP Address</th><th>MAC Address</th><th>VLAN</th></tr></thead>
                    <tbody>
                      {filteredArps.map((a, i) => (
                        <tr key={i}><td>{a.ip}</td><td>{a.mac}</td><td>{a.vlan}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB: TOPOLOGY */}
          {!loading && activeTab === 'topology' && (
            <div className="widget" style={{ minHeight: '600px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <h2 style={{ marginBottom: '2rem' }}>Network Topology (CDP/LLDP Neighbors)</h2>
              {(!dashboardData.neighbors || dashboardData.neighbors.length === 0) ? (
                <p>No neighbors found to draw topology.</p>
              ) : (
                <svg width="800" height="600" style={{ background: 'var(--bg-main)', borderRadius: '12px', border: '1px solid var(--border-color)', maxWidth: '100%' }}>
                  {dashboardData.neighbors.map((n, i) => {
                    const angle = (i / dashboardData.neighbors.length) * 2 * Math.PI;
                    const radius = 240;
                    const cx = 400 + radius * Math.cos(angle);
                    const cy = 300 + radius * Math.sin(angle);
                    
                    const formatIntf = (name) => name.replace('GigabitEthernet', 'Gi').replace('TenGigabitEthernet', 'Te').replace('TenGigE', 'Te').replace('FastEthernet', 'Fa');
                    
                    const lx = 400 + 80 * Math.cos(angle);
                    const ly = 300 + 80 * Math.sin(angle);
                    const rx = 400 + (radius - 50) * Math.cos(angle);
                    const ry = 300 + (radius - 50) * Math.sin(angle);

                    return (
                      <g key={i}>
                        <line x1="400" y1="300" x2={cx} y2={cy} stroke="var(--primary)" strokeWidth="2" strokeDasharray="5,5" />
                        
                        <text x={lx} y={ly - 8} fill="var(--text-main)" fontSize="11" fontWeight="bold" textAnchor="middle" style={{ textShadow: '0 0 5px var(--bg-main), 0 0 5px var(--bg-main)' }}>
                          {formatIntf(n.local_intf)}
                        </text>
                        <text x={rx} y={ry - 8} fill="var(--text-main)" fontSize="11" fontWeight="bold" textAnchor="middle" style={{ textShadow: '0 0 5px var(--bg-main), 0 0 5px var(--bg-main)' }}>
                          {formatIntf(n.neighbor_intf)}
                        </text>

                        <circle 
                          cx={cx} 
                          cy={cy} 
                          r="35" 
                          fill="var(--bg-widget)" 
                          stroke="var(--primary)" 
                          strokeWidth="3" 
                          style={{ cursor: n.mgmt_ip ? 'pointer' : 'default' }}
                          onClick={() => n.mgmt_ip && handleNeighborConnect(n)}
                        />
                        
                        <text x={cx} y={cy - 45} fill="var(--text-main)" fontSize="13" fontWeight="bold" textAnchor="middle" style={{ textShadow: '0 0 3px var(--bg-main)' }}>
                          {n.neighbor.split('.')[0]}
                        </text>

                        {n.mgmt_ip ? (
                          <>
                            <text 
                              x={cx} 
                              y={cy - 3} 
                              fill="var(--text-main)" 
                              fontSize="9" 
                              fontWeight="bold" 
                              textAnchor="middle"
                              style={{ cursor: 'pointer' }}
                              onClick={() => handleNeighborConnect(n)}
                            >
                              {n.mgmt_ip}
                            </text>
                            <text 
                              x={cx} 
                              y={cy + 11} 
                              fill="var(--primary)" 
                              fontSize="9" 
                              fontWeight="bold" 
                              textAnchor="middle"
                              style={{ cursor: 'pointer' }}
                              onClick={() => handleNeighborConnect(n)}
                            >
                              SSH ⚡
                            </text>
                          </>
                        ) : (
                          <text x={cx} y={cy + 5} fill="var(--text-muted)" fontSize="10" textAnchor="middle">
                            No IP
                          </text>
                        )}

                        <text x={cx} y={cy + 55} fill="var(--text-muted)" fontSize="11" textAnchor="middle">
                          {n.platform.split(' ')[0] || 'Switch'}
                        </text>
                      </g>
                    );
                  })}
                  
                  <circle cx="400" cy="300" r="45" fill="var(--primary)" stroke="var(--bg-widget)" strokeWidth="5" />
                  <text x="400" y="300" fill="#fff" fontSize="12" textAnchor="middle" dominantBaseline="middle">
                    This Switch
                  </text>
                  <text x="400" y="370" fill="var(--text-main)" fontSize="16" fontWeight="bold" textAnchor="middle" style={{ textShadow: '0 0 5px var(--bg-main)' }}>
                    {dashboardData.facts?.hostname || 'Central'}
                  </text>
                </svg>
              )}
            </div>
          )}

          {/* TAB: TERMINAL / CONFIG */}
          {!loading && activeTab === 'config' && (
            <div>
              <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem' }}>
                <button className="btn-secondary" onClick={handleBackup}><Download size={16}/> Download Backup</button>
                <button className="btn-primary" style={{ width: 'auto' }} onClick={() => setShowRestoreModal(true)}><Upload size={16}/> Import Config</button>
              </div>

              <div className="widget" style={{ marginBottom: '2rem' }}>
                <form onSubmit={e => { e.preventDefault(); performAction('custom', customCommand); setShowSuggestions(false); }} style={{ display: 'flex', gap: '1rem', alignItems: 'flex-end' }}>
                   <div className="form-group autocomplete-container" style={{ marginBottom: 0 }}>
                     <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}><Terminal size={14} /> Run Custom Command (Press Tab to autocomplete)</label>
                     <input 
                       type="text" 
                       className="form-control" 
                       placeholder="e.g. show version"
                       value={customCommand}
                       onChange={handleCommandChange}
                       onKeyDown={handleKeyDown}
                       onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
                       onFocus={handleCommandChange}
                     />
                     {showSuggestions && (
                       <div className="suggestions-list">
                         {suggestions.map((s, i) => (
                           <div key={i} className="suggestion-item" onClick={() => { setCustomCommand(s); setShowSuggestions(false); }}>{s}</div>
                         ))}
                       </div>
                     )}
                   </div>
                   <button type="submit" className="btn-primary" style={{ width: 'auto', padding: '0.75rem 1.5rem' }} disabled={loading || !customCommand}>Execute</button>
                </form>
                {commandOutput && <div className="config-box" style={{ marginTop: '1rem' }}>{commandOutput}</div>}
              </div>
            </div>
          )}

        </main>
      </div>

      {/* Bulk Edit Modal */}
      {showEditModal && (
        <div className="modal-overlay" onClick={() => setShowEditModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Bulk Configure {selectedInts.length} Ports</h3>
              <button className="close-btn" onClick={() => setShowEditModal(false)}>&times;</button>
            </div>
            <div className="modal-body">
              <p style={{ marginBottom: '1rem', fontSize: '0.875rem', color: 'var(--text-muted)' }}>
                Fields left blank will not be modified.
              </p>
              <form onSubmit={submitBulkUpdate}>
                <div className="form-group">
                  <label>Description</label>
                  <input type="text" className="form-control" value={intForm.description} onChange={e => setIntForm({...intForm, description: e.target.value})} placeholder="e.g. Cameras" />
                </div>
                <div className="form-group">
                  <label>Status</label>
                  <select className="form-control" value={intForm.status} onChange={e => setIntForm({...intForm, status: e.target.value})}>
                    <option value="">-- No Change --</option>
                    <option value="up">Enabled (no shutdown)</option>
                    <option value="down">Disabled (shutdown)</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Access VLAN</label>
                  <select className="form-control" value={intForm.access_vlan} onChange={e => setIntForm({...intForm, access_vlan: e.target.value})}>
                    <option value="">-- No Change --</option>
                    {(dashboardData.vlans || []).map(v => (
                      <option key={v.id} value={v.id}>VLAN {v.id}{v.name ? ` - ${v.name}` : ''}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label>PoE (Power Inline)</label>
                  <select className="form-control" value={intForm.poe} onChange={e => setIntForm({...intForm, poe: e.target.value})}>
                    <option value="">-- No Change --</option>
                    <option value="auto">Auto</option>
                    <option value="never">Never (Disabled)</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Port Security</label>
                  <select className="form-control" value={intForm.port_security} onChange={e => setIntForm({...intForm, port_security: e.target.value})}>
                    <option value="">-- No Change --</option>
                    <option value="enable">Enable (Sticky MAC)</option>
                    <option value="disable">Disable</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Apply Macro</label>
                  <input type="text" className="form-control" value={intForm.macro} onChange={e => setIntForm({...intForm, macro: e.target.value})} placeholder="e.g. NAC_USER" />
                </div>
                <div className="modal-footer">
                  <button type="button" className="btn-secondary" onClick={() => setShowEditModal(false)}>Cancel</button>
                  <button type="submit" className="btn-primary" style={{ width: 'auto' }} disabled={updating}>{updating ? 'Applying...' : 'Apply Changes'}</button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Restore/Import Modal */}
      {showRestoreModal && (
        <div className="modal-overlay" onClick={() => setShowRestoreModal(false)}>
          <div className="modal-content large" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Import Configuration</h3>
              <button className="close-btn" onClick={() => setShowRestoreModal(false)}>&times;</button>
            </div>
            <div className="modal-body">
              <div className="alert warning" style={{ background: 'rgba(245, 158, 11, 0.1)', borderColor: 'var(--warning)', color: '#fcd34d' }}>
                <strong>Warning:</strong> Pasting a full config that changes Management IP or Ports may disconnect your session.
              </div>
              <p style={{ marginBottom: '0.5rem' }}>Paste IOS commands below to apply them sequentially:</p>
              <textarea 
                className="form-control" 
                style={{ minHeight: '300px', fontFamily: 'monospace' }} 
                value={restoreText}
                onChange={e => setRestoreText(e.target.value)}
                placeholder="interface GigabitEthernet0/1&#10; description Uplink&#10; exit"
              />
            </div>
            <div className="modal-footer">
              <button type="button" className="btn-secondary" onClick={() => setShowRestoreModal(false)}>Cancel</button>
              <button type="button" className="btn-primary" style={{ width: 'auto' }} onClick={handleRestore} disabled={updating || !restoreText}>{updating ? 'Pushing...' : 'Push Configuration'}</button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        .spin { animation: spin 1s linear infinite; }
        @keyframes spin { 100% { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}
