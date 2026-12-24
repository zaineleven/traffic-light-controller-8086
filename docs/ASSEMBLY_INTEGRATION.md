# Assembly Integration & Viva Study Guide

This guide explains how our project works in plain, easy-to-remember language for your university viva.

---

## 1. What Each Part Does

- **8086 Assembly (`assembly/traffic_light.asm`)**: Our original 16-bit DOS traffic light simulation. It defines the 7 phases, the safety rules, and the keyboard controls (`A, M, N, E, P, F, +, -, R, Q`).
- **C++ Backend (`backend/`)**: A Windows server program that runs the traffic light logic on a 1-second timer thread and listens for HTTP requests on port `8080`.
- **Inline Assembly (`backend/assembly_bridge.cpp`)**: Real x86-64 assembly instructions written *inside* C++ using GCC's `asm volatile (...)` syntax.
- **Web Frontend (`src/`)**: A React + PixiJS dashboard in the browser that asks the C++ backend for updates every 500 ms and sends button clicks as REST API requests.

---

## 2. What is Inline Assembly & Why Did We Use It?

Normally, C++ code is compiled into machine instructions by the compiler. **Inline Assembly** lets us write CPU assembly instructions directly inside a C++ function.

In our environment (`g++ 16.2.0` on Windows x64), GCC supports `asm volatile(...)`. We used genuine inline assembly in `backend/assembly_bridge.cpp` for five core operations:

| Function | Assembly Instructions Used | What It Does |
|---|---|---|
| `asmDecrementTimer` | `subl $1`, `cmpl $0`, `cmovl` | Subtracts 1 from the countdown timer and clamps at 0 without branching. |
| `asmToggleNightBlink` | `xorl $1`, `andl $1` | Flips the night-mode blink bit between `0` and `1` using bitwise XOR. |
| `asmNextNormalPhase` | `incl`, `cmpl $6`, `cmovge` | Increments the phase (`0..5`) and wraps `6` back to `0`. |
| `asmAdjustGreenTime` | `addl`, `cmpl`, `cmovl`, `cmovg` | Adds `+1` or `-1` to `greenTime` and clamps it between `5` and `10`. |
| `asmCheckSafetyInvariant` | `movl %eax`, `andl`, `andl $2` | Checks bit 1 of both lamps (`YELLOW=2`, `GREEN=3`) to prove NS and EW are never active at the same time. |

---

## 3. How the Pieces Talk to Each Other

1. The C++ backend starts a background thread that calls `tickOneSecond()` every 1 second.
2. `tickOneSecond()` calls `asmDecrementTimer` (or `asmToggleNightBlink` in Night mode).
3. When the browser loads `http://localhost:5173`, it polls `GET http://localhost:8080/api/status` every 500 ms.
4. When you click **Next Phase**, **Emergency**, **Pedestrian**, or **Green +1s**, the browser sends a `POST` request to the C++ backend.
5. The C++ backend locks a `std::mutex` (so multiple requests never corrupt data), updates the state using the inline assembly bridge, and returns the new JSON state.

---

## 4. Likely Viva Questions & Simple Answers

1. **Q: Why couldn't we use MSVC `__asm`?**
   - **A:** 64-bit MSVC (`cl.exe`) removed inline `__asm` support. Since we use MSYS2 `g++` (GCC), we can write genuine `asm volatile(...)` inline assembly on 64-bit Windows.
2. **Q: What does `xorl $1, %0` do in Night Mode?**
   - **A:** Bitwise XOR with `1` flips the least significant bit: `0 XOR 1 = 1` and `1 XOR 1 = 0`. That toggles the yellow lights ON and OFF every second.
3. **Q: How does `asmCheckSafetyInvariant` guarantee safety?**
   - **A:** Our lamp codes are `OFF=0 (00)`, `RED=1 (01)`, `YELLOW=2 (10)`, `GREEN=3 (11)`. Only `YELLOW` and `GREEN` have bit 1 (`2`) set. Doing `nsLamp AND ewLamp AND 2` gives `0` unless *both* directions are yellow/green at the same time.
4. **Q: Why do we need `std::mutex` in the C++ backend?**
   - **A:** Because the 1-second timer thread and incoming HTTP API threads read and modify the same traffic state at the same time. `std::mutex` ensures only one thread accesses the state at once.
5. **Q: How does Pedestrian Crossing (`P`) work?**
   - **A:** Pressing `P` sets `pedWait = true`. The controller finishes the current green/yellow phase, reaches an all-red phase (`2` or `5`), saves the upcoming phase in `resumeTo`, runs Phase `6` (Walk) for 8 seconds, and then returns to `resumeTo`.
6. **Q: How do you run and demonstrate the project?**
   - **A:** Run `.\run.ps1` in PowerShell. It starts `backend\traffic_backend.exe` on port `8080` and the Vite dashboard on `http://localhost:5173`.
