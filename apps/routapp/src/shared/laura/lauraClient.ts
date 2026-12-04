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

export function pickFemaleSpeechVoice(voices: SpeechSynthesisVoice[], lang: string): SpeechSynthesisVoice | undefined {
  const targetLang = (lang || 'es-VE').toLowerCase();
  const prefix = targetLang.split('-')[0];

  const femaleRegex = /dalia|sabina|helena|monica|mónica|laura|paloma|paulina|salome|salomé|camila|sofia|sofía|ximena|valeria|elena|lucia|lucía|maría|maria|zira|aria|jenny|samantha|victoria|karen|tessa|luciana|francisca|irina|milena|svetlana|katya|female|mujer|femenin/i;
  const maleRegex = /raul|raúl|pablo|jorge|diego|carlos|enrique|alvaro|álvaro|david|mark|daniel|andres|andrés|pavel|dmitry|ivan|male|hombre|masculin/i;

  const exactMatch = voices.filter((v) => (v.lang || '').toLowerCase() === targetLang);
  const prefixMatch = voices.filter((v) => (v.lang || '').toLowerCase().startsWith(prefix));

  // Prioritize specific regional variants if prefix is 'es'
  const sortEs = (list: SpeechSynthesisVoice[]) => {
    if (prefix !== 'es') return list;
    const order = ['es-ve', 'es-419', 'es-mx', 'es-es'];
    return [...list].sort((a, b) => {
      const la = (a.lang || '').toLowerCase();
      const lb = (b.lang || '').toLowerCase();
      const ia = order.findIndex((o) => la.startsWith(o));
      const ib = order.findIndex((o) => lb.startsWith(o));
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return 0;
    });
  };

  const exactFemale = sortEs(exactMatch.filter((v) => femaleRegex.test(v.name || '')));
  if (exactFemale.length > 0) return exactFemale[0];

  const prefixFemale = sortEs(prefixMatch.filter((v) => femaleRegex.test(v.name || '')));
  if (prefixFemale.length > 0) return prefixFemale[0];

  const exactNonMale = sortEs(exactMatch.filter((v) => !maleRegex.test(v.name || '')));
  if (exactNonMale.length > 0) return exactNonMale[0];

  const prefixNonMale = sortEs(prefixMatch.filter((v) => !maleRegex.test(v.name || '')));
  if (prefixNonMale.length > 0) return prefixNonMale[0];

  // Fallback to any voice in same lang or prefix
  if (exactMatch.length > 0) return sortEs(exactMatch)[0];
  if (prefixMatch.length > 0) return sortEs(prefixMatch)[0];

  return voices[0];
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
  const bestVoice = pickFemaleSpeechVoice(voices, lang);

  if (bestVoice) {
    utterance.voice = bestVoice;
    const femaleRegex = /dalia|sabina|helena|monica|mónica|laura|paloma|paulina|salome|salomé|camila|sofia|sofía|ximena|valeria|elena|lucia|lucía|maría|maria|zira|aria|jenny|samantha|victoria|karen|tessa|luciana|francisca|irina|milena|svetlana|katya|female|mujer|femenin/i;
    if (!femaleRegex.test(bestVoice.name || '')) {
      utterance.pitch = 1.12;
    } else {
      utterance.pitch = 1.04;
    }
  }

  utterance.onstart = () => onStart?.();
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();

  window.speechSynthesis.speak(utterance);
}
