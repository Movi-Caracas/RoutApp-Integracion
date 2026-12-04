"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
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
  lang?: string;
}

const UI_COPY: Record<string, Record<string, string>> = {
  es: {
    listening: "Escuchando",
    speaking: "Hablando",
    thinking: "Pensando",
    ready: "Lista",
    talk: "Hablar con Laura",
    expand: "Toca para abrir a Laura",
    minimize: "Minimizar",
    listeningHint: "Escuchando... habla ahora",
    idleHint: "Diga “Laura” o toca el micrófono",
    chipBus: "¿Dónde viene mi autobús?",
    chipSchedule: "Horarios de ruta",
    askPlaceholder: "Pregúntale algo a Laura...",
    inputPlaceholder: "Escribe a Laura...",
    send: "Enviar",
    stopLaura: "Detener a Laura",
    stopListening: "Detener",
    listen: "Hablar",
  },
  en: {
    listening: "Listening",
    speaking: "Speaking",
    thinking: "Thinking",
    ready: "Ready",
    talk: "Talk to Laura",
    expand: "Tap to expand Laura",
    minimize: "Minimize",
    listeningHint: "Listening... speak now",
    idleHint: 'Say "Laura" or tap the mic',
    chipBus: "Where is my bus?",
    chipSchedule: "Route schedule",
    askPlaceholder: "Ask Laura anything...",
    inputPlaceholder: "Write to Laura...",
    send: "Send",
    stopLaura: "Stop Laura",
    stopListening: "Stop listening",
    listen: "Listen",
  },
  pt: {
    listening: "Ouvindo",
    speaking: "Falando",
    thinking: "Pensando",
    ready: "Pronta",
    talk: "Falar com Laura",
    expand: "Toque para abrir a Laura",
    minimize: "Minimizar",
    listeningHint: "Ouvindo... fale agora",
    idleHint: 'Diga "Laura" ou toque no microfone',
    chipBus: "Onde vem meu ônibus?",
    chipSchedule: "Horários de rota",
    askPlaceholder: "Pergunte algo à Laura...",
    inputPlaceholder: "Escreva para Laura...",
    send: "Enviar",
    stopLaura: "Parar Laura",
    stopListening: "Parar",
    listen: "Falar",
  },
  zh: {
    listening: "正在听",
    speaking: "正在说",
    thinking: "思考中",
    ready: "就绪",
    talk: "与劳拉对话",
    expand: "点击展开劳拉",
    minimize: "最小化",
    listeningHint: "正在听...请说话",
    idleHint: "说“劳拉”或点击麦克风",
    chipBus: "我的公交车在哪里？",
    chipSchedule: "路线时刻表",
    askPlaceholder: "向劳拉提问...",
    inputPlaceholder: "给劳拉发消息...",
    send: "发送",
    stopLaura: "停止劳拉",
    stopListening: "停止收听",
    listen: "说话",
  },
  ru: {
    listening: "Слушаю",
    speaking: "Говорю",
    thinking: "Думаю",
    ready: "Готова",
    talk: "Поговорить с Лаурой",
    expand: "Нажмите, чтобы развернуть Лауру",
    minimize: "Свернуть",
    listeningHint: "Слушаю... говорите",
    idleHint: 'Скажите «Лаура» или нажмите микрофон',
    chipBus: "Где мой автобус?",
    chipSchedule: "Расписание маршрутов",
    askPlaceholder: "Спросите Лауру...",
    inputPlaceholder: "Написать Лауре...",
    send: "Отправить",
    stopLaura: "Остановить Лауру",
    stopListening: "Остановить",
    listen: "Говорить",
  },
  fa: {
    listening: "در حال گوش دادن",
    speaking: "در حال صحبت",
    thinking: "در حال تفکر",
    ready: "آماده",
    talk: "صحبت با لورا",
    expand: "برای باز کردن لورا ضربه بزنید",
    minimize: "کوچک کردن",
    listeningHint: "گوش می دهم... صحبت کنید",
    idleHint: "«لورا» بگویید یا روی میکروفون ضربه بزنید",
    chipBus: "اتوبوس من کجاست؟",
    chipSchedule: "برنامه زمان‌بندی مسیر",
    askPlaceholder: "از لورا بپرسید...",
    inputPlaceholder: "به لورا بنویسید...",
    send: "ارسال",
    stopLaura: "توقف لورا",
    stopListening: "توقف گوش دادن",
    listen: "صحبت",
  },
  tr: {
    listening: "Dinliyor",
    speaking: "Konuşuyor",
    thinking: "Düşünüyor",
    ready: "Hazır",
    talk: "Laura ile konuş",
    expand: "Laura'yı açmak için dokun",
    minimize: "Küçült",
    listeningHint: "Dinliyor... şimdi konuşun",
    idleHint: '"Laura" deyin veya mikrofona dokunun',
    chipBus: "Otobüsüm nerede?",
    chipSchedule: "Güzergah tarifesi",
    askPlaceholder: "Laura'ya bir şey sor...",
    inputPlaceholder: "Laura'ya yaz...",
    send: "Gönder",
    stopLaura: "Laura'yı durdur",
    stopListening: "Dinlemeyi durdur",
    listen: "Dinle",
  },
};

export function LauraParadaExperience({
  surface = "sistema",
  isOpen = true,
  onClose,
  speakEnabled = true,
  contextSummary,
  onCommand,
  lang = "es",
}: LauraParadaExperienceProps) {
  const [minimized, setMinimized] = useState<boolean>(false);
  const [inputText, setInputText] = useState<string>("");
  const chatBoxRef = useRef<HTMLDivElement | null>(null);

  const normalizedLang = (() => {
    const l = (lang || "es").toLowerCase().trim();
    if (["es", "en", "pt", "zh", "ru", "fa", "tr"].includes(l)) return l;
    return "es";
  })();

  const t = (key: string) => {
    const dict = UI_COPY[normalizedLang] || UI_COPY.es;
    return dict[key] || UI_COPY.es[key] || key;
  };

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
    lang: normalizedLang,
  });

  const blobColors = {
    c1: "#0073FF",
    c2: "#3B9EFF",
  };

  const estado = listening
    ? t("listening")
    : speaking
    ? t("speaking")
    : busy
    ? t("thinking")
    : t("ready");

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

  useEffect(() => {
    if (chatBoxRef.current) {
      chatBoxRef.current.scrollTop = chatBoxRef.current.scrollHeight;
    }
  }, [messages.length]);

  const handleToggleVoice = useCallback(() => {
    if (listening) {
      stopListening();
    } else {
      startListening();
    }
  }, [listening, startListening, stopListening]);

  if (!isOpen) return null;

  const content = minimized ? (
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
        aria-label={t("talk")}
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
            {transcript || t("expand")}
          </span>
        </div>
      </div>
    </section>
  ) : (
    <div className="laura-unified-backdrop">
      <section className="laura-unified-stage is-focus" role="dialog" aria-label="Laura Assistant">
        <button
          type="button"
          className="laura-unified-close"
          aria-label={t("minimize")}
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
              (listening ? t("listeningHint") : t("idleHint"))}
          </p>

          <div className="laura-unified-chips">
            <button
              type="button"
              className="laura-unified-chip"
              onClick={() => sendMessage(t("chipBus"))}
            >
              {t("chipBus")}
            </button>
            <button
              type="button"
              className="laura-unified-chip"
              onClick={() => sendMessage(t("chipSchedule"))}
            >
              {t("chipSchedule")}
            </button>
          </div>
        </div>

        <div className="laura-unified-text-chat" ref={chatBoxRef}>
          {messages.length === 0 ? (
            <div style={{ textAlign: 'center', color: '#64748b', fontSize: '0.875rem', padding: '12px' }}>
              {t("askPlaceholder")}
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
            placeholder={t("inputPlaceholder")}
          />
          <button type="submit" disabled={busy || !inputText.trim()}>
            {t("send")}
          </button>
        </form>

        <div className="laura-unified-controls">
          {(speaking || busy) && (
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
              }}
              title={t("stopLaura")}
              aria-label={t("stopLaura")}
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
            title={listening ? t("stopListening") : t("listen")}
            aria-label={listening ? t("stopListening") : t("listen")}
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
            <span className="sr-only">{listening ? t("listening") : t("listen")}</span>
          </button>
        </div>
      </section>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}
