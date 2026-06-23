from pydantic import BaseModel
from typing import Optional, List

class ConnectionRequest(BaseModel):
    connection_type: str = "ssh" # "ssh" or "serial"
    host: str # IP or COM port
    port: int = 22 # SSH port or baudrate for serial
    username: Optional[str] = None
    password: Optional[str] = None
    secret: Optional[str] = None
    device_type: str = "cisco_ios"

class ActionRequest(BaseModel):
    action: str # "save", "reboot", "hostname", "custom"
    value: Optional[str] = None # used for hostname or custom command
    
class InterfaceUpdate(BaseModel):
    interface_id: str
    description: Optional[str] = None
    status: Optional[str] = None  # 'up' or 'down'
    access_vlan: Optional[int] = None
    poe: Optional[str] = None # 'auto', 'never'
    port_security: Optional[str] = None # 'enable', 'disable'
    macro: Optional[str] = None # e.g. 'NAC_USER'

class BulkInterfaceUpdate(BaseModel):
    interface_ids: List[str]
    description: Optional[str] = None
    status: Optional[str] = None
    access_vlan: Optional[int] = None
    poe: Optional[str] = None
    port_security: Optional[str] = None
    macro: Optional[str] = None

class RestoreRequest(BaseModel):
    config_text: str

class PingRequest(BaseModel):
    target: str # IP or hostname

class VlanRequest(BaseModel):
    vlan_id: int
    name: str

class SavedDeviceCreate(BaseModel):
    name: str
    connection_type: str = "ssh"
    host: str
    port: int = 22
    username: Optional[str] = None
    password: Optional[str] = None
    secret: Optional[str] = None
    location: Optional[str] = None

class SavedDevice(SavedDeviceCreate):
    id: str

class VlanCreate(BaseModel):
    vlan_id: int
    name: str

class NeighborConnectionRequest(BaseModel):
    host: str
    port: int = 22
    connection_type: str = "ssh"
    username: Optional[str] = None
    password: Optional[str] = None
    secret: Optional[str] = None
    use_current_credentials: bool = True
