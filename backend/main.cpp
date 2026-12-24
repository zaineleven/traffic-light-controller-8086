#include "api_server.h"
#include "traffic_controller.h"

#include <atomic>
#include <chrono>
#include <csignal>
#include <iostream>
#include <thread>

namespace {
std::atomic<bool> gRunning{true};
ApiServer* gServerPtr = nullptr;

void signalHandler(int) {
    gRunning.store(false);
    if (gServerPtr) {
        gServerPtr->stop();
    }
}
}  // namespace

int main(int argc, char* argv[]) {
    int port = 8080;
    if (argc > 1) {
        try {
            port = std::stoi(argv[1]);
        } catch (...) {
            port = 8080;
        }
    }

    TrafficController controller;
    ApiServer server(controller, port);
    gServerPtr = &server;

    std::signal(SIGINT, signalHandler);
    std::signal(SIGTERM, signalHandler);

    // Non-blocking 1 Hz timer thread driving the state machine via inline assembly
    std::thread timerThread([&controller]() {
        while (gRunning.load()) {
            std::this_thread::sleep_for(std::chrono::seconds(1));
            if (!gRunning.load()) break;
            controller.tickOneSecond();
        }
    });

    std::cout << "Starting Traffic Light C++ Backend (Inline Assembly Bridge Active)...\n";
    server.start();

    gRunning.store(false);
    if (timerThread.joinable()) {
        timerThread.join();
    }
    return 0;
}
