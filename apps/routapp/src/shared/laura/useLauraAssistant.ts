import { useState, useCallback, useRef } from "react";
import { LauraMessage, LauraSurface, sendLauraChat, speakLauraText, stopLauraSpeech } from "./lauraClient";

export function resolveSpeechLang(lang?: string): string {
  const l = (lang || "es").toLowerCase().trim();
  if (l.includes("-")) return l;
  switch (l) {
    case "en": return "en-US";
    case "pt": return "pt-BR";
    case "zh": return "zh-CN";
    case "ru": return "ru-RU";
    case "fa": return "fa-IR";
    case "tr": return "tr-TR";
    case "es":
    default:
      return "es-VE";
  }
}

export function detectMobileCommand(text: string): { cmd: string; data?: unknown } | null {
  const t = String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
  if (!t) return null;

  if (/\b(horarios?|schedule|cuando pasa|donde viene|where is|onde vem|aforo)\b/.test(t)) {
    return null;
  }

  if (/\b(billetera|carteira|wallet|saldo|balance|recargas?|recargar|recarregar|recharge|top up|nfc)\b/.test(t)) {
    return { cmd: "openTab", data: "billetera" };
  }
  if (/\b(perfil|cuenta|conta|account|idioma|language|ajustes|configuracoes|settings)\b/.test(t)) {
    return { cmd: "openTab", data: "perfil" };
  }
  if (/\b(pagar|pay|pago|codigo qr|qr code|generar qr|gerar qr|generate qr)\b/.test(t)) {
    return { cmd: "openPay" };
  }
  if (/\b(contratiempos?|tranca|trafico|traffic|transito|incidentes?|incident|reportar|relatar|report|eventos?|event)\b/.test(t)) {
    return { cmd: "openContratiempos" };
  }
  if (/\b(terminales?|terminals?)\b/.test(t)) {
    return { cmd: "openTerminales" };
  }
  if (/\b(tutorial|tour|guia|guide|como funciona|how it works)\b/.test(t)) {
    return { cmd: "openTour" };
  }
  if (/\b(llevame|leve me|leve-me|como llego|how do i get|como chego|ir a|go to|ruta a|route to|rota a|quiero ir|i want to go|quero ir)\b/.test(t)) {
    return { cmd: "query", data: text };
  }
  if (/\b(rutas?|routes?|rotas?|mapa|map|planificar|plan|planejar)\b/.test(t)) {
    return { cmd: "openTab", data: "rutas" };
  }
  return null;
}

export interface UseLauraAssistantOptions {
  surface: LauraSurface;
  speakEnabled?: boolean;
  contextSummary?: string;
  onCommand?: (command: string, data?: unknown) => void;
  lang?: string;
}

export function useLauraAssistant(options: UseLauraAssistantOptions) {
  const { surface, speakEnabled = true, contextSummary, onCommand, lang = "es" } = options;
  const speechLang = resolveSpeechLang(lang);

  const [messages, setMessages] = useState<LauraMessage[]>([]);
  const messagesRef = useRef<LauraMessage[]>([]);
  messagesRef.current = messages;
  const [listening, setListening] = useState<boolean>(false);
  const [speaking, setSpeaking] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [transcript, setTranscript] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<any>(null);

  const stopSpeaking = useCallback(() => {
    stopLauraSpeech();
    setSpeaking(false);
  }, []);

  const sendMessage = useCallback(
    async (text: string) => {
      if (!text.trim() || busy) return;
      setError(null);
      setBusy(true);

      const userMsg: LauraMessage = { role: "user", content: text };
      const updatedMessages = [...messagesRef.current, userMsg];
      setMessages(updatedMessages);

      const localCmd = detectMobileCommand(text);
      if (localCmd) onCommand?.(localCmd.cmd, localCmd.data);

      try {
        const res = await sendLauraChat(updatedMessages, { surface, contextSummary });
        const replyText = res.reply;

        const assistantMsg: LauraMessage = { role: "assistant", content: replyText };
        setMessages([...updatedMessages, assistantMsg]);

        if (replyText.startsWith("/") || replyText.includes("CMD:")) {
          onCommand?.(replyText);
        }

        if (speakEnabled) {
          setSpeaking(true);
          void speakLauraText(replyText, {
            lang: speechLang,
            enabled: speakEnabled,
            onStart: () => setSpeaking(true),
            onEnd: () => setSpeaking(false),
          }).catch(() => setSpeaking(false));
        }
      } catch (err: any) {
        setError(err?.message || "Error al comunicarse con Laura.");
      } finally {
        setBusy(false);
      }
    },
    [busy, surface, contextSummary, speakEnabled, onCommand, speechLang]
  );

  const clearHistory = useCallback(() => {
    setMessages([]);
    setError(null);
    stopSpeaking();
  }, [stopSpeaking]);

  const startListening = useCallback(() => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setError("El reconocimiento de voz no está soportado en este navegador.");
      return;
    }

    try {
      if (recognitionRef.current) {
        recognitionRef.current.abort();
      }

      const recognition = new SpeechRec();
      recognition.lang = speechLang;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setListening(true);
        setError(null);
      };

      recognition.onresult = (event: any) => {
        let currentTranscript = "";
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          currentTranscript += event.results[i][0].transcript;
        }
        setTranscript(currentTranscript);
        if (event.results[event.results.length - 1].isFinal) {
          const finalVal = currentTranscript.trim();
          if (finalVal) {
            sendMessage(finalVal);
          }
        }
      };

      recognition.onerror = (event: any) => {
        setError(`Error de voz: ${event.error}`);
        setListening(false);
      };

      recognition.onend = () => {
        setListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err: any) {
      setError(`No se pudo iniciar el micrófono: ${err?.message || err}`);
      setListening(false);
    }
  }, [sendMessage, speechLang]);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
    setListening(false);
  }, []);

  return {
    messages,
    listening,
    speaking,
    busy,
    transcript,
    error,
    startListening,
    stopListening,
    sendMessage,
    clearHistory,
    stopSpeaking,
  };
}
