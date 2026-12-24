#ifndef TRAFFIC_CONTROLLER_H
#define TRAFFIC_CONTROLLER_H

#include <mutex>
#include <string>

enum class Mode {
    AUTO = 0,
    MANUAL = 1,
    EMERGENCY = 2,
    NIGHT = 3
};

enum class Lamp {
    OFF = 0,
    RED = 1,
    YELLOW = 2,
    GREEN = 3
};

struct ControllerSnapshot {
    Mode mode;
    int phase;          // 0..6
    int timer;          // remaining seconds
    int resumeTo;       // 0 or 3
    bool pedWait;
    bool blink;
    int greenTime;      // 5..10
    int cycleCount;
    int pedCount;
    int emergCount;
    Lamp nsLamp;
    Lamp ewLamp;
    bool pedWalkActive;
    bool safetyOk;
};

class TrafficController {
public:
    static constexpr int MIN_GREEN = 5;
    static constexpr int MAX_GREEN = 10;
    static constexpr int YELLOW_TIME = 5;
    static constexpr int CLEAR_TIME = 2;
    static constexpr int WALK_TIME = 8;

    TrafficController();

    ControllerSnapshot getSnapshot() const;
    std::string getStatusJson() const;
    std::string getLampsJson() const;
    std::string getStatisticsJson() const;

    void tickOneSecond();

    bool setMode(const std::string& modeStr, std::string& errOut);
    bool nextPhaseManual(std::string& errOut);
    bool requestPedestrian(std::string& errOut);
    bool activateEmergency();
    bool activateNight();
    bool adjustGreenTime(int delta, std::string& errOut);
    bool setGreenTimeValue(int value, std::string& errOut);
    void resetStatistics();

    static std::string modeToString(Mode m);
    static std::string lampToString(Lamp l);
    static std::string phaseName(int phase, Mode mode);

private:
    mutable std::mutex mtx_;
    Mode mode_;
    int phase_;
    int timer_;
    int resumeTo_;
    bool pedWait_;
    bool blink_;
    int greenTime_;
    int cycleCount_;
    int pedCount_;
    int emergCount_;

    int getPhaseDuration(int phase) const;
    void advancePhaseLocked();
    void leaveSpecialLocked();
    void computeLampsLocked(Lamp& nsOut, Lamp& ewOut) const;
    ControllerSnapshot snapshotLocked() const;
};

#endif  // TRAFFIC_CONTROLLER_H
