import React, { useState } from 'react';
import { ArrowUp, ArrowDown } from 'lucide-react';

export default function SwitchPanel({ interfaces, model, onPortClick }) {
  // Separate into regular access ports and uplink ports
  const accessPorts = interfaces.filter(p => !p.port.includes('TenGigabit'));
  const uplinkPorts = interfaces.filter(p => p.port.includes('TenGigabit'));

  // Sort them so they are logically ordered (1 to 24)
  const sortPorts = (ports) => {
    return [...ports].sort((a, b) => {
      const numA = parseInt(a.port.match(/\d+/g).pop());
      const numB = parseInt(b.port.match(/\d+/g).pop());
      return numA - numB;
    });
  };

  const sortedAccess = sortPorts(accessPorts);
  const sortedUplinks = sortPorts(uplinkPorts);

  // For access ports, Cisco often uses Top = Odd, Bottom = Even
  const topPorts = sortedAccess.filter((_, i) => i % 2 === 0); // 0, 2, 4... corresponds to Port 1, 3, 5...
  const bottomPorts = sortedAccess.filter((_, i) => i % 2 !== 0); // 1, 3, 5... corresponds to Port 2, 4, 6...

  const getPortColor = (status, vlan) => {
    if (status === 'up') {
      if (vlan === 'trunk') return 'var(--primary)'; // Blue for trunk/uplink
      return 'var(--success)'; // Green for access up
    }
    if (status === 'down') return 'var(--danger)'; // Red for down
    return 'var(--border-color)'; // Gray for disabled/admin down
  };

  const PortNode = ({ portData, isUplink }) => {
    const portNum = portData.port.match(/\d+/g).pop();
    const color = getPortColor(portData.status, portData.vlan);
    const isTrunk = portData.vlan === 'trunk';

    return (
      <div 
        className={`switch-port ${isUplink ? 'uplink' : ''}`}
        style={{ borderColor: color }}
        onClick={() => onPortClick(portData)}
        title={`${portData.port} - ${portData.status.toUpperCase()}\nVLAN: ${portData.vlan}\nDesc: ${portData.name || 'None'}`}
      >
        <div className="port-led" style={{ backgroundColor: color, boxShadow: `0 0 5px ${color}` }}></div>
        <div className="port-number">{portNum}</div>
        {isTrunk && <div className="port-trunk-indicator">T</div>}
      </div>
    );
  };

  return (
    <div className="switch-panel-container">
      <div className="switch-chassis">
        <div className="switch-logo-area">
          <div className="cisco-logo-mock">CISCO</div>
          <div className="model-name">{model || 'Catalyst 3850'}</div>
        </div>
        <div className="ports-area">
          {/* Access Ports */}
          <div className="access-ports-block">
            <div className="port-row">
              {topPorts.map(p => <PortNode key={p.port} portData={p} />)}
            </div>
            <div className="port-row">
              {bottomPorts.map(p => <PortNode key={p.port} portData={p} />)}
            </div>
          </div>

          {/* Uplinks */}
          <div className="uplink-ports-block">
            <div className="port-row">
              {sortedUplinks.map(p => <PortNode key={p.port} portData={p} isUplink={true} />)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
