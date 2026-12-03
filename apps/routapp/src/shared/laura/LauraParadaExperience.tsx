"use client";

import React, { useState, useEffect, useCallback } from "react";
import { AiAuroraBlob } from "../../modules/parada/components/lightswind/ai-aurora-blob";
import { useLauraAssistant, UseLauraAssistantOptions } from "./useLauraAssistant";
import { LauraSurface } from "./lauraClient";

export interface LauraParadaExperienceProps {
  surface?: LauraSurface;
  isOpen?: boolean;
  onClose?: () => void;
  speakEnabled?: boolean;
  contextSummary?: string;
  onCommand?: (command: string, data?: unknown) => void;
}

export function LauraParadaExperience({
  surface = "sistema",
  isOpen = true,
  onClose,
  speakEnabled = true,
  contextSummary,
  onCommand,
}: LauraParadaExperienceProps) {
  const [minimized, setMinimized] = useState<boolean>(false);
  const [inputText, setInputText] = useState<string>("");

  const {
    messages,
    listening,
    speaking,
    busy,
    transcript,
    error,
    sendMessage,
    startListening,
    stopListening,
    stopSpeaking,
    clearHistory,
  } = useLauraAssistant({
    surface,
    speakEnabled,
    contextSummary,
    onCommand,
  });

  const [lang, setLang] = useState<"es" | "en" | "pt">("es");

  const blobColors = {
    c1: "#0073FF",
    c2: "#3B9EFF",
  };

  const estado = listening
    ? lang === "en"
      ? "Listening"
      : "Escuchando"
    : speaking
    ? lang === "en"
      ? "Speaking"
      : "Hablando"
    : busy
    ? lang === "en"
      ? "Thinking"
      : "Pensando"
    : lang === "en"
      ? "Ready"
      : "Lista";

  const statusColor = listening
    ? "#3b9eff"
    : speaking
    ? "#0073FF"
    : busy
    ? "#f59e0b"
    : "#94a3b8";

  const variant = listening
    ? "listening"
    : speaking
    ? "speaking"
    : busy
    ? "thinking"
    : "pulse";

  const handleToggleVoice = useCallback(() => {
    if (listening) {
      stopListening();
    } else {
      startListening();
    }
  }, [listening, startListening, stopListening]);

  if (!isOpen) return null;

  if (minimized) {
    return (
      <section className="laura-stage is-dock is-mini" style={{ bottom: 12, right: 12, position: 'fixed', zIndex: 9999 }}>
        <div
          className="laura-mini"
          role="button"
          tabIndex={0}
          onClick={() => setMinimized(false)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setMinimized(false);
            }
          }}
          aria-label={lang === "en" ? "Talk to Laura" : "Hablar con Laura"}
          style={{ display: 'flex', alignItems: 'center', gap: '12px', background: 'rgba(2, 8, 23, 0.9)', padding: '8px 16px', borderRadius: '9999px', cursor: 'pointer', border: '1px solid rgba(255,255,255,0.15)' }}
        >
          <div style={{ pointerEvents: 'none' }}>
            <AiAuroraBlob
              size={48}
              variant={variant as any}
              isListening={listening || speaking || busy}
              enableMouseInteraction={false}
              showBorder={false}
              color1={blobColors.c1}
              color2={blobColors.c2}
              brightness={1.05}
            />
          </div>
          <div className="laura-mini-bubble" style={{ display: 'flex', flexDirection: 'column' }}>
            <strong style={{ fontSize: '0.875rem', color: '#fff' }}>{estado}</strong>
            <span className="laura-mini-caption" aria-live="polite" style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
              {transcript || (lang === "en" ? "Tap to expand Laura" : "Toca para abrir a Laura")}
            </span>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="laura-unified-backdrop">
      <section className="laura-unified-stage is-focus" role="dialog" aria-label="Laura Assistant">
        <button
          type="button"
          className="laura-unified-close"
          aria-label={lang === "en" ? "Minimize" : "Minimizar"}
          onClick={() => {
            if (onClose) onClose();
            else setMinimized(true);
          }}
        >
          –
        </button>

        <div className="laura-unified-hero">
          <div className="laura-unified-name">Laura IA</div>

          <AiAuroraBlob
            size={220}
            variant={variant as any}
            isListening={listening || speaking || busy}
            enableMouseInteraction={false}
            showBorder={true}
            color1={blobColors.c1}
            color2={blobColors.c2}
            brightness={1.08}
            speed={0.85}
            scale={1.0}
          />

          <div className="laura-unified-status-pill">
            <span style={{ background: statusColor }} />
            {estado}
          </div>

          <p className="laura-unified-caption" aria-live="polite">
            {transcript ||
              (messages.filter((m) => m.role === "assistant").slice(-1)[0]?.content) ||
              (listening
                ? lang === "en"
                  ? "Listening... speak now"
                  : "Escuchando... habla ahora"
                : lang === "en"
                ? 'Say "Laura" or tap the mic'
                : 'Diga “Laura” o toca el micrófono')}
          </p>

          <div className="laura-unified-chips">
            <button
              type="button"
              className="laura-unified-chip"
              onClick={() => sendMessage(lang === "en" ? "Where is my bus?" : "¿Dónde viene mi autobús?")}
            >
              {lang === "en" ? "Where is my bus?" : "¿Dónde viene mi autobús?"}
            </button>
            <button
              type="button"
              className="laura-unified-chip"
              onClick={() => sendMessage(lang === "en" ? "Route schedule" : "Horarios de ruta")}
            >
              {lang === "en" ? "Route schedule" : "Horarios de ruta"}
            </button>
          </div>
        </div>

        <div className="laura-unified-text-chat">
          {messages.length === 0 ? (
            <div style={{ textAlign: 'center', color: '#64748b', fontSize: '0.875rem', padding: '12px' }}>
              {lang === "en" ? "Ask Laura anything..." : "Pregúntale algo a Laura..."}
            </div>
          ) : (
            messages.map((m, idx) => (
              <div
                key={idx}
                style={{
                  alignSelf: m.role === "user" ? "flex-end" : "flex-start",
                  background: m.role === "user" ? "rgba(0, 115, 255, 0.2)" : "rgba(255, 255, 255, 0.06)",
                  padding: "8px 12px",
                  borderRadius: "12px",
                  fontSize: "0.875rem",
                  maxWidth: "85%",
                  color: "#f1f5f9",
                }}
              >
                {m.content}
              </div>
            ))
          )}
          {error && (
            <div style={{ color: "#f87171", fontSize: "0.75rem", textAlign: "center" }}>
              {error}
            </div>
          )}
        </div>

        <form
          className="laura-unified-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!inputText.trim() || busy) return;
            const textToSend = inputText;
            setInputText("");
            await sendMessage(textToSend);
          }}
        >
          <input
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={lang === "en" ? "Write to Laura..." : "Escribe a Laura..."}
          />
          <button type="submit" disabled={busy || !inputText.trim()}>
            {lang === "en" ? "Send" : "Enviar"}
          </button>
        </form>

        <div className="laura-unified-controls">
          {(speaking || busy) && (
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
              }}
              title={lang === "en" ? "Stop Laura" : "Detener a Laura"}
              aria-label={lang === "en" ? "Stop Laura" : "Detener a Laura"}
              className="laura-unified-mic-btn is-stop"
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor" aria-hidden="true">
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleVoice}
            aria-pressed={listening}
            title={listening ? (lang === "en" ? "Stop listening" : "Detener") : (lang === "en" ? "Listen" : "Hablar")}
            aria-label={listening ? (lang === "en" ? "Stop listening" : "Detener") : (lang === "en" ? "Listen" : "Hablar")}
            className={listening ? "laura-unified-mic-btn is-listening" : "laura-unified-mic-btn"}
          >
            {listening ? (
              <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor" aria-hidden="true">
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" y1="19" x2="12" y2="23" />
                <line x1="8" y1="23" x2="16" y2="23" />
              </svg>
            )}
            <span className="sr-only">{listening ? "Escuchando" : "Hablar"}</span>
          </button>
        </div>
      </section>
    </div>
  );
}
