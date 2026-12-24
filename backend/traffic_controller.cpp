#include "traffic_controller.h"
#include "assembly_bridge.h"

#include <sstream>

namespace {
constexpr Lamp NS_TABLE[7] = {
    Lamp::GREEN, Lamp::YELLOW, Lamp::RED, Lamp::RED, Lamp::RED, Lamp::RED, Lamp::RED
};
constexpr Lamp EW_TABLE[7] = {
    Lamp::RED, Lamp::RED, Lamp::RED, Lamp::GREEN, Lamp::YELLOW, Lamp::RED, Lamp::RED
};
}  // namespace

TrafficController::TrafficController()
    : mode_(Mode::AUTO),
      phase_(0),
      timer_(10),
      resumeTo_(3),
      pedWait_(false),
      blink_(false),
      greenTime_(10),
      cycleCount_(0),
      pedCount_(0),
      emergCount_(0) {}

std::string TrafficController::modeToString(Mode m) {
    switch (m) {
        case Mode::AUTO: return "AUTO";
        case Mode::MANUAL: return "MANUAL";
        case Mode::EMERGENCY: return "EMERGENCY";
        case Mode::NIGHT: return "NIGHT";
    }
    return "AUTO";
}

std::string TrafficController::lampToString(Lamp l) {
    switch (l) {
        case Lamp::OFF: return "OFF";
        case Lamp::RED: return "RED";
        case Lamp::YELLOW: return "YELLOW";
        case Lamp::GREEN: return "GREEN";
    }
    return "OFF";
}

std::string TrafficController::phaseName(int phase, Mode mode) {
    if (mode == Mode::EMERGENCY) return "Emergency All Red";
    if (mode == Mode::NIGHT) return "Night Flash Yellow";
    switch (phase) {
        case 0: return "NS Green";
        case 1: return "NS Yellow";
        case 2: return "All Red (Clear)";
        case 3: return "EW Green";
        case 4: return "EW Yellow";
        case 5: return "All Red (Clear)";
        case 6: return "Pedestrian Walk";
        default: return "Unknown";
    }
}

int TrafficController::getPhaseDuration(int phase) const {
    switch (phase) {
        case 0:
        case 3:
            return greenTime_;
        case 1:
        case 4:
            return YELLOW_TIME;
        case 6:
            return WALK_TIME;
        case 2:
        case 5:
        default:
            return CLEAR_TIME;
    }
}

void TrafficController::computeLampsLocked(Lamp& nsOut, Lamp& ewOut) const {
    if (mode_ == Mode::EMERGENCY) {
        nsOut = Lamp::RED;
        ewOut = Lamp::RED;
        return;
    }
    if (mode_ == Mode::NIGHT) {
        Lamp l = blink_ ? Lamp::YELLOW : Lamp::OFF;
        nsOut = l;
        ewOut = l;
        return;
    }
    nsOut = NS_TABLE[phase_];
    ewOut = EW_TABLE[phase_];
}

void TrafficController::advancePhaseLocked() {
    int next = phase_;
    if (phase_ == 6) {
        next = resumeTo_;
    } else if (phase_ == 2 || phase_ == 5) {
        int candidate = (phase_ == 5) ? 0 : 3;
        if (pedWait_) {
            resumeTo_ = candidate;
            pedWait_ = false;
            pedCount_ += 1;
            next = 6;
        } else {
            next = candidate;
        }
    } else {
        // Use inline assembly for normal 0..5 progression
        next = AssemblyBridge::asmNextNormalPhase(phase_);
        if (next == 5) {
            cycleCount_ += 1;
        }
    }

    phase_ = next;
    timer_ = getPhaseDuration(phase_);
}

void TrafficController::leaveSpecialLocked() {
    if (mode_ == Mode::EMERGENCY || mode_ == Mode::NIGHT) {
        phase_ = 5;
        timer_ = CLEAR_TIME;
    }
}

ControllerSnapshot TrafficController::snapshotLocked() const {
    Lamp ns = Lamp::RED;
    Lamp ew = Lamp::RED;
    computeLampsLocked(ns, ew);
    bool safety = true;
    if (mode_ == Mode::AUTO || mode_ == Mode::MANUAL) {
        safety = AssemblyBridge::asmCheckSafetyInvariant(static_cast<int>(ns), static_cast<int>(ew)) == 1;
    }
    bool walkActive = (phase_ == 6 && mode_ != Mode::EMERGENCY && mode_ != Mode::NIGHT);

    return ControllerSnapshot{
        mode_,
        phase_,
        timer_,
        resumeTo_,
        pedWait_,
        blink_,
        greenTime_,
        cycleCount_,
        pedCount_,
        emergCount_,
        ns,
        ew,
        walkActive,
        safety
    };
}

ControllerSnapshot TrafficController::getSnapshot() const {
    std::lock_guard<std::mutex> lock(mtx_);
    return snapshotLocked();
}

void TrafficController::tickOneSecond() {
    std::lock_guard<std::mutex> lock(mtx_);
    if (mode_ == Mode::NIGHT) {
        blink_ = AssemblyBridge::asmToggleNightBlink(blink_ ? 1 : 0) == 1;
        return;
    }
    if (mode_ == Mode::AUTO) {
        timer_ = AssemblyBridge::asmDecrementTimer(timer_);
        if (timer_ <= 0) {
            advancePhaseLocked();
        }
    }
}

bool TrafficController::setMode(const std::string& modeStr, std::string& errOut) {
    std::lock_guard<std::mutex> lock(mtx_);
    if (modeStr == "AUTO") {
        if (mode_ != Mode::AUTO) {
            leaveSpecialLocked();
            mode_ = Mode::AUTO;
            timer_ = getPhaseDuration(phase_);
        }
        return true;
    }
    if (modeStr == "MANUAL") {
        if (mode_ != Mode::MANUAL) {
            leaveSpecialLocked();
            mode_ = Mode::MANUAL;
        }
        return true;
    }
    if (modeStr == "EMERGENCY") {
        if (mode_ != Mode::EMERGENCY) {
            mode_ = Mode::EMERGENCY;
            emergCount_ += 1;
        }
        return true;
    }
    if (modeStr == "NIGHT") {
        if (mode_ != Mode::NIGHT) {
            mode_ = Mode::NIGHT;
            blink_ = true;
            pedWait_ = false;
        }
        return true;
    }
    errOut = "Invalid mode. Expected AUTO, MANUAL, EMERGENCY, or NIGHT.";
    return false;
}

bool TrafficController::nextPhaseManual(std::string& errOut) {
    std::lock_guard<std::mutex> lock(mtx_);
    if (mode_ != Mode::MANUAL) {
        // Automatically switch to MANUAL if requested directly, preserving safety
        leaveSpecialLocked();
        mode_ = Mode::MANUAL;
    }
    advancePhaseLocked();
    (void)errOut;
    return true;
}

bool TrafficController::requestPedestrian(std::string& errOut) {
    std::lock_guard<std::mutex> lock(mtx_);
    if (phase_ == 6) {
        errOut = "Pedestrian walk is already active.";
        return false;
    }
    if (mode_ != Mode::AUTO && mode_ != Mode::MANUAL) {
        errOut = "Pedestrian requests are only accepted in AUTO or MANUAL mode.";
        return false;
    }
    if (!pedWait_) {
        pedWait_ = true;
    }
    return true;
}

bool TrafficController::activateEmergency() {
    std::lock_guard<std::mutex> lock(mtx_);
    if (mode_ != Mode::EMERGENCY) {
        mode_ = Mode::EMERGENCY;
        emergCount_ += 1;
    }
    return true;
}

bool TrafficController::activateNight() {
    std::lock_guard<std::mutex> lock(mtx_);
    if (mode_ != Mode::NIGHT) {
        mode_ = Mode::NIGHT;
        blink_ = true;
        pedWait_ = false;
    }
    return true;
}

bool TrafficController::adjustGreenTime(int delta, std::string& errOut) {
    std::lock_guard<std::mutex> lock(mtx_);
    if (delta != 1 && delta != -1) {
        errOut = "Delta must be +1 or -1.";
        return false;
    }
    greenTime_ = AssemblyBridge::asmAdjustGreenTime(greenTime_, delta, MIN_GREEN, MAX_GREEN);
    return true;
}

bool TrafficController::setGreenTimeValue(int value, std::string& errOut) {
    std::lock_guard<std::mutex> lock(mtx_);
    if (value < MIN_GREEN || value > MAX_GREEN) {
        errOut = "Green time must be between 5 and 10 seconds.";
        return false;
    }
    greenTime_ = value;
    return true;
}

void TrafficController::resetStatistics() {
    std::lock_guard<std::mutex> lock(mtx_);
    cycleCount_ = 0;
    pedCount_ = 0;
    emergCount_ = 0;
}

std::string TrafficController::getStatusJson() const {
    ControllerSnapshot s = getSnapshot();
    std::ostringstream os;
    os << "{"
       << "\"mode\":\"" << modeToString(s.mode) << "\","
       << "\"phase\":" << s.phase << ","
       << "\"phaseName\":\"" << phaseName(s.phase, s.mode) << "\","
       << "\"timer\":" << s.timer << ","
       << "\"resumeTo\":" << s.resumeTo << ","
       << "\"pedWait\":" << (s.pedWait ? "true" : "false") << ","
       << "\"blink\":" << (s.blink ? "true" : "false") << ","
       << "\"greenTime\":" << s.greenTime << ","
       << "\"cycleCount\":" << s.cycleCount << ","
       << "\"pedCount\":" << s.pedCount << ","
       << "\"emergCount\":" << s.emergCount << ","
       << "\"nsLamp\":\"" << lampToString(s.nsLamp) << "\","
       << "\"ewLamp\":\"" << lampToString(s.ewLamp) << "\","
       << "\"pedWalkActive\":" << (s.pedWalkActive ? "true" : "false") << ","
       << "\"safetyOk\":" << (s.safetyOk ? "true" : "false") << ","
       << "\"inlineAssemblyActive\":true"
       << "}";
    return os.str();
}

std::string TrafficController::getLampsJson() const {
    ControllerSnapshot s = getSnapshot();
    std::ostringstream os;
    os << "{"
       << "\"mode\":\"" << modeToString(s.mode) << "\","
       << "\"phase\":" << s.phase << ","
       << "\"ns\":\"" << lampToString(s.nsLamp) << "\","
       << "\"ew\":\"" << lampToString(s.ewLamp) << "\","
       << "\"pedWalkActive\":" << (s.pedWalkActive ? "true" : "false") << ","
       << "\"safetyOk\":" << (s.safetyOk ? "true" : "false")
       << "}";
    return os.str();
}

std::string TrafficController::getStatisticsJson() const {
    ControllerSnapshot s = getSnapshot();
    std::ostringstream os;
    os << "{"
       << "\"cycleCount\":" << s.cycleCount << ","
       << "\"pedCount\":" << s.pedCount << ","
       << "\"emergCount\":" << s.emergCount << ","
       << "\"greenTime\":" << s.greenTime
       << "}";
    return os.str();
}
