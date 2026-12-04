import { useEffect, useRef, useState } from 'react';

function CameraQrScanner({
  onScan,
  onClose,
  title = 'Escanear código QR',
  subtitle = 'Apunta al código QR del pasaje o unidad',
}) {
  const [camError, setCamError] = useState('');
  const [manual, setManual] = useState('');
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const scanTimeoutRef = useRef(null);

  // Intenta acceder a la cámara y muestra errores en español
  const startCam = async () => {
    try {
      setCamError('');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      videoRef.current.srcObject = stream;
      // Iniciar escaneo continuo mientras la cámara esté activa
      scanQr();
    } catch (err) {
      handleCamError(err);
    }
  };

  const handleCamError = (err) => {
    setCamError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamError(
        'La cámara no está disponible en este navegador. Por favor, usa un navegador moderno.',
      );
      return;
    }
    const name = err.name;
    if (name === 'NotAllowedError') {
      setCamError(
        'Se denegó el acceso a la cámara. Por favor, permite el acceso en la configuración del navegador.',
      );
    } else if (name === 'NotFoundError') {
      setCamError(
        'No se encontró cámara. Asegúrate de tener una cámara conectada.',
      );
    } else if (name === 'NotReadableError') {
      setCamError(
        'La cámara está en uso por otra aplicación. Cierra otras aplicaciones que usen la cámara.',
      );
    } else if (name === 'SecurityError') {
      setCamError('Error de seguridad al acceder a la cámara.');
    } else {
      setCamError(
        'No se pudo acceder a la cámara. Error: ' + (err.message || ''),
      );
    }
  };

  // Escanea el video cada 350 ms en busca de códigos QR
  const scanQr = () => {
    const DetectorCtor = typeof globalThis !== 'undefined' ? globalThis.BarcodeDetector : undefined;
    if (typeof DetectorCtor !== 'function') {
      scanTimeoutRef.current = setTimeout(scanQr, 350);
      return;
    }
    const detector = new DetectorCtor({ formats: ['qr_code'] });
    detector
      .detect(videoRef.current)
      .then((codes) => {
        if (codes && codes.length > 0 && codes[0]?.rawValue) {
          // Detected: detener tracks y llamar al callback
          if (streamRef.current) {
            streamRef.current.getTracks().forEach((t) => t.stop());
            streamRef.current = null;
          }
          if (videoRef.current?.srcObject) {
            videoRef.current.srcObject = null;
          }
          onScan(codes[0].rawValue);
        } else {
          // No code detected, volver a escanear
          scanTimeoutRef.current = setTimeout(scanQr, 350);
        }
      })
      .catch((e) => {
        console.error('Error al detectar código QR:', e);
        scanTimeoutRef.current = setTimeout(scanQr, 350);
      });
  };

  // Detiene la cámara y limpia recursos
  const stopCam = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current?.srcObject) {
      videoRef.current.srcObject = null;
    }
    if (scanTimeoutRef.current) {
      clearTimeout(scanTimeoutRef.current);
      scanTimeoutRef.current = null;
    }
  };

  // Efecto que se ejecuta al montar: inicia la cámara
  useEffect(() => {
    void startCam();
    return () => {
      stopCam();
    };
  }, []);

  // Efecto de limpieza al desmontar o cerrar
  useEffect(() => {
    return () => {
      stopCam();
      if (onClose) onClose();
    };
  }, []);

  return (
    <div className="space-y-2">
      {/* Mostrar mensaje de error si ocurrió algún problema */}
      {camError && (
        <p className="text-red-600 text-sm mb-2">{camError}</p>
      )}

      <h2 className="text-lg font-medium mb-2">{title}</h2>
      <p className="text-sm text-gray-500 mb-4">{subtitle}</p>

      <div className="relative">
        {/* Elemento de video con controles básicos */}
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className="w-full h-52 object-cover rounded-xl bg-black/80"
        />
        {/* Cuadro visual de enfoque superpuesto */}
        <div
          className="absolute inset-0 rounded-xl border-2 border-blue-500 opacity-30"
        />
      </div>

      {camError ? (
        <p className="mt-4 text-red-600">{camError}</p>
      ) : (
        <div className="mt-4 flex items-center justify-center gap-2">
          {/* Campo de entrada manual para token o código */}
          <input
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder="Pega token MUNC2 o código de pase..."
            className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-line bg-card2 text-[13px]"
          />
          <button
            type="button"
            onClick={() => manual.trim() && onScan(manual.trim())}
            className="btn-brand px-3.5 py-2 text-[12.5px]"
          >
            Validar
          </button>
        </div>
      )}

      {/* Botón para volver a intentar la cámara */}
      <button
        type="button"
        onClick={startCam}
        className="mt-2 text-blue-600 underline"
      >
        Reintentar cámara
      </button>

      {/* Botón Cerrar: detiene la cámara y ejecuta onClose */}
      <button
        type="button"
        onClick={() => {
          stopCam();
          if (onClose) onClose();
        }}
        className="mt-4 btn-brand px-4 py-2 text-white"
      >
        Cerrar
      </button>
    </div>
  );
}

export default CameraQrScanner;