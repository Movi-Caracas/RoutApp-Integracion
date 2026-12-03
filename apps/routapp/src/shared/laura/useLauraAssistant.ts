import { useState, useCallback, useRef } from "react";
import { LauraMessage, LauraSurface, sendLauraChat, speakLauraText, stopLauraSpeech } from "./lauraClient";

export interface UseLauraAssistantOptions {
  surface: LauraSurface;
  speakEnabled?: boolean;
  contextSummary?: string;
  onCommand?: (command: string, data?: unknown) => void;
}

export function useLauraAssistant(options: UseLauraAssistantOptions) {
  const { surface, speakEnabled = true, contextSummary, onCommand } = options;

  const [messages, setMessages] = useState<LauraMessage[]>([]);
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
      const updatedMessages = [...messages, userMsg];
      setMessages(updatedMessages);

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
          await speakLauraText(replyText, {
            lang: "es-VE",
            enabled: speakEnabled,
            onStart: () => setSpeaking(true),
            onEnd: () => setSpeaking(false),
          });
        }
      } catch (err: any) {
        setError(err?.message || "Error al comunicarse con Laura.");
      } finally {
        setBusy(false);
      }
    },
    [messages, busy, surface, contextSummary, speakEnabled, onCommand]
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
      recognition.lang = "es-VE";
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
  }, [sendMessage]);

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
