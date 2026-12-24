# Traffic Light Controller Simulation (8086 Assembly)
## PowerPoint Presentation Content (Slide-by-Slide)

> **Formatting Tip:** Each slide below is structured with concise on-screen bullets, a suggested visual/layout, and brief speaker notes.

---

### Slide 1: Title Slide
**Title:** Traffic Light Controller Simulation in 8086 Assembly  
**Subtitle:** Computer Organization and Assembly Language (COAL) — Semester Project  
**Group Members:**
- Abira Batool (2302112)
- Syed Hassan Mubarak (2504562)
- Zain Abdullah (2304633)

**Class:** BS IT 3A  
**Submitted to:** Ma’am Waseeqa Ghazanfer  
**Department:** Department of Computing and Artificial Intelligence  
**Date:** 3rd December 2026  

*Visual:* Clean dark-themed title slide with a traffic light icon (Red, Yellow, Green).

---

### Slide 2: Introduction & Problem Statement
**Introduction:**
- Real-time simulation of a two-way intersection (North-South & East-West) built in **8086 Assembly (emu8086)**.
- Renders color-coded signal lamps, live countdowns, and statistics directly on screen while responding to keyboard commands.

**Problem Statement:**
- A traffic controller must **never** give right-of-way to both conflicting roads simultaneously.
- It must safely handle **pedestrian crossings**, **emergency halts**, and **nighttime low-traffic flashing**.
- Low-level implementation requires non-blocking timing, keyboard polling, and direct screen updates without freezing the CPU.

*Speaker Notes:* Emphasize that safety (preventing conflicting green/yellow lights) and responsiveness (non-blocking I/O) are the two core engineering challenges.

---

### Slide 3: Objectives & Scope
**Objectives:**
- Enforce a safe 7-phase signal sequence with mandatory **all-red clearance gaps**.
- Support **4 operating modes**: Automatic, Manual, Emergency, and Night Flashing.
- Serve **pedestrian crossing requests** safely after an all-red phase.
- Display **color-coded lamps**, live countdown, and running statistics.
- Demonstrate modular **8086 procedures**, **macros**, **lookup tables**, and **BIOS/DOS interrupts**.

**Scope:**
- **In Scope:** Interactive on-screen simulation of a single two-way intersection (plus optional Arduino LED & Web Visualiser extensions in the repository).
- **Out of Scope:** Physical roadside hardware, vehicle-density sensors, and multi-intersection coordination.

---

### Slide 4: System Architecture & Project Ecosystem
**Core 8086 Assembly Controller (`assembly/traffic_light.asm`):**
- State-machine main loop polling keyboard (`INT 16h`), reading clock (`INT 21h`), and updating video memory (`0B800h`).

**Extended Project Ecosystem (Implemented in Workspace):**
1. **8086 Assembly Core** — Standalone `emu8086` simulation & optional `COM1` serial output (`9600 8N1`).
2. **Arduino Uno Hardware Model** (`arduino/traffic_light/traffic_light.ino`) — Drives 6 physical LEDs (`D2`–`D7`) + pedestrian buzzer (`D10`).
3. **Web Visualiser** (`src/`) — Vite + React + TypeScript + PixiJS animated 2D intersection mirroring the exact 7-phase state machine.

*Visual:* Simple 3-box horizontal flow diagram: `8086 Assembly (COM1)` → `Web Visualiser (PixiJS / Web Serial)` → `Arduino Uno (6 LEDs + Buzzer)`.

---

### Slide 5: 7-Phase State Machine & Lookup Tables
**Safety Guarantee via Lookup Tables:**
```asm
; Phase:      0        1         2      3        4         5      6
ns_table DB L_GREEN, L_YELLOW, L_RED, L_RED,   L_RED,    L_RED, L_RED
ew_table DB L_RED,   L_RED,    L_RED, L_GREEN, L_YELLOW, L_RED, L_RED
```
**Phase Sequence:**
- **Phase 0:** NS Green | EW Red *(5–10 s, default 10 s)*
- **Phase 1:** NS Yellow | EW Red *(5 s)*
- **Phase 2:** All-Red Clearance *(2 s)*
- **Phase 3:** NS Red | EW Green *(5–10 s, default 10 s)*
- **Phase 4:** NS Red | EW Yellow *(5 s)*
- **Phase 5:** All-Red Clearance *(2 s)* → increments `cycle_count`
- **Phase 6:** Pedestrian Walk — All-Red *(8 s)* → resumes saved phase

*Visual:* Circular state diagram showing `0 → 1 → 2 → 3 → 4 → 5 → 0`, with `P` branching to `6` after Phase `2` or `5`.

---

### Slide 6: Operating Modes
| Mode | Constant | Behavior |
| :--- | :--- | :--- |
| **Automatic** | `M_AUTO (0)` | Phases advance automatically using countdown timer. |
| **Manual** | `M_MANUAL (1)` | Lamps hold indefinitely; user presses `N` to step through phases. |
| **Emergency** | `M_EMERG (2)` | Both directions forced **RED**; increments `emerg_count`. Exit via `A` or `M`. |
| **Night Flashing** | `M_NIGHT (3)` | Both **YELLOW** lamps flash ON/OFF every 1 second; clears pedestrian queue. |

**Safe Recovery (`LEAVE_SPECIAL`):**
- Leaving Emergency or Night mode always restarts at **Phase 5 (All-Red, 2 s)** before returning to Green.

---

### Slide 7: Keyboard Controls
| Key | Feature | Action |
| :---: | :--- | :--- |
| **A** | Automatic Mode | Switch to Automatic countdown mode |
| **M** | Manual Mode | Hold current phase until `N` is pressed |
| **N** | Next Phase | Advance one phase (Manual mode only) |
| **E** | Emergency | Force all-red in both directions; count emergency |
| **P** | Pedestrian | Queue 8 s walk phase for next all-red clearance |
| **F** | Night Mode | Flash both yellow lamps every second |
| **+ / -** | Green Time | Adjust green duration between 5 s and 10 s |
| **R** | Reset Stats | Clear cycles, crossings, and emergency counters |
| **Q** | Quit | Restore text mode, show exit message, exit to DOS |

---

### Slide 8: Non-Blocking Timing & Input Polling
**Why Non-Blocking?**
- Standard delay loops freeze keyboard input.
- Our `MAIN_LOOP` checks `INT 16h / AH=01h` on every pass for instant key response.

**Clock Polling Optimization (`POLL_DIV = 8`):**
- Reads DOS clock (`INT 21h / AH=2Ch`) only once every 8 loop passes.
- Converts `DH` (seconds) and `DL` (1/100 s) into a `0..5999` hundredths counter.
- `CHECK_CLOCK` handles minute rollover (`59.99 → 0.00`) and catches up cleanly if multiple seconds elapse.
- Returns minimal redraw flags: `UPD_NONE`, `UPD_TIMER`, `UPD_LAMPS`, or `UPD_FULL`.

---

### Slide 9: Direct Video Memory Display (`0B800h`)
**Fast, Flicker-Free Rendering:**
- Writes character + attribute bytes directly to VGA text buffer at segment **`0B800h`**.
- Formula: `Offset = (Row × 80 + Col) × 2`.
- **`SHOW` Macro:** Simplifies `PRINT_AT` calls with row, column, color, and string address.
- **Screen Clipping:** `PRINT_AT` and `PRINT_NUM` prevent row wrap-around or out-of-bounds writes.
- **Dirty-Lamp Optimization (`DRAW_LAMPS`):** Tracks `ns_shown` and `ew_shown` so signals are redrawn **only** when their lamp color changes.

*Visual:* Screenshot from `docs/screenshots/auto_mode.png` showing the 80×25 text UI.

---

### Slide 10: Modular Program Structure
**Key Procedures:**
- `MAIN`: Initializes `80x25` text mode (`INT 10h`), hides cursor, runs polling loop.
- `HANDLE_KEY`: Processes uppercase-normalized keys and sets `redraw` flag.
- `CHECK_CLOCK` & `ONE_SECOND`: Tracks 1-second intervals and drives `M_AUTO` / `M_NIGHT`.
- `NEXT_PHASE` & `LOAD_TIMER`: Enforces phase transitions, pedestrian insertion, and durations.
- `DRAW_STATIC`, `DRAW_LAMPS`, `DRAW_TIMER`, `DRAW_STATUS`: Separates static UI from dynamic updates.

---

### Slide 11: Testing & Verification
**Test Environment:** `emu8086` (and `DOSBox-X` / Vite web visualiser for extended testing).

**Verified Test Cases:**
1. **Clean Assembly:** Assembles in `emu8086` with zero errors.
2. **Mutual Exclusion:** NS and EW are never Green or Yellow simultaneously in Auto or Manual mode.
3. **All-Red Gap:** Every Green/Yellow transition passes through a 2-second All-Red phase (`2` or `5`).
4. **Pedestrian Safety:** Pressing `P` sets `WAITING`, triggers 8 s `WALK NOW` after next all-red, then resumes `resume_to`.
5. **Mode Transitions:** `E` forces all-red; `F` blinks yellow; `A`/`M` recover safely via Phase 5.
6. **Live Stats & Controls:** `+`/`-` clamps green time (`5..10 s`), `R` resets counters, `Q` exits cleanly.

---

### Slide 12: Limitations & Future Work
**Limitations:**
- Timing accuracy depends on emulator CPU speed and host clock polling.
- Base 8086 program renders in 80×25 text mode; `emu8086` cannot access real host COM ports directly (requires `DOSBox-X` for serial link).

**Future Work:**
- Connect live `DOSBox-X` COM1 stream to the Arduino Uno LED circuit and Web Visualiser.
- Add vehicle-density sensors for adaptive green timing.
- Implement emergency vehicle green-wave corridors across multiple intersections.

---

### Slide 13: Conclusion & Q/A
**Conclusion:**
- Successfully designed and implemented a **safe, responsive, modular** 8086 Assembly Traffic Light Controller.
- Demonstrated practical mastery of **state machines**, **lookup tables**, **BIOS/DOS interrupts**, and **direct video memory**.

**Thank You! Questions?**
