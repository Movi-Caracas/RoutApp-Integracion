export type LauraRole = "user" | "assistant" | "system";

export type LauraSurface = "parada" | "sistema";

export interface LauraMessage {
  role: LauraRole;
  content: string;
}

export interface LauraChatResponse {
  reply: string;
  success?: boolean;
  error?: string;
}

export interface LauraChatOptions {
  surface: LauraSurface;
  contextSummary?: string;
  signal?: AbortSignal;
}

export interface LauraSpeechOptions {
  lang?: string;
  enabled?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
}

let activeAudio: HTMLAudioElement | null = null;

export function stopLauraSpeech(): void {
  if (activeAudio) {
    activeAudio.pause();
    activeAudio = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

export async function sendLauraChat(
  messages: LauraMessage[],
  options: LauraChatOptions
): Promise<LauraChatResponse> {
  const { surface, contextSummary, signal } = options;
  const processedMessages = [...messages];

  if (contextSummary) {
    const sysIndex = processedMessages.findIndex((m) => m.role === "system");
    if (sysIndex >= 0) {
      if (!processedMessages[sysIndex].content.includes(contextSummary)) {
        processedMessages[sysIndex] = {
          ...processedMessages[sysIndex],
          content: `${processedMessages[sysIndex].content}\nContexto actual: ${contextSummary}`,
        };
      }
    } else {
      processedMessages.unshift({
        role: "system",
        content: `Contexto actual: ${contextSummary}`,
      });
    }
  }

  const payload = { mensajes: processedMessages, surface };

  try {
    const res = await fetch("/api/ai/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(payload),
      signal,
    });

    if (res.ok) {
      const data = await res.json();
      return { reply: data.respuesta || data.reply || data.message || data.content || "" };
    }
    throw new Error(`API AI chat failed with status ${res.status}`);
  } catch (err) {
    if (signal?.aborted) throw err;
    const fallbackRes = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(payload),
      signal,
    });
    if (fallbackRes.ok) {
      const data = await fallbackRes.json();
      return { reply: data.respuesta || data.reply || data.message || data.content || "" };
    }
    throw new Error("Ambos endpoints de chat de Laura fallaron.");
  }
}

export async function speakLauraText(
  text: string,
  options: LauraSpeechOptions = {}
): Promise<void> {
  const { lang = "es-VE", enabled = true, onStart, onEnd } = options;
  if (!enabled || !text.trim()) return;

  stopLauraSpeech();

  try {
    const ttsUrl = `/api/tts?text=${encodeURIComponent(text)}&v=dalia&lang=${encodeURIComponent(lang)}`;
    const res = await fetch(ttsUrl);
    if (res.status !== 503 && res.ok) {
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const audio = new Audio(blobUrl);
      activeAudio = audio;

      audio.onplay = () => onStart?.();
      audio.onended = () => {
        URL.revokeObjectURL(blobUrl);
        if (activeAudio === audio) activeAudio = null;
        onEnd?.();
      };
      audio.onerror = () => {
        URL.revokeObjectURL(blobUrl);
        if (activeAudio === audio) activeAudio = null;
        fallbackWebSpeech(text, lang, onStart, onEnd);
      };

      await audio.play();
      return;
    }
  } catch {
    // Fall through to Web Speech API
  }

  fallbackWebSpeech(text, lang, onStart, onEnd);
}

function fallbackWebSpeech(
  text: string,
  lang: string,
  onStart?: () => void,
  onEnd?: () => void
): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    onEnd?.();
    return;
  }

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;

  const voices = window.speechSynthesis.getVoices();
  const bestVoice =
    voices.find((v) => v.lang === lang) ||
    voices.find((v) => v.lang.startsWith("es-VE")) ||
    voices.find((v) => v.lang.startsWith("es-419")) ||
    voices.find((v) => v.lang.startsWith("es-MX")) ||
    voices.find((v) => v.lang.startsWith("es-ES")) ||
    voices.find((v) => v.lang.startsWith("es"));

  if (bestVoice) {
    utterance.voice = bestVoice;
  }

  utterance.onstart = () => onStart?.();
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();

  window.speechSynthesis.speak(utterance);
}
