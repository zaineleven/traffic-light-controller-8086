# System Architecture

## Overview
This project integrates three layers into a single synchronized Traffic Light Controller:

1. **8086 Assembly (`assembly/traffic_light.asm`)**: The original 16-bit DOS controller defining the 7-phase state machine, safety rules, keyboard commands (`A, M, N, E, P, F, +, -, R, Q`), and counters.
2. **C++ Backend + Inline Assembly (`backend/`)**: A native Windows C++17 server (`traffic_backend.exe`) that manages the live state machine on a 1-second background thread, executes low-level timer/phase/safety operations using genuine x86-64 GCC inline assembly (`asm volatile`), and exposes a thread-safe REST API on port `8080`.
3. **React + PixiJS Frontend (`src/`)**: A real-time 60 fps intersection dashboard that polls `GET /api/status` every `500ms` and sends `POST /api/*` requests whenever the user clicks a control button or presses a shortcut key.

```text
+-----------------------------------+
|   React + PixiJS Dashboard        |
|   (http://localhost:5173)         |
+-----------------+-----------------+
                  | HTTP/JSON (500ms poll + POST commands)
                  v
+-----------------------------------+
|   C++ REST API Server (Winsock2)  |
|   backend/api_server.cpp (:8080)  |
+-----------------+-----------------+
                  | Mutex-protected calls
                  v
+-----------------------------------+
|   C++ TrafficController           |
|   backend/traffic_controller.cpp  |
+-----------------+-----------------+
                  | Low-level operations
                  v
+-----------------------------------+
|   Inline Assembly Bridge          |
|   backend/assembly_bridge.cpp     |
|   (subl, xorl, incl, andl, cmov)  |
+-----------------------------------+
```
