#ifndef API_SERVER_H
#define API_SERVER_H

#include "traffic_controller.h"
#include <atomic>

class ApiServer {
public:
    ApiServer(TrafficController& controller, int port);
    ~ApiServer();

    // Starts the blocking accept loop (runs until stop() is called).
    bool start();
    void stop();

private:
    TrafficController& controller_;
    int port_;
    std::atomic<bool> running_;
    unsigned long long listenSocket_;

    void handleClient(unsigned long long clientSocket);
    std::string buildHttpResponse(int statusCode, const std::string& statusText, const std::string& jsonBody) const;
    std::string routeRequest(const std::string& method, const std::string& path, const std::string& body, int& statusCode, std::string& statusText);
};

#endif  // API_SERVER_H
