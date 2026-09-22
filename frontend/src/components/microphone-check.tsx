"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { Button } from "./ui";

type MicState = "idle" | "checking" | "listening" | "success" | "denied" | "missing" | "unsupported";

function messageForState(state: MicState) {
  switch (state) {
    case "checking":
      return "Проверяем доступ к микрофону…";
    case "listening":
      return "Скажите короткую фразу. Звук не отправляется и не сохраняется.";
    case "success":
      return "Микрофон работает. Можно продолжать.";
    case "denied":
      return "Доступ к микрофону запрещён. Разрешите доступ в настройках браузера и повторите проверку.";
    case "missing":
      return "Микрофон не найден. Проверьте подключение устройства.";
    case "unsupported":
      return "Проверка микрофона недоступна в этом браузере.";
    default:
      return "Нажмите кнопку проверки, затем скажите короткую фразу.";
  }
}

export function MicrophoneCheckDialog({
  open,
  onClose,
  onContinue
}: {
  open: boolean;
  onClose: () => void;
  onContinue?: () => void;
}) {
  const [state, setState] = useState<MicState>("idle");
  const [level, setLevel] = useState(0);
  const streamRef = useRef<MediaStream | null>(null);
  const animationRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose, open]);

  useEffect(() => {
    if (!open) cleanup();
    return cleanup;
  }, [open]);

  function cleanup() {
    if (animationRef.current) {
      cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  async function startCheck() {
    cleanup();
    setLevel(0);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setState("unsupported");
      return;
    }
    setState("checking");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      setState("listening");
      startMeter(stream);
      window.setTimeout(() => setState((current) => current === "listening" ? "success" : current), 1400);
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      setState(name === "NotAllowedError" || name === "SecurityError" ? "denied" : "missing");
    }
  }

  function startMeter(stream: MediaStream) {
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) {
      setLevel(45);
      return;
    }
    const audioContext = new AudioContextConstructor();
    const analyser = audioContext.createAnalyser();
    const source = audioContext.createMediaStreamSource(stream);
    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.fftSize = 256;
    source.connect(analyser);

    function tick() {
      analyser.getByteFrequencyData(data);
      const average = data.reduce((sum, value) => sum + value, 0) / data.length;
      setLevel(Math.min(100, Math.round(average * 1.7)));
      animationRef.current = requestAnimationFrame(tick);
    }
    tick();
  }

  if (!open) return null;

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="mic-check-dialog" role="dialog" aria-modal="true" aria-labelledby="mic-check-title">
        <header>
          <div>
            <span className="dialog-icon"><Icon name="mic" /></span>
            <h2 id="mic-check-title">Проверка микрофона</h2>
          </div>
          <button type="button" aria-label="Закрыть проверку микрофона" onClick={onClose}>×</button>
        </header>
        <p>{messageForState(state)}</p>
        <div className="mic-meter" aria-label="Уровень входного сигнала">
          <span style={{ width: `${level}%` }} />
        </div>
        <div className="mic-state" role="status">
          {state === "success" ? "Микрофон работает" : state === "denied" ? "Нет доступа к микрофону" : state === "missing" ? "Микрофон не найден" : state === "unsupported" ? "Недоступно" : "Ожидание проверки"}
        </div>
        <footer>
          <Button variant="secondary" icon="mic" loading={state === "checking"} onClick={startCheck}>
            {state === "success" ? "Повторить проверку" : "Проверить микрофон"}
          </Button>
          <Button onClick={() => {
            cleanup();
            onContinue?.();
            onClose();
          }} disabled={state !== "success"}>Продолжить</Button>
          <Button variant="quiet" onClick={onClose}>Закрыть</Button>
        </footer>
      </section>
    </div>
  );
}

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}
