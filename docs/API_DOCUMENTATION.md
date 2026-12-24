# REST API Documentation

Base URL: `http://localhost:8080`  
Content-Type: `application/json`

## GET Endpoints

### `GET /api/health`
Checks if the C++ backend is running and inline assembly is active.
- **200 OK**: `{"status":"ok","service":"traffic-light-cpp-backend","inlineAssembly":true}`

### `GET /api/status`
Returns the full live state of the intersection.
- **200 OK**:
```json
{
  "mode": "AUTO",
  "phase": 0,
  "phaseName": "NS Green",
  "timer": 9,
  "resumeTo": 3,
  "pedWait": false,
  "blink": false,
  "greenTime": 10,
  "cycleCount": 0,
  "pedCount": 0,
  "emergCount": 0,
  "nsLamp": "GREEN",
  "ewLamp": "RED",
  "pedWalkActive": false,
  "safetyOk": true,
  "inlineAssemblyActive": true
}
```

### `GET /api/lamps`
Returns only the current North-South and East-West lamp states.
- **200 OK**: `{"mode":"AUTO","phase":0,"ns":"GREEN","ew":"RED","pedWalkActive":false,"safetyOk":true}`

### `GET /api/statistics`
Returns completed cycles, pedestrian crossings, emergency count, and green duration.
- **200 OK**: `{"cycleCount":0,"pedCount":0,"emergCount":0,"greenTime":10}`

---

## POST Endpoints

### `POST /api/mode`
Changes operating mode. Body: `{"mode": "AUTO" | "MANUAL" | "EMERGENCY" | "NIGHT"}`
- **200 OK**: Updated status JSON.
- **400 Bad Request**: `{"error":"Invalid mode. Expected AUTO, MANUAL, EMERGENCY, or NIGHT."}`

### `POST /api/next`
Switches to `MANUAL` (if not already) and advances to the next safe phase.
- **200 OK**: Updated status JSON.

### `POST /api/pedestrian`
Registers a pedestrian crossing request (`pedWait = true`) for the next all-red clearance phase.
- **200 OK**: Updated status JSON.
- **409 Conflict**: If already in Phase 6 or in Emergency/Night mode.

### `POST /api/emergency`
Activates Emergency mode (all signals RED, increments `emergCount`).
- **200 OK**: Updated status JSON.

### `POST /api/night`
Activates Night flashing yellow mode (1 Hz blink).
- **200 OK**: Updated status JSON.

### `POST /api/green-time`
Adjusts green light duration (clamped to `5..10` seconds via inline assembly).
- Body options: `{"action":"inc"}`, `{"action":"dec"}`, `{"delta":1}`, or `{"value":7}`
- **200 OK**: Updated status JSON.
- **400 Bad Request**: If value/action is invalid.

### `POST /api/reset`
Resets `cycleCount`, `pedCount`, and `emergCount` to `0`.
- **200 OK**: Updated status JSON.
