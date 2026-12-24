# Traffic Light Controller Simulation (8086 Assembly)
## Complete Project Report

---

### Title Page

**DEPARTMENT OF COMPUTING AND ARTIFICIAL INTELLIGENCE**  
**Course:** Computer Organization and Assembly Language (COAL)  

# TRAFFIC LIGHT CONTROLLER SIMULATION  
### An 8086 Assembly Language Project (emu8086)

**Group Members:**
| Sr. No. | Name | Roll No. |
| :---: | :--- | :--- |
| 1 | Abira Batool | 2302112 |
| 2 | Syed Hassan Mubarak | 2504562 |
| 3 | Zain Abdullah | 2304633 |

**Class:** BS IT 3A  
**Submitted to:** Ma’am Waseeqa Ghazanfer  
**Date:** 3rd December 2026  

---

### Abstract
This project presents a real-time **Traffic Light Controller Simulation** for a two-way (North-South and East-West) intersection, implemented in **8086 Assembly Language** using `emu8086`. The system models a deterministic 7-phase state machine that guarantees mutual exclusion—ensuring conflicting directions never receive right-of-way simultaneously—while inserting mandatory all-red clearance intervals between directional transitions. It supports four operating modes (**Automatic**, **Manual**, **Emergency**, and **Night Flashing**), interactive **pedestrian crossing requests**, adjustable green-light durations, and live statistics tracking. To maintain responsive keyboard input without blocking the signal timer, the controller uses a non-blocking polling loop combining BIOS keyboard interrupts (`INT 16h`) with DOS system clock reads (`INT 21h / AH=2Ch`) and writes directly to VGA text video memory (`0B800h`) for flicker-free rendering. Alongside the core 8086 assembly program, the project repository includes an **Arduino Uno** LED/buzzer firmware and an interactive **React + TypeScript + PixiJS** web visualiser that mirror the same state machine.

---

### Table of Contents
1. **Chapter 1: Introduction**
   - 1.1 Background
   - 1.2 Problem Statement
   - 1.3 Objectives
   - 1.4 Scope and Out-of-Scope
2. **Chapter 2: System Design & Methodology**
   - 2.1 State-Machine Architecture & Lookup Tables
   - 2.2 Operating Modes & Safety Rules
   - 2.3 Keyboard Controls
   - 2.4 Non-Blocking Timing & Input Polling
   - 2.5 Direct Video Memory Display (`0B800h`)
   - 2.6 Extended Workspace Integration (Serial, Arduino, Web Visualiser)
3. **Chapter 3: Implementation Details**
   - 3.1 Data Segment, Constants & Macros
   - 3.2 Procedure-by-Procedure Breakdown
4. **Chapter 4: Tools, Testing & Verification**
   - 4.1 Development Tools & Interrupts Used
   - 4.2 Test Cases & Verification Results
   - 4.3 Proposal vs. Final Implementation Notes
5. **Chapter 5: Limitations & Future Work**
6. **Chapter 6: Conclusion**
7. **Appendix A: Complete 8086 Assembly Source Code**

---

## Chapter 1: Introduction

### 1.1 Background
Traffic signal controllers are safety-critical embedded systems that regulate the flow of vehicles and pedestrians at road intersections. Implementing a traffic controller in **8086 Assembly Language** provides direct insight into how low-level software manages hardware-like timing, asynchronous user input, state transitions, and memory-mapped video output without high-level operating system abstractions.

### 1.2 Problem Statement
A traffic signal controller must **never** give both intersecting roads (North-South and East-West) a green or yellow light at the same time. In addition to normal timed cycling, a practical controller must handle pedestrian crossing requests, emergency all-red halts, and nighttime flashing yellow operation. Achieving all of this in 8086 assembly requires a non-blocking architecture where keyboard commands are processed immediately while an accurate 1-second timer runs continuously in the background.

### 1.3 Objectives
- Implement a safe, deterministic **7-phase traffic light sequence** with mandatory **all-red clearance gaps** between directions.
- Provide four distinct operating modes: **Automatic**, **Manual**, **Emergency**, and **Night Flashing**.
- Serve **pedestrian crossing requests** safely after the next all-red clearance phase.
- Render **color-coded signal lamps**, a live **countdown timer**, and **running statistics** (cycles completed, crossings served, emergencies) on an 80×25 text display.
- Apply core 8086 programming techniques including **macros**, **modular procedures**, **lookup tables**, **BIOS/DOS interrupts**, and **direct video memory addressing**.

### 1.4 Scope and Out-of-Scope
- **In Scope:** An interactive on-screen simulation of a single two-way (North-South and East-West) intersection in 8086 assembly (`emu8086`), accompanied in the project repository by an Arduino Uno LED/buzzer sketch and a 2D web visualiser.
- **Out of Scope:** Physical roadside traffic hardware, inductive vehicle-density sensors, and multi-intersection green-wave coordination.

---

## Chapter 2: System Design & Methodology

### 2.1 State-Machine Architecture & Lookup Tables
The controller is structured as a **7-phase finite state machine** (`phase` values `0` through `6`). Rather than using complex conditional branches to determine lamp colors, two 7-byte lookup tables map each phase directly to the North-South and East-West lamp states:

```asm
; Phase:      0        1         2      3        4         5      6
ns_table DB L_GREEN, L_YELLOW, L_RED, L_RED,   L_RED,    L_RED, L_RED
ew_table DB L_RED,   L_RED,    L_RED, L_GREEN, L_YELLOW, L_RED, L_RED
```

| Phase | North-South | East-West | Duration | Description |
| :---: | :---: | :---: | :---: | :--- |
| **0** | GREEN | RED | `green_time` (5–10 s, default 10 s) | North-South traffic flows |
| **1** | YELLOW | RED | `yellow_time` (5 s) | North-South prepares to stop |
| **2** | RED | RED | `clear_time` (2 s) | All-red clearance gap |
| **3** | RED | GREEN | `green_time` (5–10 s, default 10 s) | East-West traffic flows |
| **4** | RED | YELLOW | `yellow_time` (5 s) | East-West prepares to stop |
| **5** | RED | RED | `clear_time` (2 s) | All-red clearance gap; increments `cycle_count` |
| **6** | RED | RED | `walk_time` (8 s) | Pedestrian Walk phase; resumes saved `resume_to` phase |

**Safety Invariant:** Across all phases `0`–`6`, at least one direction is always `L_RED`. When a pedestrian request (`ped_wait = 1`) is active, `NEXT_PHASE` intercepts the transition out of an all-red phase (`2` or `5`), saves the upcoming green phase in `resume_to`, enters Phase `6` (`WALK NOW`), and increments `ped_count`.

### 2.2 Operating Modes & Safety Rules
1. **Automatic (`M_AUTO = 0`):** Decrements `timer` once per second and automatically calls `NEXT_PHASE` when `timer` reaches `0`.
2. **Manual (`M_MANUAL = 1`):** Freezes the countdown (`--`) and holds the current phase until the user presses `N`.
3. **Emergency (`M_EMERG = 2`):** Immediately forces both North-South and East-West lamps to `L_RED` and increments `emerg_count`. Exiting Emergency mode via `A` or `M` calls `LEAVE_SPECIAL`, which safely restarts the sequence at **Phase 5 (All-Red, 2 s)** before any green light is shown.
4. **Night Flashing (`M_NIGHT = 3`):** Clears any pending pedestrian request and toggles `blink` every second to flash both `YELLOW` lamps ON and OFF. Exiting via `A` or `M` also passes through `LEAVE_SPECIAL`.

### 2.3 Keyboard Controls
| Key | Feature | Behavior |
| :---: | :--- | :--- |
| **`A`** | Automatic Mode | Switches to Automatic mode; resets clock and loads timer. |
| **`M`** | Manual Mode | Switches to Manual mode; holds current signal state. |
| **`N`** | Next Phase | Advances one phase forward (active only in Manual mode). |
| **`E`** | Emergency | Forces both directions RED; increments `emerg_count`. |
| **`P`** | Pedestrian | Queues an 8-second walk phase for the next all-red clearance. |
| **`F`** | Night Mode | Toggles both yellow lamps on/off every second. |
| **`+` / `=`** | Increase Green | Increases `green_time` by 1 s (up to `MAX_GREEN = 10`). |
| **`-`** | Decrease Green | Decreases `green_time` by 1 s (down to `MIN_GREEN = 5`). |
| **`R`** | Reset Stats | Resets `cycle_count`, `ped_count`, and `emerg_count` to `0`. |
| **`Q`** | Quit | Restores 80×25 text mode, prints exit message, and exits to DOS. |

### 2.4 Non-Blocking Timing & Input Polling
A blocking delay loop would make the keyboard unresponsive. Instead, `MAIN_LOOP` polls `INT 16h / AH=01h` on every iteration:
- If a key is waiting, `INT 16h / AH=00h` reads it, converts lowercase `'a'..'z'` to uppercase, and dispatches it to `HANDLE_KEY`.
- To avoid excessive DOS clock calls, `poll_cnt` (initialized to `POLL_DIV = 8`) ensures `CHECK_CLOCK` runs once every 8 loop passes.
- `GET_NOW` calls `INT 21h / AH=2Ch` (Get System Time) and computes total hundredths of a second within the current minute: $\text{AX} = (\text{seconds} \times 100) + \text{hundredths}$ (range `0..5999`).
- `CHECK_CLOCK` subtracts `last_tick` from `GET_NOW` (adding `6000` on minute rollover) and loops in `100`-hundredth (1-second) steps, calling `ONE_SECOND` for each elapsed second and returning the highest-priority redraw level (`UPD_NONE`, `UPD_TIMER`, `UPD_LAMPS`, or `UPD_FULL`).

### 2.5 Direct Video Memory Display (`0B800h`)
Instead of slow BIOS character output (`INT 10h / AH=0Eh`), the program writes directly to the 80×25 VGA text buffer at segment `0B800h`:
- Each screen cell occupies 2 bytes: `[ASCII character][Attribute byte]` at byte offset `((row × 80) + col) × 2`.
- `PRINT_AT` and `PRINT_NUM` include boundary checks (`row < 25`, `col < 80`) to prevent wrapping or writing past the screen.
- `DRAW_LAMPS` caches the currently displayed states in `ns_shown` and `ew_shown`, redrawing a signal tower only when its lamp color actually changes.

### 2.6 Extended Workspace Integration
In addition to the standalone 8086 assembly program, the project repository includes:
- **Serial Protocol (`assembly/traffic_light.asm`):** An enhanced version with `SERIAL_INIT`, `SEND_CHAR`, and `SEND_PHASE` transmitting single-byte ASCII commands (`'0'..'6'`, `'E'`, `'F'`, `'A'`, `'M'`, `'P'`) over `COM1` at `9600 8N1`.
- **Arduino Uno Sketch (`arduino/traffic_light/traffic_light.ino`):** Reads serial bytes at 9600 baud to drive 6 physical LEDs (`D2`–`D4` for NS, `D5`–`D7` for EW) and a pedestrian buzzer on `D10`.
- **Web Visualiser (`src/`):** A Vite + React + TypeScript + PixiJS 2D intersection simulation with moving vehicles, waiting pedestrians, an ambulance, night headlights, and Web Serial support (`src/serial/`).

---

## Chapter 3: Implementation Details

### 3.1 Data Segment, Constants & Macros
- **Constants (`EQU`):** Mode IDs (`M_AUTO`..`M_NIGHT`), lamp states (`L_OFF`..`L_GREEN`), update flags (`UPD_NONE`..`UPD_FULL`), `POLL_DIV = 8`, and phase durations (`yellow_time = 5`, `clear_time = 2`, `walk_time = 8`, `MIN_GREEN = 5`, `MAX_GREEN = 10`).
- **Macro `SHOW`:** Takes `(m_row, m_col, m_clr, m_txt)`, loads `DH`, `DL`, `BL`, and `SI`, and invokes `PRINT_AT`.

### 3.2 Procedure-by-Procedure Breakdown
- **`MAIN`**: Sets `80x25` text mode (`INT 10h / AX=0003h`), hides the cursor (`INT 10h / AH=01h, CX=2607h`), initializes timer and screen, and runs `MAIN_LOOP` until `'Q'` is pressed, then exits via `INT 21h / AX=4C00h`.
- **`GET_NOW` / `RESET_CLOCK` / `CHECK_CLOCK`**: Implement rollover-safe 1/100-second timekeeping using `INT 21h / AH=2Ch` and return the strongest screen update code (`UPD_NONE`..`UPD_FULL`).
- **`HANDLE_KEY`**: Decodes `A`, `M`, `N`, `E`, `P`, `F`, `+`/`=`, `-`, and `R`, updating state variables and setting `redraw = 1` only when a visible change occurs.
- **`LEAVE_SPECIAL`**: Ensures safe recovery from `M_EMERG` or `M_NIGHT` by resetting to Phase `5` (all-red, `clear_time = 2`).
- **`ONE_SECOND`**: Toggles `blink` in `M_NIGHT` (`UPD_LAMPS`) or decrements `timer` in `M_AUTO` (`UPD_TIMER` or `NEXT_PHASE` + `UPD_FULL`).
- **`NEXT_PHASE` & `LOAD_TIMER`**: Advance the 7-phase state machine, insert Phase `6` when `ped_wait = 1`, increment `cycle_count` at the end of Phase `4`, and load the corresponding duration into `timer`.
- **`PRINT_AT` & `PRINT_NUM`**: Render null-terminated strings and 16-bit unsigned integers directly into `0B800h`, clearing 5 cells before printing numbers to avoid leftover digits.
- **`DRAW_SIGNAL`, `DRAW_STATIC`, `DRAW_TIMER`, `DRAW_LAMPS`, `DRAW_STATUS`**: Draw the static UI once at startup and selectively update only changed lamps, timer digits, mode text, pedestrian status, and statistics.

---

## Chapter 4: Tools, Testing & Verification

### 4.1 Development Tools & Interrupts Used
- **Assembler / Emulator:** `emu8086` (with `DOSBox-X` for optional COM1 serial testing).
- **Interrupts:**
  - `INT 10h`: Video mode initialization (`AX=0003h`) and cursor hiding (`AH=01h`).
  - `INT 16h`: Non-blocking keyboard status (`AH=01h`) and key read (`AH=00h`).
  - `INT 21h`: System time (`AH=2Ch`), exit string display (`AH=09h`), and program termination (`AX=4C00h`).

### 4.2 Test Cases & Verification Results
| Test Case | Action | Expected & Verified Behavior |
| :--- | :--- | :--- |
| **Assembly Build** | Assemble in `emu8086` | Assembles cleanly with 0 errors. |
| **Mutual Exclusion** | Observe all phases `0`–`6` in Auto/Manual | NS and EW are never Green or Yellow simultaneously. |
| **All-Red Clearance** | Watch transitions `1 → 2 → 3` and `4 → 5 → 0` | 2-second All-Red gap occurs before every green phase. |
| **Pedestrian Walk** | Press `P` during Green/Yellow | Status shows `WAITING`; 8 s `WALK NOW` (Phase 6) runs after next all-red; resumes saved phase. |
| **Emergency Halt** | Press `E`, then `A` or `M` | Both signals turn RED immediately; `emerg_count` increments; exiting restarts at Phase 5. |
| **Night Flashing** | Press `F` | Both Yellow lamps blink at 1 Hz; timer shows `--`. |
| **Green Adjustment** | Press `+` and `-` | `green_time` adjusts within `5..10` s. |
| **Reset & Quit** | Press `R`, then `Q` | `R` zeroes all 3 counters; `Q` clears screen, prints exit message, and exits to DOS. |

### 4.3 Proposal vs. Final Implementation Notes
1. **Timing Interrupt:** The initial proposal outlined `INT 1Ah` (~18.2 ticks/sec); the final implementation uses `INT 21h / AH=2Ch` (1/100 s resolution) for cleaner 1-second boundary tracking and minute-rollover handling.
2. **Phase Durations:** The proposal suggested 3 s yellow and 5–30 s green; the final assembly code uses `yellow_time = 5` s and `MIN_GREEN = 5` to `MAX_GREEN = 10` s (default 10 s) for brisk interactive demonstration.

---

## Chapter 5: Limitations & Future Work
- **Emulator Timing Dependency:** Execution speed and polling responsiveness depend on the host emulator's clock emulation.
- **On-Screen Simulation:** The standalone `emu8086` build simulates signals in 80×25 text mode and cannot directly access host COM ports (live serial output requires `DOSBox-X`).
- **Future Work:**
  - Integrate vehicle-density sensors for adaptive green-light durations.
  - Extend the protocol to coordinate multiple intersections (green-wave corridors for emergency vehicles).
  - Run full end-to-end hardware verification with `DOSBox-X`, Web Serial, and the Arduino Uno LED circuit.

---

## Chapter 6: Conclusion
The **Traffic Light Controller Simulation** successfully demonstrates how a safety-critical, interactive real-time system can be engineered in **8086 Assembly Language**. Through lookup-table state management, non-blocking keyboard and clock polling, modular procedures, and direct video memory rendering, the program satisfies all safety invariants and functional requirements while remaining clean, responsive, and extensible.

---

## Appendix A: Complete 8086 Assembly Source Code

```asm
.MODEL SMALL
.STACK 100h

; print a string at row, column, colour
SHOW MACRO m_row, m_col, m_clr, m_txt
    MOV DH, m_row
    MOV DL, m_col
    MOV BL, m_clr
    LEA SI, m_txt
    CALL PRINT_AT
ENDM

.DATA
    ; Modes
    M_AUTO      EQU 0
    M_MANUAL    EQU 1
    M_EMERG     EQU 2
    M_NIGHT     EQU 3

    ; Lamp values
    L_OFF       EQU 0
    L_RED       EQU 1
    L_YELLOW    EQU 2
    L_GREEN     EQU 3

    ; What the clock check asks the main loop to redraw
    UPD_NONE    EQU 0
    UPD_TIMER   EQU 1
    UPD_LAMPS   EQU 2
    UPD_FULL    EQU 3

    ; Number of main-loop passes between DOS clock reads
    POLL_DIV    EQU 8

    ; Phases
    ; 0 NS green    1 NS yellow    2 all red
    ; 3 EW green    4 EW yellow    5 all red
    ; 6 pedestrian walk (all red)
    ns_table    DB L_GREEN, L_YELLOW, L_RED, L_RED,   L_RED,    L_RED, L_RED
    ew_table    DB L_RED,   L_RED,    L_RED, L_GREEN, L_YELLOW, L_RED, L_RED

    ; Durations in seconds
    green_time  DB 10
    yellow_time EQU 5
    clear_time  EQU 2
    walk_time   EQU 8
    MIN_GREEN   EQU 5
    MAX_GREEN   EQU 10

    mode        DB M_AUTO
    phase       DB 0
    timer       DB 10
    resume_to   DB 3        ; phase that follows the walk phase
    ped_wait    DB 0
    blink       DB 0
    last_tick   DW 0        ; last counted second boundary (1/100 s, 0..5999)
    poll_cnt    DB POLL_DIV
    redraw      DB 0        ; set by HANDLE_KEY when the screen must be updated

    cycle_count DW 0
    ped_count   DW 0
    emerg_count DW 0

    ns_lamp     DB 0
    ew_lamp     DB 0
    ns_shown    DB 0FFh     ; lamp state currently on screen (FFh = nothing yet)
    ew_shown    DB 0FFh

    title1      DB '+', 70 DUP('-'), '+', 0
    title2      DB '|', 17 DUP(' '), 'TRAFFIC LIGHT CONTROLLER SIMULATION', 18 DUP(' '), '|', 0
    ns_label    DB 'NORTH-SOUTH', 0
    ew_label    DB 'EAST-WEST', 0
    lamp_on     DB 8 DUP(0DBh), 0

    txt_off     DB 'OFF   ', 0
    txt_red     DB 'RED   ', 0
    txt_yellow  DB 'YELLOW', 0
    txt_green   DB 'GREEN ', 0

    mode_label  DB 'Mode            :', 0
    time_label  DB 'Time left (s)   :', 0
    green_label DB 'Green time (s)  :', 0
    ped_label   DB 'Pedestrian      :', 0
    cyc_label   DB 'Cycles completed:', 0
    pcnt_label  DB 'Crossings served:', 0
    ecnt_label  DB 'Emergencies     :', 0

    name_auto   DB 'AUTOMATIC     ', 0
    name_manual DB 'MANUAL        ', 0
    name_emerg  DB 'EMERGENCY     ', 0
    name_night  DB 'NIGHT FLASHING', 0

    ped_idle    DB '-             ', 0
    ped_waiting DB 'WAITING       ', 0
    ped_walking DB 'WALK NOW      ', 0

    no_time     DB '--   ', 0

    help1       DB '[A]uto  [M]anual  [N]ext  [E]mergency  [P]edestrian', 0
    help2       DB '[F] Night  [+/-] Green time  [R]eset stats  [Q]uit', 0

    exit_msg    DB 'Thank you for using Traffic Light Controller!', 0Dh, 0Ah
                DB 'Project by: Abira Batool, Syed Hassan Mubarak, Zain Abdullah', 0Dh, 0Ah, '$'

.CODE
MAIN PROC
    MOV AX, @DATA
    MOV DS, AX

    MOV AX, 0003h           ; 80x25 text mode, clears screen
    INT 10h
    MOV AH, 01h             ; hide cursor
    MOV CX, 2607h
    INT 10h

    CALL LOAD_TIMER         ; timer comes from the phase table, not a constant
    CALL DRAW_STATIC
    CALL DRAW_STATUS
    CALL RESET_CLOCK
    MOV poll_cnt, POLL_DIV

MAIN_LOOP:
    MOV AH, 01h             ; key waiting? (cheap, done every pass)
    INT 16h
    JZ NO_KEY
    MOV AH, 00h             ; read it
    INT 16h
    CMP AL, 'a'
    JB GOT_KEY
    CMP AL, 'z'
    JA GOT_KEY
    SUB AL, 20h             ; to upper case
GOT_KEY:
    CMP AL, 'Q'
    JNE NOT_QUIT
    JMP QUIT
NOT_QUIT:
    MOV redraw, 0
    CALL HANDLE_KEY
    CMP redraw, 0           ; redraw only if the key changed something
    JE NO_KEY
    CALL DRAW_STATUS

NO_KEY:
    DEC poll_cnt            ; read the DOS clock only every POLL_DIV passes
    JZ POLL_CLOCK
    JMP MAIN_LOOP

POLL_CLOCK:
    MOV poll_cnt, POLL_DIV
    CALL CHECK_CLOCK        ; AL = UPD_xxx
    CMP AL, UPD_FULL
    JE DO_FULL
    CMP AL, UPD_LAMPS
    JE DO_LAMPS
    CMP AL, UPD_TIMER
    JE DO_TIMER
    JMP MAIN_LOOP
DO_FULL:
    CALL DRAW_STATUS
    JMP MAIN_LOOP
DO_LAMPS:
    CALL DRAW_LAMPS
    JMP MAIN_LOOP
DO_TIMER:
    CALL DRAW_TIMER
    JMP MAIN_LOOP

QUIT:
    MOV AX, 0003h
    INT 10h
    LEA DX, exit_msg
    MOV AH, 09h
    INT 21h
    MOV AX, 4C00h
    INT 21h
MAIN ENDP

; ---------- AX = current time in 1/100 s since the start of the minute ----------
GET_NOW PROC
    PUSH BX
    PUSH CX
    PUSH DX
    MOV AH, 2Ch             ; DOS get time: DH = seconds, DL = 1/100 s
    INT 21h
    MOV BL, DL              ; hundredths
    MOV BH, 0
    MOV AL, DH
    MOV AH, 0
    MOV CL, 100
    MUL CL                  ; AX = seconds * 100  (max 5900)
    ADD AX, BX              ; + hundredths        (max 5999)
    POP DX
    POP CX
    POP BX
    RET
GET_NOW ENDP

; ---------- restart the one-second clock from "now" ----------
RESET_CLOCK PROC
    PUSH AX
    CALL GET_NOW
    MOV last_tick, AX
    POP AX
    RET
RESET_CLOCK ENDP

; ---------- count every whole second that has elapsed ----------
; returns AL = UPD_NONE / UPD_TIMER / UPD_LAMPS / UPD_FULL
CHECK_CLOCK PROC
    PUSH BX
    PUSH CX
    PUSH DX
    MOV BL, UPD_NONE        ; strongest redraw request so far
    CALL GET_NOW
    SUB AX, last_tick       ; elapsed 1/100 s since the last counted second
    JAE CC_ELAPSED
    ADD AX, 6000            ; clock passed 59.99 -> 0.00 (rollover)
CC_ELAPSED:
    MOV DX, AX
CC_LOOP:
    CMP DX, 100
    JB CC_END               ; less than one full second left
    SUB DX, 100
    ADD last_tick, 100      ; advance the reference by exactly one second
    CMP last_tick, 6000
    JB CC_TICK
    SUB last_tick, 6000
CC_TICK:
    CALL ONE_SECOND         ; AL = what changed
    CMP AL, BL
    JBE CC_LOOP
    MOV BL, AL
    JMP CC_LOOP
CC_END:
    MOV AL, BL
    POP DX
    POP CX
    POP BX
    RET
CHECK_CLOCK ENDP

; ---------- act on the key in AL ----------
HANDLE_KEY PROC
    CMP AL, 'A'
    JNE HK_M
    CMP mode, M_AUTO
    JE HK_A_DONE
    CALL LEAVE_SPECIAL
    MOV mode, M_AUTO
    CALL LOAD_TIMER
    CALL RESET_CLOCK
    MOV redraw, 1
HK_A_DONE:
    RET
HK_M:
    CMP AL, 'M'
    JNE HK_N
    CMP mode, M_MANUAL
    JE HK_M_DONE
    CALL LEAVE_SPECIAL
    MOV mode, M_MANUAL
    MOV redraw, 1
HK_M_DONE:
    RET
HK_N:
    CMP AL, 'N'
    JNE HK_E
    CMP mode, M_MANUAL
    JNE HK_N_DONE
    CALL NEXT_PHASE
    MOV redraw, 1
HK_N_DONE:
    RET
HK_E:
    CMP AL, 'E'
    JNE HK_P
    CMP mode, M_EMERG
    JE HK_E_DONE
    MOV mode, M_EMERG
    INC emerg_count
    MOV redraw, 1
HK_E_DONE:
    RET
HK_P:
    CMP AL, 'P'
    JNE HK_F
    CMP phase, 6            ; already walking
    JE HK_P_DONE
    CMP mode, M_AUTO
    JE HK_P_SET
    CMP mode, M_MANUAL
    JNE HK_P_DONE
HK_P_SET:
    CMP ped_wait, 1         ; already waiting
    JE HK_P_DONE
    MOV ped_wait, 1
    MOV redraw, 1
HK_P_DONE:
    RET
HK_F:
    CMP AL, 'F'
    JNE HK_PLUS
    CMP mode, M_NIGHT       ; already in night mode: keep blinking undisturbed
    JE HK_F_DONE
    MOV mode, M_NIGHT
    MOV blink, 1
    MOV ped_wait, 0
    CALL RESET_CLOCK
    MOV redraw, 1
HK_F_DONE:
    RET
HK_PLUS:
    CMP AL, '+'
    JE HK_INC
    CMP AL, '='             ; same key without Shift
    JNE HK_MINUS
HK_INC:
    CMP green_time, MAX_GREEN
    JAE HK_INC_DONE
    INC green_time
    MOV redraw, 1
HK_INC_DONE:
    RET
HK_MINUS:
    CMP AL, '-'
    JNE HK_R
    CMP green_time, MIN_GREEN
    JBE HK_DEC_DONE
    DEC green_time
    MOV redraw, 1
HK_DEC_DONE:
    RET
HK_R:
    CMP AL, 'R'
    JNE HK_DONE
    MOV cycle_count, 0
    MOV ped_count, 0
    MOV emerg_count, 0
    MOV redraw, 1
HK_DONE:
    RET
HANDLE_KEY ENDP

; ---------- leaving emergency/night: restart from all red ----------
LEAVE_SPECIAL PROC
    CMP mode, M_EMERG
    JE LS_RESTART
    CMP mode, M_NIGHT
    JNE LS_DONE
LS_RESTART:
    MOV phase, 5            ; all red, then NS green
    MOV timer, clear_time
    CALL RESET_CLOCK
LS_DONE:
    RET
LEAVE_SPECIAL ENDP

; ---------- runs once per elapsed second ----------
; returns AL = UPD_NONE / UPD_TIMER / UPD_LAMPS / UPD_FULL
ONE_SECOND PROC
    CMP mode, M_NIGHT
    JNE OS_AUTO
    XOR blink, 1
    MOV AL, UPD_LAMPS       ; only the lamps change while blinking
    RET
OS_AUTO:
    CMP mode, M_AUTO
    JNE OS_NO_CHANGE
    DEC timer
    JNZ OS_TIMER
    CALL NEXT_PHASE
    MOV AL, UPD_FULL
    RET
OS_TIMER:
    MOV AL, UPD_TIMER
    RET
OS_NO_CHANGE:
    MOV AL, UPD_NONE
    RET
ONE_SECOND ENDP

; ---------- advance to the next safe phase ----------
NEXT_PHASE PROC
    MOV AL, phase
    CMP AL, 6               ; walk finished
    JNE NP_NOT_WALK
    MOV AL, resume_to
    JMP NP_SET

NP_NOT_WALK:
    CMP AL, 2               ; end of an all-red phase?
    JE NP_CLEAR
    CMP AL, 5
    JE NP_CLEAR
    INC AL
    CMP AL, 5               ; EW yellow ended = one full cycle
    JNE NP_SET
    INC cycle_count
    JMP NP_SET

NP_CLEAR:
    INC AL                  ; 2 -> 3, 5 -> 6
    CMP AL, 6
    JNE NP_PED
    MOV AL, 0               ; 5 -> 0
NP_PED:
    CMP ped_wait, 1
    JNE NP_SET
    MOV resume_to, AL
    MOV ped_wait, 0
    INC ped_count
    MOV AL, 6

NP_SET:
    MOV phase, AL
    CALL LOAD_TIMER
    RET
NEXT_PHASE ENDP

; ---------- set the timer for the current phase ----------
LOAD_TIMER PROC
    MOV AL, phase
    CMP AL, 0
    JE LT_GREEN
    CMP AL, 3
    JE LT_GREEN
    CMP AL, 1
    JE LT_YELLOW
    CMP AL, 4
    JE LT_YELLOW
    CMP AL, 6
    JE LT_WALK
    MOV timer, clear_time
    RET
LT_GREEN:
    MOV AL, green_time
    MOV timer, AL
    RET
LT_YELLOW:
    MOV timer, yellow_time
    RET
LT_WALK:
    MOV timer, walk_time
    RET
LOAD_TIMER ENDP

; ---------- direct video memory print (0-terminated) ----------
; DH = row, DL = column, BL = colour, SI = string
; Clipped to the screen: nothing is drawn outside 80x25 and the text
; never wraps onto the next row.  All registers preserved.
PRINT_AT PROC
    PUSH AX
    PUSH BX
    PUSH CX
    PUSH DX
    PUSH SI
    PUSH DI
    PUSH ES

    CMP DH, 25              ; row off screen?
    JAE PA_DONE
    CMP DL, 80              ; column off screen?
    JAE PA_DONE

    MOV AX, 0B800h
    MOV ES, AX

    MOV AL, DH
    MOV AH, 0
    MOV CL, 80
    MUL CL                  ; AX = row * 80
    MOV CL, DL
    MOV CH, 0
    ADD AX, CX              ; AX = row * 80 + col
    SHL AX, 1               ; AX = byte offset
    MOV DI, AX

    MOV CL, 80
    SUB CL, DL              ; CL = cells left on this row (1..80)
    MOV CH, 0

PA_NEXT:
    MOV AL, [SI]
    CMP AL, 0
    JE PA_DONE
    MOV AH, BL
    MOV ES:[DI], AX
    ADD DI, 2
    INC SI
    LOOP PA_NEXT            ; stops at the end of the row

PA_DONE:
    POP ES
    POP DI
    POP SI
    POP DX
    POP CX
    POP BX
    POP AX
    RET
PRINT_AT ENDP

; ---------- print the number in AX at DH,DL via video memory ----------
; Clears 5 cells first, so no leftover digits remain.  Clipped to screen.
PRINT_NUM PROC
    PUSH AX
    PUSH BX
    PUSH CX
    PUSH DX
    PUSH SI
    PUSH DI
    PUSH ES

    CMP DH, 25              ; row off screen?
    JAE PN_EXIT
    CMP DL, 75              ; the 5 cells must fit on the row
    JA PN_EXIT

    PUSH AX                 ; save number to print
    MOV AX, 0B800h
    MOV ES, AX

    MOV AL, DH
    MOV AH, 0
    MOV CL, 80
    MUL CL
    MOV CL, DL
    MOV CH, 0
    ADD AX, CX
    SHL AX, 1
    MOV DI, AX

    ; erase old value (5 spaces)
    PUSH DI
    MOV CX, 5
    MOV AX, 0F20h
PN_CLR:
    MOV ES:[DI], AX
    ADD DI, 2
    LOOP PN_CLR
    POP DI

    POP AX                  ; restore number
    MOV BX, 10
    MOV CX, 0
PN_DIV:
    MOV DX, 0
    DIV BX
    PUSH DX
    INC CX
    CMP AX, 0
    JNE PN_DIV
PN_OUT:
    POP AX
    ADD AL, '0'
    MOV AH, 0Fh             ; white text
    MOV ES:[DI], AX
    ADD DI, 2
    LOOP PN_OUT

PN_EXIT:
    POP ES
    POP DI
    POP SI
    POP DX
    POP CX
    POP BX
    POP AX
    RET
PRINT_NUM ENDP

; ---------- draw one signal ----------
; AL = lit lamp, DL = column
DRAW_SIGNAL PROC
    PUSH AX
    PUSH BX
    PUSH DX
    PUSH SI
    LEA SI, lamp_on

    MOV DH, 6               ; red lamp
    MOV BL, 08h
    CMP AL, L_RED
    JNE DS_R
    MOV BL, 0Ch             ; primary red
DS_R:
    CALL PRINT_AT

    MOV DH, 8               ; yellow lamp
    MOV BL, 08h
    CMP AL, L_YELLOW
    JNE DS_Y
    MOV BL, 0Eh             ; primary yellow
DS_Y:
    CALL PRINT_AT

    MOV DH, 10              ; green lamp
    MOV BL, 08h
    CMP AL, L_GREEN
    JNE DS_G
    MOV BL, 0Ah             ; primary green
DS_G:
    CALL PRINT_AT

    ADD DL, 1               ; center colour label under 8-char lamp
    MOV DH, 12
    LEA SI, txt_off
    MOV BL, 08h
    CMP AL, L_RED
    JNE DS_T1
    LEA SI, txt_red
    MOV BL, 0Ch
DS_T1:
    CMP AL, L_YELLOW
    JNE DS_T2
    LEA SI, txt_yellow
    MOV BL, 0Eh
DS_T2:
    CMP AL, L_GREEN
    JNE DS_T3
    LEA SI, txt_green
    MOV BL, 0Ah
DS_T3:
    CALL PRINT_AT

    POP SI
    POP DX
    POP BX
    POP AX
    RET
DRAW_SIGNAL ENDP

; ---------- text that never changes (drawn once) ----------
DRAW_STATIC PROC
    PUSH BX
    PUSH DX
    PUSH SI
    SHOW 0,  4,  09h, title1        ; primary blue header
    SHOW 1,  4,  09h, title2
    SHOW 2,  4,  09h, title1
    SHOW 4,  16, 0Fh, ns_label
    SHOW 4,  53, 0Fh, ew_label
    SHOW 14, 22, 07h, mode_label
    SHOW 15, 22, 07h, time_label
    SHOW 16, 22, 07h, green_label
    SHOW 17, 22, 07h, ped_label
    SHOW 18, 22, 07h, cyc_label
    SHOW 19, 22, 07h, pcnt_label
    SHOW 20, 22, 07h, ecnt_label
    SHOW 22, 14, 0Fh, help1
    SHOW 23, 15, 07h, help2
    POP SI
    POP DX
    POP BX
    RET
DRAW_STATIC ENDP

; ---------- update only the countdown timer ----------
DRAW_TIMER PROC
    PUSH AX
    PUSH BX
    PUSH DX
    PUSH SI
    CMP mode, M_AUTO
    JNE DT_NO_TIME
    MOV DH, 15
    MOV DL, 40
    MOV AL, timer
    MOV AH, 0
    CALL PRINT_NUM
    JMP DT_END
DT_NO_TIME:
    SHOW 15, 40, 08h, no_time
DT_END:
    POP SI
    POP DX
    POP BX
    POP AX
    RET
DRAW_TIMER ENDP

; ---------- work out lamp states and redraw only the lamps that changed ----------
DRAW_LAMPS PROC
    PUSH AX
    PUSH BX
    PUSH DX
    CMP mode, M_EMERG
    JNE LP_NIGHT
    MOV ns_lamp, L_RED      ; emergency: red both ways
    MOV ew_lamp, L_RED
    JMP LP_DRAW
LP_NIGHT:
    CMP mode, M_NIGHT
    JNE LP_NORMAL
    MOV AL, L_OFF           ; night: alternate yellow / off
    CMP blink, 1
    JNE LP_SET
    MOV AL, L_YELLOW
LP_SET:
    MOV ns_lamp, AL
    MOV ew_lamp, AL
    JMP LP_DRAW
LP_NORMAL:
    MOV BL, phase
    MOV BH, 0
    MOV AL, ns_table[BX]
    MOV ns_lamp, AL
    MOV AL, ew_table[BX]
    MOV ew_lamp, AL
LP_DRAW:
    MOV AL, ns_lamp
    CMP AL, ns_shown
    JE LP_EW
    MOV ns_shown, AL
    MOV DL, 17
    CALL DRAW_SIGNAL
LP_EW:
    MOV AL, ew_lamp
    CMP AL, ew_shown
    JE LP_END
    MOV ew_shown, AL
    MOV DL, 53
    CALL DRAW_SIGNAL
LP_END:
    POP DX
    POP BX
    POP AX
    RET
DRAW_LAMPS ENDP

; ---------- redraw everything that can change ----------
DRAW_STATUS PROC
    PUSH AX
    PUSH BX
    PUSH DX
    PUSH SI

    CALL DRAW_LAMPS

    ; mode name (primary colours only)
    MOV DH, 14
    MOV DL, 40
    LEA SI, name_auto
    MOV BL, 0Ah             ; green
    CMP mode, M_MANUAL
    JNE ST_M1
    LEA SI, name_manual
    MOV BL, 09h             ; blue
ST_M1:
    CMP mode, M_EMERG
    JNE ST_M2
    LEA SI, name_emerg
    MOV BL, 0Ch             ; red
ST_M2:
    CMP mode, M_NIGHT
    JNE ST_M3
    LEA SI, name_night
    MOV BL, 0Eh             ; yellow
ST_M3:
    CALL PRINT_AT

    CALL DRAW_TIMER

    MOV DH, 16
    MOV DL, 40
    MOV AL, green_time
    MOV AH, 0
    CALL PRINT_NUM

    ; pedestrian status
    MOV DH, 17
    MOV DL, 40
    LEA SI, ped_idle
    MOV BL, 07h
    CMP ped_wait, 1
    JNE ST_P1
    LEA SI, ped_waiting
    MOV BL, 0Eh             ; yellow
ST_P1:
    CMP phase, 6
    JNE ST_P2
    CMP mode, M_EMERG
    JE ST_P2
    CMP mode, M_NIGHT
    JE ST_P2
    LEA SI, ped_walking
    MOV BL, 0Ah             ; green
ST_P2:
    CALL PRINT_AT

    MOV DH, 18
    MOV DL, 40
    MOV AX, cycle_count
    CALL PRINT_NUM
    MOV DH, 19
    MOV DL, 40
    MOV AX, ped_count
    CALL PRINT_NUM
    MOV DH, 20
    MOV DL, 40
    MOV AX, emerg_count
    CALL PRINT_NUM

    POP SI
    POP DX
    POP BX
    POP AX
    RET
DRAW_STATUS ENDP

END MAIN
```
