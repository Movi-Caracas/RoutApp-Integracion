# Sensor ultrasónico (Arduino + HC-SR04)

Sketch para el tótem PI-INNOVA. Envía distancia en cm por Serial a 9600 baudios.

## Cableado por defecto
- VCC -> 5V
- GND -> GND
- TRIG -> D9
- ECHO -> D10

## Protocolo
- Salida: una línea por lectura con distancia en cm (ej. `23.4`) o `FUERA`.
- Entrada opcional:
  - `PING` -> `PONG`
  - `STATUS` -> estado actual
  - `THRESHOLD:<cm>` -> ajusta umbral local
  - `INTERVAL:<ms>` -> ajusta intervalo de lectura

El backend Go (`backend/sensor_ultrasonico.go`) auto-detecta `/dev/ttyUSB*` y `/dev/ttyACM*`, aplica mediana/histéresis/confirmaciones y sincroniza `THRESHOLD`/`INTERVAL` al conectar.
