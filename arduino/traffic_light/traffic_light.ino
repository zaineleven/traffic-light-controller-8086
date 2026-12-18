// Receives protocol characters over USB serial at 9600 baud.
// '0'..'5' phase, '6' pedestrian walk (all red + beeps), 'E' emergency, 'F' night flash, 'A'/'M' leave night.
const int NS[] = {2, 3, 4};   // R, Y, G
const int EW[] = {5, 6, 7};
const int BUZ  = 10;

// {NS R,Y,G, EW R,Y,G} for phases 0..6
const byte T[7][6] = {
  {0,0,1, 1,0,0},  // 0 NS green
  {0,1,0, 1,0,0},  // 1 NS yellow
  {1,0,0, 1,0,0},  // 2 all red
  {1,0,0, 0,0,1},  // 3 EW green
  {1,0,0, 0,1,0},  // 4 EW yellow
  {1,0,0, 1,0,0},  // 5 all red
  {1,0,0, 1,0,0}   // 6 pedestrian walk
};

int  phase = 2;
bool night = false, walking = false, blinkOn = false;
unsigned long lastBlink = 0, lastBeep = 0;

void show(int p) {
  for (int i = 0; i < 3; i++) {
    digitalWrite(NS[i], T[p][i]);
    digitalWrite(EW[i], T[p][i + 3]);
  }
}

void showNightFrame() {
  for (int i = 0; i < 3; i++) { digitalWrite(NS[i], LOW); digitalWrite(EW[i], LOW); }
  if (blinkOn) { digitalWrite(NS[1], HIGH); digitalWrite(EW[1], HIGH); }
}

void setup() {
  for (int i = 0; i < 3; i++) { pinMode(NS[i], OUTPUT); pinMode(EW[i], OUTPUT); }
  pinMode(BUZ, OUTPUT);
  Serial.begin(9600);
  show(2);
}

void loop() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c >= '0' && c <= '6') {
      night = false;
      phase = c - '0';
      walking = (phase == 6);
      show(phase);
    } else if (c == 'E') {
      night = false; walking = false; show(2);
    } else if (c == 'F') {
      night = true; walking = false; blinkOn = true; lastBlink = millis(); showNightFrame();
    } else if (c == 'A' || c == 'M') {
      night = false;
    }
  }
  unsigned long now = millis();
  if (night && now - lastBlink >= 1000) { lastBlink = now; blinkOn = !blinkOn; showNightFrame(); }
  if (walking && now - lastBeep >= 500) {          // short beep twice per second during walk
    lastBeep = now; tone(BUZ, 1800, 120);
  }
}
