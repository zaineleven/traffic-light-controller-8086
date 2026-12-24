#include "api_server.h"

#include <winsock2.h>
#include <ws2tcpip.h>

#include <algorithm>
#include <cctype>
#include <iostream>
#include <sstream>
#include <thread>

namespace {

std::string toUpper(std::string s) {
    for (char& c : s) {
        c = static_cast<char>(std::toupper(static_cast<unsigned char>(c)));
    }
    return s;
}

std::string trim(const std::string& s) {
    size_t start = s.find_first_not_of(" \t\r\n");
    if (start == std::string::npos) return "";
    size_t end = s.find_last_not_of(" \t\r\n");
    return s.substr(start, end - start + 1);
}

// Lightweight JSON string field extractor (e.g. {"mode":"MANUAL"})
bool extractJsonString(const std::string& json, const std::string& key, std::string& out) {
    std::string pattern = "\"" + key + "\"";
    size_t kpos = json.find(pattern);
    if (kpos == std::string::npos) return false;
    size_t colon = json.find(':', kpos + pattern.size());
    if (colon == std::string::npos) return false;
    size_t q1 = json.find('"', colon + 1);
    if (q1 == std::string::npos) return false;
    size_t q2 = json.find('"', q1 + 1);
    if (q2 == std::string::npos) return false;
    out = json.substr(q1 + 1, q2 - q1 - 1);
    return true;
}

// Lightweight JSON integer field extractor (e.g. {"value":7})
bool extractJsonInt(const std::string& json, const std::string& key, int& out) {
    std::string pattern = "\"" + key + "\"";
    size_t kpos = json.find(pattern);
    if (kpos == std::string::npos) return false;
    size_t colon = json.find(':', kpos + pattern.size());
    if (colon == std::string::npos) return false;
    size_t pos = colon + 1;
    while (pos < json.size() && std::isspace(static_cast<unsigned char>(json[pos]))) {
        ++pos;
    }
    if (pos >= json.size()) return false;
    try {
        size_t idx = 0;
        int val = std::stoi(json.substr(pos), &idx);
        if (idx == 0) return false;
        out = val;
        return true;
    } catch (...) {
        return false;
    }
}

std::string errorJson(const std::string& msg) {
    return "{\"error\":\"" + msg + "\"}";
}

}  // namespace

ApiServer::ApiServer(TrafficController& controller, int port)
    : controller_(controller),
      port_(port),
      running_(false),
      listenSocket_(static_cast<unsigned long long>(INVALID_SOCKET)) {}

ApiServer::~ApiServer() {
    stop();
}

bool ApiServer::start() {
    WSADATA wsaData;
    if (WSAStartup(MAKEWORD(2, 2), &wsaData) != 0) {
        std::cerr << "WSAStartup failed.\n";
        return false;
    }

    SOCKET s = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (s == INVALID_SOCKET) {
        std::cerr << "Failed to create socket.\n";
        WSACleanup();
        return false;
    }

    int opt = 1;
    setsockopt(s, SOL_SOCKET, SO_REUSEADDR, reinterpret_cast<const char*>(&opt), sizeof(opt));

    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = htonl(INADDR_ANY);
    addr.sin_port = htons(static_cast<u_short>(port_));

    if (bind(s, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) == SOCKET_ERROR) {
        std::cerr << "Bind failed on port " << port_ << ".\n";
        closesocket(s);
        WSACleanup();
        return false;
    }

    if (listen(s, SOMAXCONN) == SOCKET_ERROR) {
        std::cerr << "Listen failed.\n";
        closesocket(s);
        WSACleanup();
        return false;
    }

    listenSocket_ = static_cast<unsigned long long>(s);
    running_.store(true);
    std::cout << "C++ REST API listening on http://localhost:" << port_ << "\n";

    while (running_.load()) {
        SOCKET client = accept(s, nullptr, nullptr);
        if (client == INVALID_SOCKET) {
            if (!running_.load()) break;
            continue;
        }
        std::thread(&ApiServer::handleClient, this, static_cast<unsigned long long>(client)).detach();
    }

    closesocket(s);
    WSACleanup();
    return true;
}

void ApiServer::stop() {
    if (running_.exchange(false)) {
        SOCKET s = static_cast<SOCKET>(listenSocket_);
        if (s != INVALID_SOCKET) {
            closesocket(s);
            listenSocket_ = static_cast<unsigned long long>(INVALID_SOCKET);
        }
    }
}

void ApiServer::handleClient(unsigned long long clientSocketVal) {
    SOCKET client = static_cast<SOCKET>(clientSocketVal);
    std::string raw;
    char buf[4096];

    // Read headers
    size_t headerEnd = std::string::npos;
    while (headerEnd == std::string::npos) {
        int n = recv(client, buf, sizeof(buf), 0);
        if (n <= 0) break;
        raw.append(buf, n);
        headerEnd = raw.find("\r\n\r\n");
        if (raw.size() > 65536) break;
    }

    if (headerEnd == std::string::npos) {
        closesocket(client);
        return;
    }

    std::string headers = raw.substr(0, headerEnd);
    std::string body = raw.substr(headerEnd + 4);

    // Parse Content-Length if present
    size_t contentLength = 0;
    std::istringstream hstream(headers);
    std::string line;
    std::string requestLine;
    std::getline(hstream, requestLine);
    while (std::getline(hstream, line)) {
        std::string lower = line;
        std::transform(lower.begin(), lower.end(), lower.begin(),
                       [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
        if (lower.rfind("content-length:", 0) == 0) {
            try {
                contentLength = static_cast<size_t>(std::stoul(trim(lower.substr(15))));
            } catch (...) {
                contentLength = 0;
            }
        }
    }

    while (body.size() < contentLength && body.size() < 65536) {
        int n = recv(client, buf, sizeof(buf), 0);
        if (n <= 0) break;
        body.append(buf, n);
    }
    if (body.size() > contentLength) {
        body.resize(contentLength);
    }

    std::istringstream rline(requestLine);
    std::string method, path;
    rline >> method >> path;
    method = toUpper(method);

    // Strip query string if any
    size_t qpos = path.find('?');
    if (qpos != std::string::npos) {
        path = path.substr(0, qpos);
    }

    int statusCode = 200;
    std::string statusText = "OK";
    std::string jsonBody;

    if (method == "OPTIONS") {
        jsonBody = "{}";
    } else {
        jsonBody = routeRequest(method, path, body, statusCode, statusText);
    }

    std::string response = buildHttpResponse(statusCode, statusText, jsonBody);
    send(client, response.c_str(), static_cast<int>(response.size()), 0);
    closesocket(client);
}

std::string ApiServer::buildHttpResponse(int statusCode, const std::string& statusText, const std::string& jsonBody) const {
    std::ostringstream os;
    os << "HTTP/1.1 " << statusCode << " " << statusText << "\r\n"
       << "Content-Type: application/json\r\n"
       << "Content-Length: " << jsonBody.size() << "\r\n"
       << "Access-Control-Allow-Origin: *\r\n"
       << "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n"
       << "Access-Control-Allow-Headers: Content-Type\r\n"
       << "Connection: close\r\n"
       << "\r\n"
       << jsonBody;
    return os.str();
}

std::string ApiServer::routeRequest(const std::string& method, const std::string& path, const std::string& body, int& statusCode, std::string& statusText) {
    if (method == "GET") {
        if (path == "/api/health") {
            return "{\"status\":\"ok\",\"service\":\"traffic-light-cpp-backend\",\"inlineAssembly\":true}";
        }
        if (path == "/api/status") {
            return controller_.getStatusJson();
        }
        if (path == "/api/lamps") {
            return controller_.getLampsJson();
        }
        if (path == "/api/statistics") {
            return controller_.getStatisticsJson();
        }
        statusCode = 404;
        statusText = "Not Found";
        return errorJson("Unknown GET endpoint.");
    }

    if (method == "POST") {
        std::string err;

        if (path == "/api/mode") {
            std::string modeVal;
            if (!extractJsonString(body, "mode", modeVal)) {
                statusCode = 400;
                statusText = "Bad Request";
                return errorJson("Missing 'mode' string in JSON body.");
            }
            if (!controller_.setMode(toUpper(modeVal), err)) {
                statusCode = 400;
                statusText = "Bad Request";
                return errorJson(err);
            }
            return controller_.getStatusJson();
        }

        if (path == "/api/next") {
            if (!controller_.nextPhaseManual(err)) {
                statusCode = 409;
                statusText = "Conflict";
                return errorJson(err);
            }
            return controller_.getStatusJson();
        }

        if (path == "/api/pedestrian") {
            if (!controller_.requestPedestrian(err)) {
                statusCode = 409;
                statusText = "Conflict";
                return errorJson(err);
            }
            return controller_.getStatusJson();
        }

        if (path == "/api/emergency") {
            controller_.activateEmergency();
            return controller_.getStatusJson();
        }

        if (path == "/api/night") {
            controller_.activateNight();
            return controller_.getStatusJson();
        }

        if (path == "/api/green-time") {
            std::string action;
            int val = 0;
            if (extractJsonString(body, "action", action)) {
                action = toUpper(action);
                int delta = (action == "INC" || action == "+") ? 1 : (action == "DEC" || action == "-") ? -1 : 0;
                if (delta == 0 || !controller_.adjustGreenTime(delta, err)) {
                    statusCode = 400;
                    statusText = "Bad Request";
                    return errorJson(err.empty() ? "Invalid action. Expected 'inc' or 'dec'." : err);
                }
                return controller_.getStatusJson();
            }
            if (extractJsonInt(body, "delta", val)) {
                if (!controller_.adjustGreenTime(val, err)) {
                    statusCode = 400;
                    statusText = "Bad Request";
                    return errorJson(err);
                }
                return controller_.getStatusJson();
            }
            if (extractJsonInt(body, "value", val)) {
                if (!controller_.setGreenTimeValue(val, err)) {
                    statusCode = 400;
                    statusText = "Bad Request";
                    return errorJson(err);
                }
                return controller_.getStatusJson();
            }
            statusCode = 400;
            statusText = "Bad Request";
            return errorJson("Provide 'action' ('inc'/'dec'), 'delta' (1/-1), or 'value' (5..10).");
        }

        if (path == "/api/reset") {
            controller_.resetStatistics();
            return controller_.getStatusJson();
        }

        statusCode = 404;
        statusText = "Not Found";
        return errorJson("Unknown POST endpoint.");
    }

    statusCode = 405;
    statusText = "Method Not Allowed";
    return errorJson("Method not allowed.");
}
