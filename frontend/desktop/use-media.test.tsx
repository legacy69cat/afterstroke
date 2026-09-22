import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMedia } from "./use-media";

const track = { stop: vi.fn(), onended: null };
const stream = { getTracks: () => [track] } as unknown as MediaStream;
const getUserMedia = vi.fn();
class TestAudioContext {
  resume = vi.fn().mockResolvedValue(undefined);
  close = vi.fn().mockResolvedValue(undefined);
  createMediaStreamSource = () => ({ connect: vi.fn() });
  createAnalyser = () => ({
    fftSize: 256,
    getByteTimeDomainData: (array: Uint8Array) => array.fill(128),
  });
}
describe("local device lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia },
    });
    vi.stubGlobal("AudioContext", TestAudioContext);
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it("does not open camera or microphone automatically", () => {
    const { unmount } = renderHook(useMedia);
    expect(getUserMedia).not.toHaveBeenCalled();
    unmount();
  });
  it("requests microphone only, shows silence honestly, stops tracks on exit", async () => {
    getUserMedia.mockResolvedValue(stream);
    const { result, unmount } = renderHook(useMedia);
    await act(() => result.current.enable("mic"));
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: { echoCancellation: true },
      video: false,
    });
    expect(result.current.micOn).toBe(true);
    expect(result.current.level).toBe(0);
    unmount();
    expect(track.stop).toHaveBeenCalled();
  });
  it("handles permission denial without reporting a working device", async () => {
    getUserMedia.mockRejectedValue(
      new DOMException("denied", "NotAllowedError"),
    );
    const { result, unmount } = renderHook(useMedia);
    await act(() => result.current.enable("mic"));
    expect(result.current.error).toContain("Доступ запрещён");
    expect(result.current.micOn).toBe(false);
    unmount();
  });
  it("stops a late permission result after unmount", async () => {
    let resolve!: (value: MediaStream) => void;
    getUserMedia.mockReturnValue(
      new Promise<MediaStream>((r) => {
        resolve = r;
      }),
    );
    const { result, unmount } = renderHook(useMedia);
    let pending!: Promise<void>;
    act(() => {
      pending = result.current.enable("camera");
    });
    unmount();
    resolve(stream);
    await pending;
    expect(track.stop).toHaveBeenCalled();
  });
  it("turns camera off explicitly", async () => {
    getUserMedia.mockResolvedValue(stream);
    const { result, unmount } = renderHook(useMedia);
    await act(() => result.current.enable("camera"));
    expect(result.current.cameraOn).toBe(true);
    act(() => result.current.disableCamera());
    expect(result.current.cameraOn).toBe(false);
    expect(track.stop).toHaveBeenCalled();
    unmount();
  });
  it("turns microphone off without closing the session", async () => {
    getUserMedia.mockResolvedValue(stream);
    const { result, unmount } = renderHook(useMedia);
    await act(() => result.current.enable("mic"));
    act(() => result.current.disableMicrophone());
    expect(result.current.micOn).toBe(false);
    expect(result.current.level).toBe(0);
    expect(track.stop).toHaveBeenCalled();
    unmount();
  });
});
