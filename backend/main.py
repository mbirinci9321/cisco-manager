from fastapi import FastAPI, HTTPException, Header
from fastapi.middleware.cors import CORSMiddleware
from typing import Optional

from backend.models import ConnectionRequest, InterfaceUpdate, ActionRequest, BulkInterfaceUpdate, RestoreRequest, PingRequest, SavedDeviceCreate, SavedDevice, VlanCreate, NeighborConnectionRequest
from backend.services import switch_manager
import json
import os
import uuid

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DEVICES_FILE = os.path.join(BASE_DIR, "devices.json")

def load_devices():
    if not os.path.exists(DEVICES_FILE):
        return []
    try:
        with open(DEVICES_FILE, "rb") as f:
            raw_data = f.read()
        if not raw_data:
            return []
        try:
            content = raw_data.decode("utf-8-sig")
        except UnicodeDecodeError:
            # Older Windows scripts may have created the JSON as UTF-16.
            content = raw_data.decode("utf-16")
        devices = json.loads(content)
        return devices if isinstance(devices, list) else []
    except (OSError, UnicodeError, json.JSONDecodeError):
        return []

def save_devices(devices):
    temporary_file = f"{DEVICES_FILE}.tmp"
    with open(temporary_file, "w", encoding="utf-8") as f:
        json.dump(devices, f, indent=4, ensure_ascii=False)
    os.replace(temporary_file, DEVICES_FILE)

app = FastAPI(title="Cisco Switch Manager API")

# Allow CORS for local frontend development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

def get_session_id(authorization: Optional[str] = Header(None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Invalid or missing Authorization header")
    return authorization.split("Bearer ")[1]

@app.post("/api/connect")
async def connect_switch(request: ConnectionRequest):
    result = switch_manager.connect(
        connection_type=request.connection_type,
        host=request.host,
        port=request.port,
        username=request.username,
        password=request.password,
        secret=request.secret,
        device_type=request.device_type
    )
    if result["success"]:
        return result
    else:
        raise HTTPException(status_code=400, detail=result["error"])

@app.get("/api/devices")
async def get_saved_devices():
    return {"success": True, "devices": load_devices()}

@app.post("/api/devices")
async def add_device(device: SavedDeviceCreate):
    devices = load_devices()
    new_device = device.model_dump()
    new_device["id"] = str(uuid.uuid4())
    devices.append(new_device)
    save_devices(devices)
    return {"success": True, "device": new_device}

@app.delete("/api/devices/{device_id}")
async def delete_device(device_id: str):
    devices = load_devices()
    devices = [d for d in devices if d.get("id") != device_id]
    save_devices(devices)
    return {"success": True}

from typing import List
@app.post("/api/devices/import")
async def import_devices(device_list: List[SavedDeviceCreate]):
    devices = load_devices()
    imported_count = 0
    for device in device_list:
        new_device = device.model_dump()
        new_device["id"] = str(uuid.uuid4())
        devices.append(new_device)
        imported_count += 1
    save_devices(devices)
    return {"success": True, "imported_count": imported_count}
    
@app.post("/api/connect/saved/{device_id}")
async def connect_saved_device(device_id: str):
    devices = load_devices()
    device = next((d for d in devices if d.get("id") == device_id), None)
    if not device:
        raise HTTPException(status_code=404, detail="Device not found")
        
    result = switch_manager.connect(
        connection_type=device.get("connection_type", "ssh"),
        host=device.get("host"),
        port=device.get("port", 22),
        username=device.get("username"),
        password=device.get("password"),
        secret=device.get("secret"),
        device_type="cisco_ios"
    )
    if result["success"]:
        return result
    else:
        raise HTTPException(status_code=400, detail=result["error"])

@app.post("/api/connect/neighbor")
async def connect_neighbor_device(request: NeighborConnectionRequest, session_id: str = Header(..., alias="Authorization")):
    real_session = get_session_id(session_id)
    try:
        result = switch_manager.connect_neighbor(
            session_id=real_session,
            host=request.host,
            port=request.port,
            connection_type=request.connection_type,
            username=request.username,
            password=request.password,
            secret=request.secret,
            use_current_credentials=request.use_current_credentials
        )
        if result["success"]:
            return result
        else:
            raise HTTPException(status_code=400, detail=result.get("error", "Failed to connect to neighbor switch"))
    except ValueError as e:
        raise HTTPException(status_code=401, detail=str(e))

@app.post("/api/disconnect")
async def disconnect_switch(session_id: str = Header(..., alias="Authorization")):
    try:
        real_session = get_session_id(session_id)
        switch_manager.disconnect(real_session)
        return {"success": True, "message": "Disconnected"}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.get("/api/interfaces")
async def get_interfaces(session_id: str = Header(..., alias="Authorization")):
    real_session = get_session_id(session_id)
    try:
        result = switch_manager.get_interfaces(real_session)
        if result["success"]:
            return result
        else:
            raise HTTPException(status_code=400, detail=result.get("error", "Failed to fetch interfaces"))
    except ValueError as e:
        raise HTTPException(status_code=401, detail=str(e))

@app.get("/api/config")
async def get_config(session_id: str = Header(..., alias="Authorization")):
    real_session = get_session_id(session_id)
    try:
        result = switch_manager.get_running_config(real_session)
        if result["success"]:
            return result
        else:
            raise HTTPException(status_code=400, detail=result.get("error", "Failed to fetch config"))
    except ValueError as e:
        raise HTTPException(status_code=401, detail=str(e))

@app.post("/api/interfaces/configure")
async def configure_interface(update: InterfaceUpdate, session_id: str = Header(..., alias="Authorization")):
    real_session = get_session_id(session_id)
    try:
        result = switch_manager.configure_interface(
            session_id=real_session,
            interface_id=update.interface_id,
            description=update.description,
            status=update.status,
            access_vlan=update.access_vlan,
            poe=update.poe,
            port_security=update.port_security,
            macro=update.macro
        )
        if result["success"]:
            return result
        else:
            raise HTTPException(status_code=400, detail=result.get("error", "Failed to configure interface"))
    except ValueError as e:
        raise HTTPException(status_code=401, detail=str(e))

@app.post("/api/action")
async def perform_action(request: ActionRequest, session_id: str = Header(..., alias="Authorization")):
    real_session = get_session_id(session_id)
    try:
        result = switch_manager.execute_action(
            session_id=real_session,
            action=request.action,
            value=request.value
        )
        if result["success"]:
            return result
        else:
            raise HTTPException(status_code=400, detail=result.get("error", "Failed to execute action"))
    except ValueError as e:
        raise HTTPException(status_code=401, detail=str(e))

@app.get("/api/dashboard-data")
async def get_dashboard_data(session_id: str = Header(..., alias="Authorization")):
    real_session = get_session_id(session_id)
    try:
        result = switch_manager.get_dashboard_data(real_session)
        if result["success"]:
            return result
        else:
            raise HTTPException(status_code=400, detail=result.get("error", "Failed to fetch dashboard data"))
    except ValueError as e:
        raise HTTPException(status_code=401, detail=str(e))

@app.get("/api/mac-arp")
async def get_mac_arp(session_id: str = Header(..., alias="Authorization")):
    real_session = get_session_id(session_id)
    try:
        result = switch_manager.get_mac_arp(real_session)
        if result["success"]:
            return result
        else:
            raise HTTPException(status_code=400, detail=result.get("error", "Failed to fetch mac/arp table"))
    except ValueError as e:
        raise HTTPException(status_code=401, detail=str(e))

@app.post("/api/interfaces/bulk")
async def configure_bulk_interfaces(update: BulkInterfaceUpdate, session_id: str = Header(..., alias="Authorization")):
    real_session = get_session_id(session_id)
    try:
        result = switch_manager.configure_interfaces_bulk(
            session_id=real_session,
            interface_ids=update.interface_ids,
            description=update.description,
            status=update.status,
            access_vlan=update.access_vlan,
            poe=update.poe,
            port_security=update.port_security,
            macro=update.macro
        )
        if result["success"]:
            return result
        else:
            raise HTTPException(status_code=400, detail=result.get("error", "Failed to configure bulk interfaces"))
    except ValueError as e:
        raise HTTPException(status_code=401, detail=str(e))

@app.post("/api/vlans")
async def create_or_edit_vlan(request: VlanCreate, session_id: str = Header(..., alias="Authorization")):
    real_session = get_session_id(session_id)
    try:
        result = switch_manager.configure_vlan(
            session_id=real_session,
            vlan_id=request.vlan_id,
            name=request.name
        )
        if result["success"]:
            return result
        else:
            raise HTTPException(status_code=400, detail=result.get("error", "Failed to configure VLAN"))
    except ValueError as e:
        raise HTTPException(status_code=401, detail=str(e))

@app.delete("/api/vlans/{vlan_id}")
async def delete_vlan(vlan_id: int, session_id: str = Header(..., alias="Authorization")):
    real_session = get_session_id(session_id)
    try:
        result = switch_manager.delete_vlan(
            session_id=real_session,
            vlan_id=vlan_id
        )
        if result["success"]:
            return result
        else:
            raise HTTPException(status_code=400, detail=result.get("error", "Failed to delete VLAN"))
    except ValueError as e:
        raise HTTPException(status_code=401, detail=str(e))

@app.post("/api/config/restore")
async def restore_config(request: RestoreRequest, session_id: str = Header(..., alias="Authorization")):
    real_session = get_session_id(session_id)
    try:
        result = switch_manager.restore_config(
            session_id=real_session,
            config_text=request.config_text
        )
        if result["success"]:
            return result
        else:
            raise HTTPException(status_code=400, detail=result.get("error", "Failed to restore config"))
    except ValueError as e:
        raise HTTPException(status_code=401, detail=str(e))

@app.post("/api/ping")
async def ping_target(request: PingRequest, session_id: str = Header(..., alias="Authorization")):
    real_session = get_session_id(session_id)
    try:
        result = switch_manager.ping(
            session_id=real_session,
            target=request.target
        )
        if result["success"]:
            return result
        else:
            raise HTTPException(status_code=400, detail=result.get("error", "Ping failed"))
    except ValueError as e:
        raise HTTPException(status_code=401, detail=str(e))

@app.post("/api/rename")
async def rename_device(request: ActionRequest, session_id: str = Header(..., alias="Authorization")):
    real_session = get_session_id(session_id)
    try:
        result = switch_manager.rename_device(
            session_id=real_session,
            hostname=request.action
        )
        if result["success"]:
            return result
        else:
            raise HTTPException(status_code=400, detail=result.get("error", "Rename failed"))
    except ValueError as e:
        raise HTTPException(status_code=401, detail=str(e))


# --- Serve Frontend (Production Mode) ---
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

frontend_dist = os.path.join(os.path.dirname(__file__), "..", "frontend", "dist")
if os.path.isdir(frontend_dist):
    app.mount("/assets", StaticFiles(directory=os.path.join(frontend_dist, "assets")), name="assets")
    
    @app.get("/{full_path:path}")
    async def serve_frontend(full_path: str):
        # Allow API requests to pass through
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found")
        return FileResponse(os.path.join(frontend_dist, "index.html"))

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
