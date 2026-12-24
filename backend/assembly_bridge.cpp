#include "assembly_bridge.h"

namespace AssemblyBridge {

int asmDecrementTimer(int currentTimer) {
    int result = currentTimer;
    int zero = 0;
    asm volatile(
        "subl $1, %0\n\t"
        "cmpl $0, %0\n\t"
        "cmovl %1, %0\n\t"
        : "+r"(result)
        : "r"(zero)
        : "cc"
    );
    return result;
}

int asmToggleNightBlink(int currentBlink) {
    int result = currentBlink;
    asm volatile(
        "xorl $1, %0\n\t"
        "andl $1, %0\n\t"
        : "+r"(result)
        :
        : "cc"
    );
    return result;
}

int asmNextNormalPhase(int currentPhase) {
    int result = currentPhase;
    int zero = 0;
    asm volatile(
        "incl %0\n\t"
        "cmpl $6, %0\n\t"
        "cmovge %1, %0\n\t"
        : "+r"(result)
        : "r"(zero)
        : "cc"
    );
    return result;
}

int asmAdjustGreenTime(int currentGreen, int delta, int minGreen, int maxGreen) {
    int result = currentGreen;
    asm volatile(
        "addl %1, %0\n\t"
        "cmpl %2, %0\n\t"
        "cmovl %2, %0\n\t"
        "cmpl %3, %0\n\t"
        "cmovg %3, %0\n\t"
        : "+r"(result)
        : "r"(delta), "r"(minGreen), "r"(maxGreen)
        : "cc"
    );
    return result;
}

int asmCheckSafetyInvariant(int nsLamp, int ewLamp) {
    // Active (GREEN=3 or YELLOW=2) has bit 1 set (value & 2 != 0).
    // Conflict occurs only if BOTH nsLamp and ewLamp have bit 1 set.
    int conflict = 0;
    asm volatile(
        "movl %1, %%eax\n\t"
        "andl %2, %%eax\n\t"
        "andl $2, %%eax\n\t"
        "movl %%eax, %0\n\t"
        : "=r"(conflict)
        : "r"(nsLamp), "r"(ewLamp)
        : "%eax", "cc"
    );
    return conflict == 0 ? 1 : 0;
}

}  // namespace AssemblyBridge
