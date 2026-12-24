#ifndef ASSEMBLY_BRIDGE_H
#define ASSEMBLY_BRIDGE_H

/**
 * Genuine x86/x64 Inline Assembly Bridge (GCC / MinGW-w64)
 *
 * Implements low-level traffic controller operations using real GNU
 * `asm volatile (...)` inline assembly instructions (SUB, XOR, INC, CMP,
 * ADD, TEST, CMOV) rather than C++ fallback code.
 */
namespace AssemblyBridge {

// Decrements the 1-second countdown timer using `sub $1, %eax` and clamps at 0.
int asmDecrementTimer(int currentTimer);

// Toggles the Night Mode blink bit (0 <-> 1) using bitwise `xor $1, %eax`.
int asmToggleNightBlink(int currentBlink);

// Advances normal phase (0..5) with wrap-around (5 -> 0) using `inc`, `cmp`, `cmove`.
int asmNextNormalPhase(int currentPhase);

// Clamps green_time to [5, 10] after applying delta (+1 or -1) using `add`, `cmp`, `cmov`.
int asmAdjustGreenTime(int currentGreen, int delta, int minGreen, int maxGreen);

// Checks the safety invariant using bitwise `test`/`and`: returns 1 if safe, 0 if conflict.
// Lamp codes: 0=OFF, 1=RED, 2=YELLOW, 3=GREEN. Conflict if both >= 2.
int asmCheckSafetyInvariant(int nsLamp, int ewLamp);

}  // namespace AssemblyBridge

#endif  // ASSEMBLY_BRIDGE_H
