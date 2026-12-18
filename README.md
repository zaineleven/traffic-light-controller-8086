# Traffic Light Controller (8086 Assembly)

A two-way intersection traffic light controller written in 8086 assembly for our Computer Organization and Assembly Language (COAL) semester project in BS IT 3A. It includes the assembly controller, an Arduino Uno sketch for six physical LEDs and a buzzer, and a Vite + React + PixiJS web visualiser that mirrors the same state machine.

<!-- Add docs/screenshot.png here once you capture a screenshot of the running web visualiser -->

## What it does

- Runs a seven-phase two-way intersection (North-South and East-West) in Automatic, Manual, Emergency, and Night Flashing modes.
- Supports a green phase duration between 5 and 10 seconds (default 10 seconds), a 5-second yellow phase, a 2-second all-red clearance phase, and an 8-second pedestrian walk phase.
- Inserts the pedestrian walk phase (phase 6, all red) at the end of the next all-red clearance phase (phase 2 or phase 5) when `P` is pressed, then resumes the saved next phase.
- Tracks cycles completed, pedestrian crossings served, and emergency activations.
- Enforces the safety rule that North-South and East-West are never green or yellow at the same time in Automatic or Manual mode.
- Runs standalone in the browser with moving cars, kerb-waiting pedestrians, an emergency ambulance, night headlights, and surrounding shops and market stalls.

## Project layout

| Folder / File | Purpose |
| --- | --- |
| `assembly/traffic_light.asm` | 8086 assembly controller with BIOS COM1 serial output |
| `arduino/traffic_light/traffic_light.ino` | Arduino Uno sketch for six LEDs and a buzzer |
| `src/` | Vite + React + TypeScript + PixiJS web visualiser |
| `public/` | Static web assets |
| `docs/` | Screenshots and project documents |

## Keyboard controls

These controls come from `HANDLE_KEY` in `assembly/traffic_light.asm` and are also mirrored in the web visualiser (without `Q` on the web).

| Key | Action |
| --- | --- |
| `A` | Switch to Automatic mode (restarts from all-red phase 5 when leaving Emergency or Night) |
| `M` | Switch to Manual mode (restarts from all-red phase 5 when leaving Emergency or Night) |
| `N` | Advance to the next phase while in Manual mode |
| `E` | Enter Emergency mode (all red, increments emergency counter) |
| `P` | Queue a pedestrian crossing request for the next all-red clearance |
| `F` | Enter Night mode (flashing yellow every second) |
| `+` / `=` | Increase green time by 1 second (up to 10 seconds) |
| `-` | Decrease green time by 1 second (down to 5 seconds) |
| `R` | Reset cycle, crossing, and emergency counters |
| `Q` | Quit the 8086 assembly program (DOS only) |

## How the parts communicate

When all three parts are linked, data flows in one direction from the emulator to the physical LEDs:

```text
8086 assembly (DOSBox-X COM1) -> virtual COM pair -> web page (Web Serial) -> Arduino Uno (USB serial)
```

We placed the web page between the assembly program and the Arduino because Windows does not let two programs open the same serial port at once. The browser reads one port and forwards each byte to the second port.

The serial protocol uses single ASCII characters at 9600 baud, 8 data bits, no parity, 1 stop bit (`9600 8N1`):

- `0` to `6`: enter phase 0 through 6 (0 NS green, 1 NS yellow, 2 all red, 3 EW green, 4 EW yellow, 5 all red, 6 pedestrian walk).
- `E`: enter Emergency mode.
- `F`: enter Night flashing mode.
- `A`: enter Automatic mode.
- `M`: enter Manual mode.
- `P`: pedestrian request registered.

In the assembly code, we read the system clock through DOS `INT 21h / AH=2Ch` every few main-loop passes instead of waiting in a fixed delay loop. That keeps keyboard polling responsive and catches up cleanly if a tick boundary passes.

## Running it

### 1. 8086 assembly (`assembly/traffic_light.asm`)

- For standalone testing without serial output, set `serial_on DB 0`, assemble in `emu8086`, and run.
- For the live serial link, leave `serial_on DB 1`, build a `.EXE`, and run it inside `DOSBox-X` with `COM1` mapped to one half of a virtual COM pair (such as `com0com`).

### 2. Web visualiser (`src/`)

```bash
npm install
npm run dev
```

Open the printed local URL in Chrome or Edge (Web Serial is only supported in Chromium-based browsers; standalone interactive mode works in any modern browser). To run the state-machine unit tests:

```bash
npx vitest run
```

### 3. Arduino Uno (`arduino/traffic_light/traffic_light.ino`)

Wire six LEDs through 220 ohm resistors to ground and connect the buzzer:

| Pin | Function |
| --- | --- |
| `D2` | North-South Red LED |
| `D3` | North-South Yellow LED |
| `D4` | North-South Green LED |
| `D5` | East-West Red LED |
| `D6` | East-West Yellow LED |
| `D7` | East-West Green LED |
| `D10` | Pedestrian walk buzzer |

Open `arduino/traffic_light/traffic_light.ino` in the Arduino IDE, select your Arduino Uno board and COM port, and upload at 9600 baud.

## Known limitations

- `emu8086` cannot access real host COM ports, so the live serial link requires `DOSBox-X` and a virtual COM port pair.
- The Web Serial API (`src/serial/assemblyLink.ts` and `src/serial/arduinoLink.ts`) works only in Chrome and Edge.
- The current web UI runs in standalone interactive mode and guided-tour simulation mode by default; the Web Serial helpers remain in `src/serial/` if you want to wire the hardware link buttons back into the interface.
- The live `DOSBox-X` serial link and physical Arduino LED circuit were not tested inside this development environment.

## Authors and supervisor

- **Authors**: Abira Batool, Syed Hassan Mubarak, Zain Abdullah
- **Supervisor**: Ma'am Waseeqa Ghazanfer
- **Course**: COAL (Computer Organization and Assembly Language), BS IT 3A, Department of Computing and Artificial Intelligence
