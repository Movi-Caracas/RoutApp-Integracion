import React, { useState } from "react";
import { useLauraAssistant } from "./useLauraAssistant";

export interface LauraMobileSheetProps {
  isOpen: boolean;
  onClose: () => void;
  contextSummary?: string;
  onCommand?: (command: string, data?: unknown) => void;
}

const QUICK_CHIPS = [
  "¿Cómo llego a Plaza Venezuela?",
  "¿Líneas del Metro?",
  "Tasa del dólar",
  "Rutas cerca de mí",
];

export function LauraMobileSheet({
  isOpen,
  onClose,
  contextSummary,
  onCommand,
}: LauraMobileSheetProps) {
  const [speakEnabled, setSpeakEnabled] = useState<boolean>(true);
  const [inputText, setInputText] = useState<string>("");

  const {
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
  } = useLauraAssistant({
    surface: "sistema",
    speakEnabled,
    contextSummary,
    onCommand,
  });

  if (!isOpen) return null;

  const getStatusLabel = () => {
    if (speaking) return "Hablando...";
    if (listening) return "Escuchando...";
    if (busy) return "Pensando...";
    return "Lista";
  };

  const handleSend = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!inputText.trim() || busy) return;
    sendMessage(inputText);
    setInputText("");
  };

  const toggleVoice = () => {
    if (speaking) {
      stopSpeaking();
    }
    setSpeakEnabled(!speakEnabled);
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/60 backdrop-blur-sm animate-fadeIn">
      <div className="w-full max-w-lg mx-auto bg-slate-900 text-slate-100 rounded-t-3xl shadow-2xl flex flex-col max-h-[90vh] border border-slate-700">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="relative flex items-center justify-center w-10 h-10 rounded-full bg-emerald-600 font-bold text-white shadow">
              L
              <span
                className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-slate-950 ${
                  speaking || listening || busy ? "bg-amber-400 animate-pulse" : "bg-emerald-400"
                }`}
              />
            </div>
            <div>
              <h2 className="text-lg font-bold tracking-tight">Laura Asistente</h2>
              <p className="text-xs text-slate-400">{getStatusLabel()}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleVoice}
              className={`min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl text-sm font-medium transition-colors ${
                speakEnabled ? "bg-emerald-600/20 text-emerald-400 border border-emerald-500/30" : "bg-slate-800 text-slate-400"
              }`}
              title={speakEnabled ? "Voz activada" : "Voz desactivada"}
            >
              {speakEnabled ? "🔊 Voz" : "🔇 Silencio"}
            </button>
            <button
              type="button"
              onClick={clearHistory}
              className="min-h-[44px] min-w-[44px] p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800"
              title="Limpiar chat"
            >
              🗑️
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 text-xl font-bold"
              aria-label="Cerrar"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Context Summary Box */}
        {contextSummary && (
          <div className="px-6 py-2 bg-slate-950/60 border-b border-slate-800 text-xs text-emerald-300 flex items-center justify-between">
            <span className="truncate">📍 {contextSummary}</span>
            <span className="shrink-0 ml-2 px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-400 font-mono text-[10px]">GPS OK</span>
          </div>
        )}

        {/* Quick Chips */}
        <div className="px-6 py-3 flex gap-2 overflow-x-auto no-scrollbar border-b border-slate-800 bg-slate-900/50">
          {QUICK_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => sendMessage(chip)}
              className="shrink-0 min-h-[44px] px-4 py-2 bg-slate-800 hover:bg-slate-700 active:bg-slate-600 text-slate-200 text-sm rounded-full border border-slate-700 transition-colors shadow-sm"
            >
              {chip}
            </button>
          ))}
        </div>

        {/* Messages Scroll Area */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {messages.length === 0 && (
            <div className="text-center py-12 text-slate-400">
              <div className="text-4xl mb-3">👋</div>
              <p className="text-sm font-medium">¡Hola! Soy Laura, tu asistente de movilidad.</p>
              <p className="text-xs text-slate-500 mt-1">Pregúntame sobre rutas, paradas o la tasa del dólar.</p>
            </div>
          )}

          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[80%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === "user"
                    ? "bg-emerald-600 text-white rounded-br-xs shadow"
                    : "bg-slate-800 text-slate-100 rounded-bl-xs border border-slate-700"
                }`}
              >
                {msg.content}
              </div>
            </div>
          ))}

          {listening && transcript && (
            <div className="flex justify-end">
              <div className="max-w-[80%] rounded-2xl rounded-br-xs px-4 py-3 text-sm bg-emerald-800/60 text-emerald-100 italic border border-emerald-600/40">
                {transcript}...
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 bg-red-950/50 border border-red-800/60 rounded-xl text-xs text-red-200 text-center">
              ⚠️ {error}
            </div>
          )}
        </div>

        {/* Bottom Bar */}
        <form onSubmit={handleSend} className="p-4 border-t border-slate-800 bg-slate-950 flex items-center gap-3">
          <button
            type="button"
            onClick={listening ? stopListening : startListening}
            className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl transition-all shadow ${
              listening
                ? "bg-red-600 text-white animate-pulse"
                : "bg-slate-800 hover:bg-slate-700 text-emerald-400 border border-slate-700"
            }`}
            title={listening ? "Detener escucha" : "Hablar con micrófono"}
            aria-label="Micrófono"
          >
            🎙️
          </button>

          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={listening ? "Escuchando voz..." : "Escribe tu consulta a Laura..."}
            disabled={busy}
            className="flex-1 min-h-[44px] bg-slate-900 border border-slate-700 rounded-2xl px-4 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
          />

          <button
            type="submit"
            disabled={!inputText.trim() || busy}
            className="min-h-[44px] px-5 py-2 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium rounded-2xl shadow transition-colors flex items-center justify-center text-sm"
          >
            {busy ? "..." : "Enviar"}
          </button>
        </form>
      </div>
    </div>
  );
}
