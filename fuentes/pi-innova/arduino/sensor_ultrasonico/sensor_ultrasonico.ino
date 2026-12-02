/*
  PI-INNOVA / Totem - Sensor ultrasónico HC-SR04
  ----------------------------------------------
  Envía la distancia en centímetros por Serial (una línea por lectura).
  Compatible con backend/sensor_ultrasonico.go (parsea "23", "23.4", "DIST:23").

  Hardware típico:
    - Arduino Nano/UNO + HC-SR04
    - CH340/USB-Serial a 9600 baudios, 8N1

  Cableado por defecto:
    VCC  -> 5V
    GND  -> GND
    TRIG -> D9
    ECHO -> D10

  Comandos opcionales por Serial (terminados en \n):
    PING                 -> responde PONG
    STATUS               -> responde estado actual
    THRESHOLD:<cm>       -> ajusta umbral informativo local (ej: THRESHOLD:120)
    INTERVAL:<ms>        -> ajusta intervalo de lectura (ej: INTERVAL:250)
*/

#include <Arduino.h>

// --- Configuración ---
static const uint8_t PIN_TRIG = 9;
static const uint8_t PIN_ECHO = 10;
static const unsigned long BAUD = 9600;

static const unsigned int INTERVALO_MIN_MS = 100;
static const unsigned int INTERVALO_MAX_MS = 2000;
static const unsigned int INTERVALO_DEF_MS = 250;

static const unsigned int UMBRAL_MIN_CM = 10;
static const unsigned int UMBRAL_MAX_CM = 400;
static const unsigned int UMBRAL_DEF_CM = 120;

static const unsigned long TIMEOUT_ECHO_US = 30000UL; // ~5m máx teórico, 30ms suficiente
static const float DISTANCIA_MAX_CM = 400.0f;
static const size_t MUESTRAS = 5;

// --- Estado ---
static unsigned int intervaloMs = INTERVALO_DEF_MS;
static unsigned int umbralCm = UMBRAL_DEF_CM;
static float muestras[MUESTRAS];
static size_t idxMuestra = 0;
static size_t totalMuestras = 0;
static unsigned long ultimaLecturaMs = 0;
static String entradaSerial;

static float medirDistanciaCm() {
  digitalWrite(PIN_TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(PIN_TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);

  unsigned long duracion = pulseIn(PIN_ECHO, HIGH, TIMEOUT_ECHO_US);
  if (duracion == 0) return NAN; // sin eco / fuera de rango

  float cm = (duracion * 0.0343f) / 2.0f;
  if (cm <= 0 || cm > DISTANCIA_MAX_CM) return NAN;
  return cm;
}

static float mediana(float *vals, size_t n) {
  float tmp[MUESTRAS];
  for (size_t i = 0; i < n; i++) tmp[i] = vals[i];
  // inserción simple (n pequeño)
  for (size_t i = 1; i < n; i++) {
    float k = tmp[i];
    size_t j = i;
    while (j > 0 && tmp[j - 1] > k) {
      tmp[j] = tmp[j - 1];
      j--;
    }
    tmp[j] = k;
  }
  if (n % 2 == 1) return tmp[n / 2];
  return (tmp[n / 2 - 1] + tmp[n / 2]) / 2.0f;
}

static void enviarEstado(float dist, bool valida) {
  if (!valida) {
    Serial.println("FUERA");
    return;
  }
  // Formato principal: número en cm (compatible con backend Go).
  Serial.println(dist, 1);
}

static void procesarComando(String cmd) {
  cmd.trim();
  if (cmd.length() == 0) return;
  String up = cmd;
  up.toUpperCase();

  if (up == "PING") {
    Serial.println("PONG");
    return;
  }
  if (up == "STATUS") {
    Serial.print("STATUS umbral_cm=");
    Serial.print(umbralCm);
    Serial.print(" intervalo_ms=");
    Serial.print(intervaloMs);
    Serial.print(" muestras=");
    Serial.println(totalMuestras < MUESTRAS ? totalMuestras : MUESTRAS);
    return;
  }
  if (up.startsWith("THRESHOLD:") || up.startsWith("UMBRAL:")) {
    int sep = cmd.indexOf(':');
    int v = cmd.substring(sep + 1).toInt();
    if (v >= (int)UMBRAL_MIN_CM && v <= (int)UMBRAL_MAX_CM) {
      umbralCm = (unsigned int)v;
      Serial.print("OK THRESHOLD=");
      Serial.println(umbralCm);
    } else {
      Serial.println("ERR THRESHOLD_RANGE");
    }
    return;
  }
  if (up.startsWith("INTERVAL:") || up.startsWith("INTERVALO:")) {
    int sep = cmd.indexOf(':');
    int v = cmd.substring(sep + 1).toInt();
    if (v >= (int)INTERVALO_MIN_MS && v <= (int)INTERVALO_MAX_MS) {
      intervaloMs = (unsigned int)v;
      Serial.print("OK INTERVAL=");
      Serial.println(intervaloMs);
    } else {
      Serial.println("ERR INTERVAL_RANGE");
    }
    return;
  }

  Serial.println("ERR UNKNOWN_CMD");
}

static void leerSerial() {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\r') continue;
    if (c == '\n') {
      procesarComando(entradaSerial);
      entradaSerial = "";
    } else {
      if (entradaSerial.length() < 64) entradaSerial += c;
    }
  }
}

void setup() {
  pinMode(PIN_TRIG, OUTPUT);
  pinMode(PIN_ECHO, INPUT);
  digitalWrite(PIN_TRIG, LOW);

  Serial.begin(BAUD);
  delay(50);
  Serial.println("READY sensor_ultrasonico HC-SR04");
}

void loop() {
  leerSerial();

  unsigned long ahora = millis();
  if (ahora - ultimaLecturaMs < intervaloMs) return;
  ultimaLecturaMs = ahora;

  float cm = medirDistanciaCm();
  bool valida = !isnan(cm);
  if (valida) {
    muestras[idxMuestra] = cm;
    idxMuestra = (idxMuestra + 1) % MUESTRAS;
    if (totalMuestras < MUESTRAS) totalMuestras++;

    size_t n = totalMuestras < MUESTRAS ? totalMuestras : MUESTRAS;
    // construir ventana ordenada temporalmente simple: copiar buffer actual
    float ventana[MUESTRAS];
    for (size_t i = 0; i < n; i++) ventana[i] = muestras[i];
    float m = mediana(ventana, n);
    enviarEstado(m, true);
  } else {
    // mantener respuesta para que el backend detecte vida; "FUERA" lo interpreta como fuera de rango.
    enviarEstado(NAN, false);
  }
}
