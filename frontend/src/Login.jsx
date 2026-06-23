import React, { useState, useEffect, useRef } from 'react';
import axios from './api';
import { useNavigate } from 'react-router-dom';
import { Terminal, Lock, User, Server, Cpu, Bookmark, Trash2, LogIn, MapPin, Upload, Download } from 'lucide-react';

export default function Login() {
  const [formData, setFormData] = useState({
    name: '', // For saving
    connection_type: 'ssh',
    host: '',
    port: '22',
    username: '',
    password: '',
    secret: '',
    location: ''
  });
  const [saveDevice, setSaveDevice] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [savedDevices, setSavedDevices] = useState([]);
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  useEffect(() => {
    fetchSavedDevices();
  }, []);

  const fetchSavedDevices = async () => {
    try {
      const res = await axios.get('http://localhost:8000/api/devices');
      setSavedDevices(res.data.devices || []);
    } catch (e) {
      console.error(e);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const json = JSON.parse(event.target.result);
        if (!Array.isArray(json)) throw new Error("JSON must be an array of devices.");
        
        await axios.post('http://localhost:8000/api/devices/import', json);
        fetchSavedDevices();
        alert("Cihazlar başarıyla eklendi!");
      } catch (err) {
        alert("Import hatası: Geçersiz JSON veya API hatası.");
      }
    };
    reader.readAsText(file);
    e.target.value = null; // reset
  };

  const downloadSampleTemplate = () => {
    const sampleData = [
      {
        name: "Ankara A Bina 2. Kat Dağıtım",
        connection_type: "ssh",
        host: "192.168.10.11",
        port: 22,
        username: "admin",
        password: "CiscoPassword123",
        secret: "EnableSecret123",
        location: "Ankara A Bina 2 Kat"
      }
    ];
    const blob = new Blob([JSON.stringify(sampleData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'sample_inventory.json';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleTypeChange = (type) => {
    setFormData({
      ...formData,
      connection_type: type,
      host: type === 'serial' ? 'COM3' : '',
      port: type === 'serial' ? '9600' : '22',
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const payload = { ...formData, port: parseInt(formData.port) };
      
      if (saveDevice) {
        if (!formData.name) payload.name = formData.host;
        await axios.post('http://localhost:8000/api/devices', payload);
      }

      const response = await axios.post('http://localhost:8000/api/connect', payload);
      
      if (response.data.success) {
        localStorage.setItem('sessionId', response.data.session_id);
        localStorage.setItem('hostname', response.data.hostname);
        navigate('/dashboard');
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Connection failed');
    } finally {
      setLoading(false);
    }
  };

  const connectSaved = async (device) => {
    setLoading(true);
    setError('');
    try {
      const response = await axios.post(`http://localhost:8000/api/connect/saved/${device.id}`);
      if (response.data.success) {
        localStorage.setItem('sessionId', response.data.session_id);
        localStorage.setItem('hostname', response.data.hostname);
        navigate('/dashboard');
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to connect to saved device');
    } finally {
      setLoading(false);
    }
  };

  const deleteSaved = async (e, id) => {
    e.stopPropagation();
    if (!window.confirm("Delete this saved device?")) return;
    try {
      await axios.delete(`http://localhost:8000/api/devices/${id}`);
      fetchSavedDevices();
    } catch (err) {
      console.error("Failed to delete", err);
    }
  };

  return (
    <div className="login-wrapper" style={{ flexDirection: 'column', gap: '2rem' }}>
      <div style={{ maxWidth: '800px', width: '100%' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h3 style={{ color: 'var(--text-main)', margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Bookmark size={20} color="var(--primary)" /> Saved Devices
          </h3>
          {savedDevices.length > 0 && (
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button className="btn-secondary" onClick={downloadSampleTemplate} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Download size={14} /> Download Template
              </button>
              <button className="btn-secondary" onClick={() => fileInputRef.current.click()} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Upload size={14} /> Import JSON
              </button>
            </div>
          )}
          <input type="file" ref={fileInputRef} onChange={handleFileUpload} accept=".json" style={{ display: 'none' }} />
        </div>
        
        {savedDevices.length === 0 ? (
          <div className="widget" style={{ textAlign: 'center', padding: '2rem', border: '1px dashed var(--border-color)', background: 'transparent' }}>
            <p style={{ color: 'var(--text-muted)', marginBottom: '1.25rem' }}>No saved devices in your inventory yet.</p>
            <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center' }}>
              <button className="btn-secondary" onClick={downloadSampleTemplate} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Download size={14} /> Download Template
              </button>
              <button className="btn-primary" onClick={() => fileInputRef.current.click()} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Upload size={14} /> Import Switch List (JSON)
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '1rem' }}>
            {savedDevices.map(d => (
              <div key={d.id} className="widget" style={{ cursor: 'pointer', position: 'relative', padding: '1rem', transition: 'all 0.2s' }} onClick={() => connectSaved(d)} onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--primary)'} onMouseLeave={e => e.currentTarget.style.borderColor = 'var(--border-color)'}>
                <div style={{ fontWeight: '600', fontSize: '1rem', marginBottom: '0.25rem', color: 'var(--text-main)' }}>{d.name}</div>
                <div style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>{d.connection_type.toUpperCase()} - {d.host}:{d.port}</div>
                {d.location && (
                  <div style={{ fontSize: '0.75rem', color: 'var(--primary)', marginTop: '0.25rem', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <MapPin size={10} /> {d.location}
                  </div>
                )}
                
                <button 
                  onClick={(e) => deleteSaved(e, d.id)}
                  style={{ position: 'absolute', top: '1rem', right: '1rem', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
                >
                  <Trash2 size={16} />
                </button>
                <div style={{ marginTop: '1rem' }}>
                  <button className="btn-secondary" style={{ width: '100%', justifyContent: 'center', fontSize: '0.75rem', padding: '0.5rem' }}>
                    <LogIn size={14} /> Connect
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="login-card">
        <h2>
          <Terminal size={24} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '8px', color: 'var(--primary)' }} />
          Manual Connect
        </h2>
        
        {error && <div className="alert error">{error}</div>}

        <div className="connection-tabs" style={{ display: 'flex', marginBottom: '1.5rem', gap: '0.5rem' }}>
          <button 
            type="button" 
            className={`tab-btn ${formData.connection_type === 'ssh' ? 'active' : ''}`}
            onClick={() => handleTypeChange('ssh')}
            style={{ flex: 1, padding: '0.5rem', borderRadius: '0.5rem', border: '1px solid var(--border-color)', background: formData.connection_type === 'ssh' ? 'var(--primary)' : 'transparent', color: formData.connection_type === 'ssh' ? 'white' : 'var(--text-muted)', cursor: 'pointer', transition: 'all 0.2s' }}
          >
            <Server size={16} style={{ display: 'inline', marginRight: '4px', verticalAlign: 'text-bottom' }} /> SSH
          </button>
          <button 
            type="button" 
            className={`tab-btn ${formData.connection_type === 'serial' ? 'active' : ''}`}
            onClick={() => handleTypeChange('serial')}
            style={{ flex: 1, padding: '0.5rem', borderRadius: '0.5rem', border: '1px solid var(--border-color)', background: formData.connection_type === 'serial' ? 'var(--primary)' : 'transparent', color: formData.connection_type === 'serial' ? 'white' : 'var(--text-muted)', cursor: 'pointer', transition: 'all 0.2s' }}
          >
            <Cpu size={16} style={{ display: 'inline', marginRight: '4px', verticalAlign: 'text-bottom' }} /> Console (Serial)
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>{formData.connection_type === 'ssh' ? 'IP Address / Hostname' : 'COM Port'}</label>
            <div style={{ position: 'relative' }}>
              <Server size={18} style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--text-muted)' }} />
              <input 
                type="text" 
                className="form-control" 
                name="host" 
                placeholder={formData.connection_type === 'ssh' ? "192.168.1.1" : "COM3"}
                style={{ paddingLeft: '36px' }}
                value={formData.host}
                onChange={handleChange}
                required 
              />
            </div>
          </div>

          <div className="form-group">
            <label>{formData.connection_type === 'ssh' ? 'Port' : 'Baudrate'}</label>
            <input 
              type="number" 
              className="form-control" 
              name="port" 
              value={formData.port}
              onChange={handleChange}
              required 
            />
          </div>

          <div className="form-group">
            <label>Username</label>
            <div style={{ position: 'relative' }}>
              <User size={18} style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--text-muted)' }} />
              <input 
                type="text" 
                className="form-control" 
                name="username" 
                style={{ paddingLeft: '36px' }}
                value={formData.username}
                onChange={handleChange}
                required={formData.connection_type === 'ssh'} 
              />
            </div>
          </div>

          <div className="form-group">
            <label>Password</label>
            <div style={{ position: 'relative' }}>
              <Lock size={18} style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--text-muted)' }} />
              <input 
                type="password" 
                className="form-control" 
                name="password" 
                style={{ paddingLeft: '36px' }}
                value={formData.password}
                onChange={handleChange}
                required={formData.connection_type === 'ssh'} 
              />
            </div>
          </div>

          <div className="form-group" style={{ marginBottom: '1rem' }}>
            <label>Enable Secret (Optional)</label>
            <div style={{ position: 'relative' }}>
              <Lock size={18} style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--text-muted)' }} />
              <input 
                type="password" 
                className="form-control" 
                name="secret" 
                placeholder="Required for config changes"
                style={{ paddingLeft: '36px' }}
                value={formData.secret}
                onChange={handleChange}
              />
            </div>
          </div>

          <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: saveDevice ? '0.5rem' : '2rem' }}>
            <input 
              type="checkbox" 
              id="saveDevice" 
              checked={saveDevice} 
              onChange={e => setSaveDevice(e.target.checked)} 
            />
            <label htmlFor="saveDevice" style={{ margin: 0, cursor: 'pointer' }}>Save device for fast-switching</label>
          </div>

          {saveDevice && (
            <>
              <div className="form-group" style={{ marginBottom: '1rem' }}>
                <label>Device Name (Alias)</label>
                <input 
                  type="text" 
                  className="form-control" 
                  name="name" 
                  placeholder="e.g. Core Switch 1"
                  value={formData.name}
                  onChange={handleChange}
                  required 
                />
              </div>
              <div className="form-group" style={{ marginBottom: '2rem' }}>
                <label>Location</label>
                <div style={{ position: 'relative' }}>
                  <MapPin size={18} style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--text-muted)' }} />
                  <input 
                    type="text" 
                    className="form-control" 
                    name="location" 
                    placeholder="e.g. Ankara A Bina 2 Kat"
                    style={{ paddingLeft: '36px' }}
                    value={formData.location}
                    onChange={handleChange}
                  />
                </div>
              </div>
            </>
          )}

          <button type="submit" className="btn-primary" disabled={loading}>
            {loading ? 'Connecting...' : 'Connect to Switch'}
          </button>
        </form>
      </div>
    </div>
  );
}
