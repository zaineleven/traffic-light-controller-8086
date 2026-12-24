# Traffic Light Controller (8086 Assembly and C++ API)

A two-way intersection traffic light controller built for our Computer Organization and Assembly Language (COAL) semester project in BS IT 3A. It combines a C++17 REST API backend with an x86-64 inline assembly core, a React and PixiJS web visualiser, and the original 8086 assembly reference implementation.

![Live Intersection](docs/screenshots/intersection.png)

## Showcase

| 7-Phase Sequence | Controller Telemetry |
| --- | --- |
| ![Phase Timeline](docs/screenshots/phase_timeline.png) | ![Telemetry](docs/screenshots/telemetry.png) |

| Signal Controls | C++ REST API Monitor |
| --- | --- |
| ![Signal Controls](docs/screenshots/signal_controls.png) | ![API Monitor](docs/screenshots/api_monitor.png) |

## What it does

- Runs a seven-phase two-way intersection (North-South and East-West) in Automatic, Manual, Emergency, and Night modes.
- Supports adjustable green duration (5 to 10 seconds, default 10), 5-second yellow, 2-second all-red clearance, and 8-second pedestrian walk.
- Inserts the pedestrian walk phase (Phase 6) after the next all-red clearance (Phase 2 or Phase 5) when `P` is pressed, then resumes the saved next phase.
- Activates Emergency mode (all red, pulsing border, ambulance) with `E` and Night flashing yellow mode (1 Hz) with `F`, returning safely through Phase 5.
- Tracks completed cycles, pedestrian crossings served, and emergency activations, with reset via `R`.
- Renders moving cars with queuing and brake lights, kerb-waiting pedestrians, and surrounding shops and market stalls in PixiJS.

## How it fits together

```text
React + PixiJS Frontend (:5173)  <-- HTTP/JSON (500ms poll + POST) -->  C++ REST API (:8080)  -->  Inline Assembly Bridge (x86-64)
```

## Project layout

| Folder / File | Purpose |
| --- | --- |
| `backend/` | C++17 Winsock2 REST API server, state controller, and GCC inline assembly bridge |
| `assembly/` | Original 16-bit 8086 assembly reference (`traffic_light.asm`) |
| `src/` | React 19, TypeScript, Tailwind CSS, Zustand, and PixiJS v8 web visualiser |
| `docs/` | Architecture notes, API docs, viva guide, and showcase screenshots |
| `build.ps1`, `run.ps1` | PowerShell scripts to build and launch both backend and frontend |

## Inline assembly

All five functions live in `backend/assembly_bridge.cpp` using GCC `asm volatile`:

- `asmDecrementTimer`: decrements the countdown timer with `subl` and clamps to zero with `cmovl`.
- `asmToggleNightBlink`: flips the night blink bit with `xorl $1` and `andl $1`.
- `asmNextNormalPhase`: increments phases 0 to 5 with `incl` and wraps 6 back to 0 with `cmovge`.
- `asmAdjustGreenTime`: adds `+1` or `-1` with `addl` and clamps between 5 and 10 using `cmovl` and `cmovg`.
- `asmCheckSafetyInvariant`: checks bit 1 of both lamps with `andl` to confirm North-South and East-West are never green or yellow together.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Backend availability and inline assembly status |
| `GET` | `/api/status` | Full mode, phase, timer, lamp states, and counters |
| `GET` | `/api/lamps` | Current North-South and East-West lamp states |
| `GET` | `/api/statistics` | Cycles, crossings, emergencies, and green time |
| `POST` | `/api/mode` | Set mode (`AUTO`, `MANUAL`, `EMERGENCY`, `NIGHT`) |
| `POST` | `/api/next` | Switch to Manual and advance to the next phase |
| `POST` | `/api/pedestrian` | Queue a pedestrian crossing request for Phase 6 |
| `POST` | `/api/emergency` | Activate Emergency all-red mode |
| `POST` | `/api/night` | Activate Night flashing yellow mode |
| `POST` | `/api/green-time` | Adjust green duration (`inc`, `dec`, `delta`, or `value`) |
| `POST` | `/api/reset` | Reset cycle, crossing, and emergency counters |

## Running it

Prerequisites: MSYS2/MinGW `g++` (C++17, `ws2_32`, `pthread`) and Node.js with npm.

```powershell
# Build C++ backend and React frontend
.\build.ps1

# Launch C++ REST API (:8080) and Vite dev server (:5173)
.\run.ps1
```

Manual commands:

```powershell
g++ -std=c++17 -O2 -Wall -Wextra backend/main.cpp backend/traffic_controller.cpp backend/api_server.cpp backend/assembly_bridge.cpp -o backend/traffic_backend.exe -lws2_32 -pthread
npm install
npm run dev
npx vitest run
```

## Design notes

We moved low-level register arithmetic into `backend/assembly_bridge.cpp` using `asm volatile` because 64-bit Windows blocks 16-bit DOS interrupts (`INT 10h`, `INT 21h`, `0B800h`) from the original `emu8086` code. The C++ backend uses a `std::mutex` to keep the 1-second background timer thread and incoming Winsock2 HTTP request threads synchronized. The frontend polls `/api/status` every 500 ms with an in-flight guard so requests never overlap.

## Known limitations

- Inline assembly uses 32-bit x86-64 GCC `asm volatile` syntax, so building the backend requires `g++` (MinGW-w64) rather than 64-bit MSVC.
- The backend HTTP server uses Windows Sockets (`ws2_32`), so it targets Windows hosts.
- `assembly/traffic_light.asm` is a 16-bit DOS reference for `emu8086` and is not compiled into the Windows binary.

## Authors and supervisor

- Authors: Abira Batool, Syed Hassan Mubarak, Zain Abdullah
- Supervisor: Ma'am Waseeqa Ghazanfer
- Course: COAL (Computer Organization and Assembly Language), BS IT 3A, Department of Computing and Artificial Intelligence
