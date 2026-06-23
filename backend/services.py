import re
import uuid
from netmiko import ConnectHandler
from typing import Dict, Any

# Fake data for testing
MOCK_INTERFACES = []
for i in range(1, 25):
    status = "up" if i % 3 != 0 else ("down" if i % 2 == 0 else "disabled")
    vlan = "10" if i < 10 else ("20" if i < 20 else "1")
    MOCK_INTERFACES.append({
        "port": f"GigabitEthernet0/{i}",
        "name": f"PC-{i}" if status == "up" else "",
        "status": status,
        "vlan": vlan,
        "duplex": "auto",
        "speed": "auto",
        "type": "10/100/1000BaseTX"
    })
for i in range(1, 5):
    MOCK_INTERFACES.append({
        "port": f"TenGigabitEthernet1/{i}",
        "name": f"Uplink {i}",
        "status": "up" if i == 1 else "down",
        "vlan": "trunk",
        "duplex": "full",
        "speed": "10G",
        "type": "10GBase-SR"
    })

MOCK_NEIGHBORS = [
    {"local_intf": "TenGigabitEthernet1/1", "neighbor": "Core-Switch-01", "neighbor_intf": "TenGigE1/1", "platform": "cisco WS-C3850-24T", "mgmt_ip": "192.168.1.10"},
]

MOCK_FACTS = {
    "hostname": "Mock-Switch-01",
    "version": "15.2(4)E6",
    "uptime": "2 weeks, 4 days, 1 hour, 12 minutes",
    "serial": "FDO12345678",
    "mac": "00:11:22:33:44:55"
}

MOCK_VLANS = [
    {"id": "1", "name": "default", "status": "active"},
    {"id": "10", "name": "Servers", "status": "active"},
    {"id": "20", "name": "Printers", "status": "active"},
]

MOCK_MAC_TABLE = [
    {"mac": "aa:bb:cc:dd:ee:01", "vlan": "10", "port": "GigabitEthernet0/2", "type": "DYNAMIC"},
    {"mac": "aa:bb:cc:dd:ee:02", "vlan": "20", "port": "GigabitEthernet0/5", "type": "DYNAMIC"},
]

MOCK_ARP_TABLE = [
    {"ip": "192.168.10.10", "mac": "aa:bb:cc:dd:ee:01", "vlan": "10"},
    {"ip": "192.168.20.50", "mac": "aa:bb:cc:dd:ee:02", "vlan": "20"},
]

MOCK_CONFIG = """!
version 15.2
hostname Mock-Switch-01
!
interface GigabitEthernet0/1
 description Uplink to Core
 switchport mode trunk
!
interface GigabitEthernet0/2
 description Server 1
 switchport access vlan 10
 switchport mode access
!
interface GigabitEthernet0/3
 description Server 2
 shutdown
 switchport access vlan 10
 switchport mode access
!
line vty 0 4
 login local
 transport input ssh
!
end
"""

def parse_cdp_neighbors_detail(raw_output: str):
    if not raw_output or "Device ID" not in raw_output:
        return []
        
    neighbors = []
    # Cisco device details are separated by dashes
    entries = raw_output.split("-------------------------")
    for entry in entries:
        if not entry.strip():
            continue
            
        neighbor = None
        mgmt_ip = None
        local_intf = None
        neighbor_intf = None
        platform = None
        
        for line in entry.splitlines():
            line = line.strip()
            if line.startswith("Device ID:"):
                neighbor = line.replace("Device ID:", "").strip()
            elif line.startswith("IP address:"):
                mgmt_ip = line.replace("IP address:", "").strip()
            elif line.startswith("Platform:"):
                parts = line.split(",")
                platform = parts[0].replace("Platform:", "").strip()
            elif line.startswith("Interface:"):
                parts = line.split("Port ID (outgoing port):")
                if len(parts) > 1:
                    neighbor_intf = parts[1].strip()
                local_part = parts[0].replace("Interface:", "").strip()
                if local_part.endswith(","):
                    local_part = local_part[:-1].strip()
                local_intf = local_part
                
        if neighbor and local_intf:
            neighbors.append({
                "neighbor": neighbor,
                "mgmt_ip": mgmt_ip or "",
                "local_intf": local_intf,
                "neighbor_intf": neighbor_intf or "",
                "platform": platform or ""
            })
    return neighbors

def parse_lldp_neighbors_detail(raw_output: str):
    if not raw_output or ("Local Interface" not in raw_output and "System Name" not in raw_output):
        return []
        
    neighbors = []
    # Entries are usually separated by long lines of dashes
    entries = raw_output.split("------------------------------------------------------")
    for entry in entries:
        if not entry.strip():
            continue
            
        neighbor = None
        mgmt_ip = None
        local_intf = None
        neighbor_intf = None
        platform = None
        
        in_mgmt_addresses = False
        
        for line in entry.splitlines():
            line = line.strip()
            if line.startswith("Local Interface:"):
                local_intf = line.replace("Local Interface:", "").strip()
            elif line.startswith("System Name:"):
                neighbor = line.replace("System Name:", "").strip()
            elif line.startswith("Port id:"):
                neighbor_intf = line.replace("Port id:", "").strip()
            elif line.startswith("System Description:"):
                platform = line.replace("System Description:", "").strip()
            elif line.startswith("Management Addresses:") or line.startswith("Management Address:"):
                in_mgmt_addresses = True
            elif in_mgmt_addresses and line.startswith("IP:"):
                mgmt_ip = line.replace("IP:", "").strip()
                in_mgmt_addresses = False
            elif line.startswith("Chassis id:"):
                in_mgmt_addresses = False
                
        if neighbor and local_intf:
            neighbors.append({
                "neighbor": neighbor,
                "mgmt_ip": mgmt_ip or "",
                "local_intf": local_intf,
                "neighbor_intf": neighbor_intf or "",
                "platform": platform or ""
            })
    return neighbors


def normalize_show_version_output(raw_output):
    if isinstance(raw_output, list):
        if raw_output and isinstance(raw_output[0], dict):
            raw_output = raw_output[0]
        elif raw_output:
            raw_output = '\n'.join(str(item) for item in raw_output)

    if isinstance(raw_output, dict):
        facts = {}
        # Map TextFSM field names to standard names
        field_mapping = {
            'hostname': ['hostname', 'device_id'],
            'version': ['version', 'software_version'],
            'uptime': ['uptime', 'uptime_day'],
            'serial': ['serial', 'serial_number', 'processor_board_id'],
            'mac': ['mac', 'mac_address', 'base_mac'],
            'model': ['model', 'hardware', 'platform', 'product', 'model_name', 'device', 'hardware_type'],
        }
        
        for standard_key, possible_keys in field_mapping.items():
            for possible_key in possible_keys:
                if possible_key in raw_output and raw_output[possible_key]:
                    value = raw_output[possible_key]
                    if isinstance(value, (list, tuple)):
                        value = next((item for item in value if item), "")
                    facts[standard_key] = str(value).strip()
                    break
        
        return {k: v for k, v in facts.items() if v}

    text = raw_output if isinstance(raw_output, str) else ''
    facts = {
        'hostname': None,
        'version': None,
        'uptime': None,
        'mac': None,
        'serial': None,
        'model': None,
    }

    # Hostname and uptime line
    match = re.search(r'^(?P<hostname>\S+) uptime is (?P<uptime>.+)$', text, re.MULTILINE | re.IGNORECASE)
    if match:
        facts['hostname'] = match.group('hostname')
        facts['uptime'] = match.group('uptime').strip()

    # Version line
    match = re.search(
        r'(?:Cisco IOS(?: XE)? Software|IOS \(tm\).+? Software)[\s\S]*?\bVersion\s+(?P<version>[^,\s]+)',
        text,
        re.IGNORECASE,
    )
    if match:
        facts['version'] = match.group('version').strip()
    else:
        match = re.search(r'^Release\s+(?P<version>[^,\n]+)', text, re.MULTILINE | re.IGNORECASE)
        if match:
            facts['version'] = match.group('version').strip()

    # Serial number
    match = re.search(
        r'^\s*(?:System serial number|Processor board ID)\s*:?\s*(?P<serial>\S+)\s*$',
        text,
        re.MULTILINE | re.IGNORECASE,
    )
    if match:
        facts['serial'] = match.group('serial').strip()

    # Base MAC
    match = re.search(r'Base ethernet MAC Address\s*:\s*(?P<mac>[0-9A-Fa-f:.]+)', text, re.IGNORECASE)
    if match:
        facts['mac'] = match.group('mac').strip()

    # Model - match WS-CXXXX pattern
    match = re.search(r'(?:Cisco\s+)?(?P<model>WS-C[A-Za-z0-9-]+)(?:\s|,|\(|$)', text, re.IGNORECASE)
    if match:
        facts['model'] = match.group('model').strip()
    else:
        # Try alternate model format
        match = re.search(r'Model number\s*:\s*(?P<model>\S+)', text, re.IGNORECASE)
        if match:
            facts['model'] = match.group('model').strip()
        else:
            match = re.search(r'^cisco\s+(?P<model>[A-Za-z0-9-]+)\s+\(.+?\) processor', text, re.MULTILINE | re.IGNORECASE)
            if match:
                facts['model'] = match.group('model').strip()

    # Fallback hostname from prompt style
    if not facts['hostname']:
        match = re.search(r'^(?P<hostname>\S+)#', text, re.MULTILINE)
        if match:
            facts['hostname'] = match.group('hostname')

    return {k: v for k, v in facts.items() if v is not None}

class SwitchManager:
    def __init__(self):
        self.connections: Dict[str, Any] = {}
        self.session_credentials: Dict[str, dict] = {}
        self.session_facts: Dict[str, dict] = {}
        self.connection_info: Dict[str, dict] = {}
        self.mock_interfaces = {intf["port"]: intf for intf in MOCK_INTERFACES}

    def _get_serial_session_by_port(self, port_name: str):
        for session_id, info in self.connection_info.items():
            serial_settings = info.get("serial_settings")
            if serial_settings and serial_settings.get("port") == port_name:
                return session_id
        return None

    def connect(self, connection_type, host, port, username, password, secret, device_type="cisco_ios"):
        if connection_type == "serial":
            existing_session = self._get_serial_session_by_port(host)
            if existing_session is not None:
                self.disconnect(existing_session)

        device = {
            "device_type": device_type if connection_type == "ssh" else "cisco_ios_serial",
            "host": host if connection_type == "ssh" else None,
            "serial_settings": {"port": host, "baudrate": port} if connection_type == "serial" else None,
            "port": port if connection_type == "ssh" else None,
            "username": username,
            "password": password,
            "secret": secret,
        }
        
        device = {k: v for k, v in device.items() if v is not None}

        try:
            net_connect = ConnectHandler(**device)
            if secret:
                net_connect.enable()
                
            session_id = str(uuid.uuid4())
            self.connections[session_id] = net_connect
            self.session_credentials[session_id] = {
                "username": username,
                "password": password,
                "secret": secret
            }
            self.connection_info[session_id] = device
            
            prompt = net_connect.find_prompt()
            hostname = prompt.replace('#', '').replace('>', '')
            
            return {"success": True, "session_id": session_id, "hostname": hostname}
        except PermissionError as e:
            existing_session = self._get_serial_session_by_port(host)
            if existing_session is not None:
                self.disconnect(existing_session)
                try:
                    net_connect = ConnectHandler(**device)
                    if secret:
                        net_connect.enable()

                    session_id = str(uuid.uuid4())
                    self.connections[session_id] = net_connect
                    self.session_credentials[session_id] = {
                        "username": username,
                        "password": password,
                        "secret": secret
                    }
                    self.connection_info[session_id] = device

                    prompt = net_connect.find_prompt()
                    hostname = prompt.replace('#', '').replace('>', '')
                    return {"success": True, "session_id": session_id, "hostname": hostname}
                except Exception as e2:
                    return {"success": False, "error": f"Serial port {host} erişilemiyor. COM port başka bir yazılım tarafından kullanılıyor veya erişim izni yok. Detay: {str(e2)}"}
            return {"success": False, "error": f"Serial port {host} erişilemiyor. COM port başka bir yazılım tarafından kullanılıyor veya erişim izni yok. Detay: {str(e)}"}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def connect_neighbor(self, session_id, host, port=22, connection_type="ssh", username=None, password=None, secret=None, use_current_credentials=True):
        if session_id not in self.connections:
            raise ValueError("Invalid session")
            
        current_creds = self.session_credentials.get(session_id, {})
        
        if use_current_credentials:
            username = current_creds.get("username")
            password = current_creds.get("password")
            secret = current_creds.get("secret")
            
        is_current_mock = self.connections[session_id] == "mock_connection"
        is_target_mock = host.strip().lower() in {"mock", "demo", "test"}
        
        if is_current_mock or is_target_mock:
            new_session_id = f"mock_{uuid.uuid4()}"
            self.connections[new_session_id] = "mock_connection"
            self.session_credentials[new_session_id] = {
                "username": username or "admin",
                "password": password or "admin",
                "secret": secret or "admin"
            }
            neighbor_hostname = f"Switch-{host.split('.')[-1]}" if "." in host else "Switch-Neighbor"
            self.session_facts[new_session_id] = {
                "hostname": neighbor_hostname,
                "version": "15.2(4)E6",
                "uptime": "5 days, 2 hours, 18 minutes",
                "serial": f"FDO{uuid.uuid4().hex[:8].upper()}",
                "mac": f"00:11:22:33:44:{uuid.uuid4().hex[:2].upper()}"
            }
            return {"success": True, "session_id": new_session_id, "hostname": neighbor_hostname}
            
        return self.connect(
            connection_type=connection_type,
            host=host,
            port=port,
            username=username,
            password=password,
            secret=secret,
            device_type="cisco_ios"
        )

    def disconnect(self, session_id):
        if session_id in self.connections:
            if self.connections[session_id] != "mock_connection":
                try:
                    self.connections[session_id].disconnect()
                except:
                    pass
            del self.connections[session_id]
            if session_id in self.session_credentials:
                del self.session_credentials[session_id]
            if session_id in self.session_facts:
                del self.session_facts[session_id]
            if session_id in self.connection_info:
                del self.connection_info[session_id]

    def get_interfaces(self, session_id):
        if session_id not in self.connections:
            raise ValueError("Invalid session")
            
        if self.connections[session_id] == "mock_connection":
            return {"success": True, "interfaces": list(self.mock_interfaces.values()), "parsed": True}
            
        net_connect = self.connections[session_id]
        
        try:
            interfaces = net_connect.send_command("show interfaces status", use_textfsm=True)
            if isinstance(interfaces, str):
                return {"success": True, "raw": interfaces, "parsed": False}
            return {"success": True, "interfaces": interfaces, "parsed": True}
        except Exception as e:
            return {"success": False, "error": str(e)}
            
    def get_running_config(self, session_id):
        if session_id not in self.connections:
            raise ValueError("Invalid session")
            
        if self.connections[session_id] == "mock_connection":
            return {"success": True, "config": MOCK_CONFIG}
            
        net_connect = self.connections[session_id]
        try:
            config = net_connect.send_command("show running-config")
            return {"success": True, "config": config}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def configure_interface(self, session_id, interface_id, description=None, status=None, access_vlan=None, poe=None, port_security=None, macro=None):
        if session_id not in self.connections:
            raise ValueError("Invalid session")
            
        if self.connections[session_id] == "mock_connection":
            if interface_id in self.mock_interfaces:
                if description is not None:
                    self.mock_interfaces[interface_id]["name"] = description
                if status is not None:
                    self.mock_interfaces[interface_id]["status"] = "up" if status.lower() == 'up' else "disabled"
                if access_vlan is not None:
                    self.mock_interfaces[interface_id]["vlan"] = str(access_vlan)
            return {"success": True, "output": f"Mock configured interface {interface_id} successfully."}
            
        net_connect = self.connections[session_id]
        commands = [f"interface {interface_id}"]
        
        if macro is not None:
            commands.append(f"macro apply {macro}")
            
        if description is not None:
            commands.append(f"description {description}")
            
        if access_vlan is not None:
            commands.append(f"switchport access vlan {access_vlan}")
            
        if poe is not None:
            if poe.lower() == 'auto':
                commands.append("power inline auto")
            elif poe.lower() == 'never':
                commands.append("power inline never")
                
        if port_security is not None:
            if port_security.lower() == 'enable':
                commands.append("switchport port-security")
                commands.append("switchport port-security mac-address sticky")
            elif port_security.lower() == 'disable':
                commands.append("no switchport port-security")
                
        if status is not None:
            if status.lower() == 'up':
                commands.append("no shutdown")
            elif status.lower() == 'down':
                commands.append("shutdown")
                
        try:
            output = net_connect.send_config_set(commands)
            return {"success": True, "output": output}
        except Exception as e:
            return {"success": False, "error": str(e)}
    def configure_vlan(self, session_id, vlan_id, name):
        if session_id not in self.connections:
            raise ValueError("Invalid session")
            
        if self.connections[session_id] == "mock_connection":
            # Update mock vlans
            vlan_exists = False
            for v in MOCK_VLANS:
                if str(v["id"]) == str(vlan_id):
                    v["name"] = name
                    vlan_exists = True
                    break
            if not vlan_exists:
                MOCK_VLANS.append({"id": str(vlan_id), "name": name, "status": "active"})
            return {"success": True, "output": f"Mock configured vlan {vlan_id}"}
            
        net_connect = self.connections[session_id]
        commands = [f"vlan {vlan_id}", f"name {name}"]
        try:
            output = net_connect.send_config_set(commands)
            return {"success": True, "output": output}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def delete_vlan(self, session_id, vlan_id):
        if session_id not in self.connections:
            raise ValueError("Invalid session")
            
        if self.connections[session_id] == "mock_connection":
            global MOCK_VLANS
            MOCK_VLANS = [v for v in MOCK_VLANS if str(v["id"]) != str(vlan_id)]
            return {"success": True, "output": f"Mock deleted vlan {vlan_id}"}
            
        net_connect = self.connections[session_id]
        commands = [f"no vlan {vlan_id}"]
        try:
            output = net_connect.send_config_set(commands)
            return {"success": True, "output": output}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def execute_action(self, session_id, action, value=None):
        if session_id not in self.connections:
            raise ValueError("Invalid session")
            
        if self.connections[session_id] == "mock_connection":
            return {"success": True, "output": f"Mock executed action: {action} {value or ''}"}
            
        net_connect = self.connections[session_id]
        try:
            output = ""
            if action == "save":
                output = net_connect.save_config()
            elif action == "reboot":
                output = net_connect.send_command_timing("reload")
                if "Save?" in output or "Modified" in output:
                    output += net_connect.send_command_timing("no")
                if "Proceed with reload?" in output or "confirm" in output:
                    output += net_connect.send_command_timing("\n")
            elif action == "hostname":
                if not value:
                    raise ValueError("Hostname value is required")
                output = net_connect.send_config_set([f"hostname {value}"])
            elif action == "custom":
                if not value:
                    raise ValueError("Custom command is required")
                commands = [line.strip() for line in value.splitlines() if line.strip()]
                exec_prefixes = ("show ", "ping ", "traceroute ", "dir", "terminal ")
                if len(commands) == 1 and commands[0].lower().startswith(exec_prefixes):
                    output = net_connect.send_command(commands[0])
                else:
                    commands = [c for c in commands if c.lower() not in {"configure terminal", "conf t", "end"}]
                    if not commands:
                        raise ValueError("No configuration command supplied")
                    output = net_connect.send_config_set(commands)
            else:
                raise ValueError(f"Unknown action: {action}")
                
            return {"success": True, "output": output}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def get_dashboard_data(self, session_id):
        if session_id not in self.connections:
            raise ValueError("Invalid session")
            
        if self.connections[session_id] == "mock_connection":
            facts = self.session_facts.get(session_id, MOCK_FACTS)
            
            if facts["hostname"] == "Switch-10":
                neighbors = [
                    {
                        "local_intf": "TenGigabitEthernet1/1",
                        "neighbor": "Mock-Switch-01",
                        "neighbor_intf": "TenGigE1/1",
                        "platform": "cisco WS-C3850-24T",
                        "mgmt_ip": "192.168.1.1"
                    }
                ]
            else:
                neighbors = MOCK_NEIGHBORS
                
            return {
                "success": True, 
                "facts": facts,
                "neighbors": neighbors,
                "vlans": MOCK_VLANS
            }
            
        net_connect = self.connections[session_id]
        
        try:
            facts = net_connect.send_command("show version", use_textfsm=True)
            facts = normalize_show_version_output(facts)
            
            neighbors_detail = net_connect.send_command("show cdp neighbors detail")
            neighbors = parse_cdp_neighbors_detail(neighbors_detail)
            
            if not neighbors:
                lldp_detail = net_connect.send_command("show lldp neighbors detail")
                neighbors = parse_lldp_neighbors_detail(lldp_detail)
                
            if not neighbors:
                neighbors_parsed = net_connect.send_command("show cdp neighbors", use_textfsm=True)
                if isinstance(neighbors_parsed, list):
                    neighbors = neighbors_parsed
                else:
                    neighbors = []
            
            vlans = net_connect.send_command("show vlan brief", use_textfsm=True)
            if isinstance(vlans, list):
                normalized_vlans = []
                for v in vlans:
                    vlan_id = str(v.get("vlan_id") or v.get("id") or "").strip()
                    # Extract only the numeric ID (remove extra characters like status field)
                    vlan_id = vlan_id.split()[0] if vlan_id else ""
                    vlan_name = str(v.get("name") or v.get("vlan_name") or "").strip()
                    # Skip if name is only numeric (textfsm parsing issue)
                    if vlan_name.isdigit():
                        vlan_name = ""
                    vlan_status = str(v.get("status") or "").strip()
                    if vlan_id:
                        normalized_vlans.append({
                            "id": vlan_id,
                            "name": vlan_name or "—",
                            "status": vlan_status,
                        })
                vlans = normalized_vlans
            else:
                vlans = []
            
            return {
                "success": True, 
                "facts": facts,
                "neighbors": neighbors,
                "vlans": vlans
            }
        except Exception as e:
            return {"success": False, "error": str(e)}

    def get_mac_arp(self, session_id):
        if session_id not in self.connections:
            raise ValueError("Invalid session")
            
        if self.connections[session_id] == "mock_connection":
            return {
                "success": True, 
                "mac_table": MOCK_MAC_TABLE,
                "arp_table": MOCK_ARP_TABLE
            }
            
        net_connect = self.connections[session_id]
        try:
            mac_table = net_connect.send_command("show mac address-table", use_textfsm=True)
            arp_table = net_connect.send_command("show arp", use_textfsm=True)
            
            # Normalize MAC table
            if isinstance(mac_table, list):
                mac_table = [
                    {
                        "mac": str(m.get("mac") or "").strip(),
                        "vlan": str(m.get("vlan") or m.get("vlan_id") or "").strip(),
                        "port": str(m.get("port") or m.get("destination_port") or "").strip(),
                        "type": str(m.get("type") or "DYNAMIC").strip(),
                    }
                    for m in mac_table if m.get("mac")
                ]
            else:
                mac_table = []
            
            # Normalize ARP table
            if isinstance(arp_table, list):
                arp_table = [
                    {
                        "ip": str(a.get("ip") or a.get("internet_address") or "").strip(),
                        "mac": str(a.get("mac") or a.get("mac_address") or "").strip(),
                        "vlan": str(a.get("vlan") or a.get("vlan_id") or "").strip(),
                        "type": str(a.get("type") or "dynamic").strip(),
                    }
                    for a in arp_table if a.get("ip") or a.get("internet_address")
                ]
            else:
                arp_table = []
            
            return {
                "success": True, 
                "mac_table": mac_table,
                "arp_table": arp_table
            }
        except Exception as e:
            return {"success": False, "error": str(e)}

    def configure_interfaces_bulk(self, session_id, interface_ids, description=None, status=None, access_vlan=None, poe=None, port_security=None, macro=None):
        if session_id not in self.connections:
            raise ValueError("Invalid session")
            
        if self.connections[session_id] == "mock_connection":
            for interface_id in interface_ids:
                if interface_id in self.mock_interfaces:
                    if description is not None:
                        self.mock_interfaces[interface_id]["name"] = description
                    if status is not None:
                        self.mock_interfaces[interface_id]["status"] = "up" if status.lower() == 'up' else "disabled"
                    if access_vlan is not None:
                        self.mock_interfaces[interface_id]["vlan"] = str(access_vlan)
            return {"success": True, "output": f"Mock bulk configured interfaces successfully."}
            
        net_connect = self.connections[session_id]
        commands = []
        for interface_id in interface_ids:
            commands.append(f"interface {interface_id}")
            if macro is not None:
                commands.append(f"macro apply {macro}")
            if description is not None:
                commands.append(f"description {description}")
            if access_vlan is not None:
                commands.append(f"switchport access vlan {access_vlan}")
            if poe is not None:
                if poe.lower() == 'auto':
                    commands.append("power inline auto")
                elif poe.lower() == 'never':
                    commands.append("power inline never")
            if port_security is not None:
                if port_security.lower() == 'enable':
                    commands.append("switchport port-security")
                    commands.append("switchport port-security mac-address sticky")
                elif port_security.lower() == 'disable':
                    commands.append("no switchport port-security")
            if status is not None:
                if status.lower() == 'up':
                    commands.append("no shutdown")
                elif status.lower() == 'down':
                    commands.append("shutdown")
            commands.append("exit")
                
        try:
            output = net_connect.send_config_set(commands)
            return {"success": True, "output": output}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def restore_config(self, session_id, config_text):
        if session_id not in self.connections:
            raise ValueError("Invalid session")
            
        if self.connections[session_id] == "mock_connection":
            return {"success": True, "output": "Mock restore completed."}
            
        net_connect = self.connections[session_id]
        try:
            # Split by lines and remove empty ones
            commands = [cmd.strip() for cmd in config_text.split('\n') if cmd.strip() and not cmd.strip().startswith('!')]
            output = net_connect.send_config_set(commands)
            return {"success": True, "output": output}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def ping(self, session_id, target):
        if session_id not in self.connections:
            raise ValueError("Invalid session")
            
        if self.connections[session_id] == "mock_connection":
            return {"success": True, "output": f"Type escape sequence to abort.\nSending 5, 100-byte ICMP Echos to {target}, timeout is 2 seconds:\n!!!!!\nSuccess rate is 100 percent (5/5), round-trip min/avg/max = 1/2/4 ms"}
            
        net_connect = self.connections[session_id]
        try:
            output = net_connect.send_command(f"ping {target}")
            return {"success": True, "output": output}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def rename_device(self, session_id, hostname):
        if session_id not in self.connections:
            raise ValueError("Invalid session")
            
        if self.connections[session_id] == "mock_connection":
            return {"success": True, "output": f"Mock hostname changed to {hostname}"}
            
        net_connect = self.connections[session_id]
        try:
            commands = [f"hostname {hostname}"]
            output = net_connect.send_config_set(commands)
            return {"success": True, "output": output}
        except Exception as e:
            return {"success": False, "error": str(e)}

# Singleton instance
switch_manager = SwitchManager()
