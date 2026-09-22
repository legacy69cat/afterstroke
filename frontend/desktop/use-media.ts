import { useCallback, useEffect, useRef, useState } from "react";
import { mediaError } from "./api";

export function useMedia() {
  const video = useRef<HTMLVideoElement>(null);
  const camera = useRef<MediaStream | null>(null);
  const mic = useRef<MediaStream | null>(null);
  const context = useRef<AudioContext | null>(null);
  const animation = useRef(0);
  const generation = useRef(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const recordingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [level, setLevel] = useState(0);
  const [recording, setRecording] = useState(false);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState("");
  const objectUrl = useRef("");
  const attachVideo = useCallback((element: HTMLVideoElement | null) => {
    video.current = element;
    if (element && camera.current) element.srcObject = camera.current;
  }, []);

  const stopRecording = useCallback(() => {
    if (recordingTimer.current) clearTimeout(recordingTimer.current);
    if (recorder.current && recorder.current.state !== "inactive")
      recorder.current.stop();
  }, []);

  const release = useCallback(() => {
    generation.current++;
    pending.current = false;
    if (recordingTimer.current) clearTimeout(recordingTimer.current);
    if (recorder.current) {
      recorder.current.onstop = null;
      recorder.current.ondataavailable = null;
      recorder.current.onerror = null;
      if (recorder.current.state !== "inactive") recorder.current.stop();
    }
    camera.current?.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });
    mic.current?.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });
    camera.current = null;
    mic.current = null;
    cancelAnimationFrame(animation.current);
    void context.current?.close().catch(() => {});
    context.current = null;
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
  }, []);
  useEffect(() => release, [release]);

  async function enable(kind: "camera" | "mic") {
    if (pending.current) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Камера и микрофон недоступны в этой среде.");
      return;
    }
    pending.current = true;
    setBusy(true);
    setError("");
    const version = generation.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia(
        kind === "camera"
          ? {
              video: { width: { ideal: 1280 }, height: { ideal: 720 } },
              audio: false,
            }
          : { audio: { echoCancellation: true }, video: false },
      );
      if (generation.current !== version) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.getTracks().forEach((track) => {
        track.onended = () => {
          setError("Устройство отключено. Подключите его снова.");
          if (kind === "camera") setCameraOn(false);
          else {
            setMicOn(false);
            stopRecording();
          }
        };
      });
      if (kind === "camera") {
        camera.current?.getTracks().forEach((track) => track.stop());
        camera.current = stream;
        if (video.current) {
          video.current.srcObject = stream;
          await video.current.play();
        }
        if (generation.current !== version) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        setCameraOn(true);
      } else {
        mic.current?.getTracks().forEach((track) => track.stop());
        mic.current = stream;
        cancelAnimationFrame(animation.current);
        await context.current?.close();
        if (generation.current !== version) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        const audioContext = new AudioContext();
        context.current = audioContext;
        await audioContext.resume();
        if (generation.current !== version) {
          stream.getTracks().forEach((track) => track.stop());
          await audioContext.close().catch(() => {});
          return;
        }
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = 256;
        audioContext.createMediaStreamSource(stream).connect(analyser);
        const data = new Uint8Array(analyser.fftSize);
        let lastUpdate = -100;
        function meter(timestamp = 0) {
          if (timestamp - lastUpdate < 100) {
            animation.current = requestAnimationFrame(meter);
            return;
          }
          lastUpdate = timestamp;
          analyser.getByteTimeDomainData(data);
          const rms = Math.sqrt(
            data.reduce((sum, value) => sum + ((value - 128) / 128) ** 2, 0) /
              data.length,
          );
          setLevel(Math.min(100, Math.round(rms * 350)));
          animation.current = requestAnimationFrame(meter);
        }
        meter();
        setMicOn(true);
      }
    } catch (caught) {
      if (version === generation.current) {
        setError(mediaError(caught));
        if (kind === "camera") {
          camera.current?.getTracks().forEach((track) => track.stop());
          camera.current = null;
          setCameraOn(false);
        } else {
          mic.current?.getTracks().forEach((track) => track.stop());
          mic.current = null;
          setMicOn(false);
          cancelAnimationFrame(animation.current);
          void context.current?.close().catch(() => {});
          context.current = null;
        }
      }
    } finally {
      if (version === generation.current) {
        pending.current = false;
        setBusy(false);
      }
    }
  }

  function disableCamera() {
    camera.current?.getTracks().forEach((track) => track.stop());
    camera.current = null;
    if (video.current) video.current.srcObject = null;
    setCameraOn(false);
  }
  function disableMicrophone() {
    stopRecording();
    mic.current?.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });
    mic.current = null;
    cancelAnimationFrame(animation.current);
    void context.current?.close().catch(() => {});
    context.current = null;
    setMicOn(false);
    setLevel(0);
  }
  function startRecording() {
    if (
      !mic.current ||
      !micOn ||
      recording ||
      recorder.current?.state === "recording"
    )
      return;
    if (typeof MediaRecorder === "undefined") {
      setError("Запись недоступна. Можно выполнить упражнение без записи.");
      return;
    }
    const mimeType = [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/ogg;codecs=opus",
    ].find((type) => MediaRecorder.isTypeSupported(type));
    if (!mimeType) {
      setError("Формат записи не поддерживается на этом устройстве.");
      return;
    }
    try {
      const chunks: BlobPart[] = [];
      let size = 0;
      const capture = new MediaRecorder(mic.current, {
        mimeType,
        audioBitsPerSecond: 64000,
      });
      recorder.current = capture;
      capture.ondataavailable = (event) => {
        if (event.data.size) {
          chunks.push(event.data);
          size += event.data.size;
        }
        if (size > 18 * 1024 * 1024 && capture.state !== "inactive")
          capture.stop();
      };
      capture.onstop = () => {
        if (recordingTimer.current) clearTimeout(recordingTimer.current);
        setRecording(false);
        if (size) {
          const recorded = new Blob(chunks, { type: mimeType });
          setBlob(recorded);
          if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
          objectUrl.current = URL.createObjectURL(recorded);
          setAudioUrl(objectUrl.current);
        } else
          setError("Запись пуста. Проверьте микрофон и попробуйте ещё раз.");
      };
      capture.onerror = () => {
        setError("Запись прервана. Проверьте микрофон.");
        stopRecording();
      };
      capture.start(1000);
      setRecording(true);
      setBlob(null);
      setAudioUrl("");
      recordingTimer.current = setTimeout(() => {
        stopRecording();
      }, 180000);
    } catch (caught) {
      setError(mediaError(caught));
    }
  }
  return {
    attachVideo,
    videoElement: video,
    cameraOn,
    micOn,
    busy,
    error,
    level,
    recording,
    blob,
    audioUrl,
    enable,
    disableCamera,
    disableMicrophone,
    startRecording,
    stopRecording,
  };
}
