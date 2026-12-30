"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Camera, RefreshCw, VideoOff } from "lucide-react";
import { createLocalVideoTrack, LocalVideoTrack, Room, RoomEvent } from "livekit-client";
import { CameraStatus } from "@/lib/types";

interface StudentCameraPublisherProps {
  examToken: string;
  enabled: boolean;
  onStatusChange: (status: CameraStatus) => void;
}

export function StudentCameraPublisher({
  examToken,
  enabled,
  onStatusChange,
}: StudentCameraPublisherProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const roomRef = useRef<Room | null>(null);
  const trackRef = useRef<LocalVideoTrack | null>(null);
  const [liveState, setLiveState] = useState<
    "connecting" | "live" | "error" | "stopped"
  >("connecting");
  const [errorNote, setErrorNote] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const cleanup = useCallback(async () => {
    if (trackRef.current) {
      try {
        trackRef.current.detach();
        trackRef.current.stop();
      } catch {
        // ignore cleanup errors
      }
      trackRef.current = null;
    }
    if (roomRef.current) {
      try {
        await roomRef.current.disconnect();
      } catch {
        // ignore cleanup errors
      }
      roomRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;

    const connectCamera = async () => {
      setLiveState("connecting");
      setErrorNote(null);

      try {
        const res = await fetch(`/api/exam/${examToken}/camera-token`, {
          method: "POST",
        });
        const data = await res.json();

        if (!res.ok) {
          const msg =
            data?.code === "LIVEKIT_NOT_CONFIGURED"
              ? "LiveKit camera server not configured."
              : data?.error || "Unable to authorize camera stream.";
          if (!cancelled) {
            setLiveState("error");
            setErrorNote(msg);
            onStatusChange("Disconnected");
          }
          return;
        }

        const room = new Room({
          adaptiveStream: false,
          dynacast: true,
        });
        roomRef.current = room;

        room.on(RoomEvent.Disconnected, () => {
          if (!cancelled) {
            setLiveState("error");
            setErrorNote("Camera stream disconnected. Check connection and retry.");
            onStatusChange("Disconnected");
          }
        });

        room.on(RoomEvent.Reconnecting, () => {
          if (!cancelled) {
            setLiveState("connecting");
          }
        });

        room.on(RoomEvent.Reconnected, () => {
          if (!cancelled) {
            setLiveState("live");
            setErrorNote(null);
            onStatusChange("Connected");
          }
        });

        await room.connect(data.serverUrl, data.token, {
          autoSubscribe: false,
        });

        if (cancelled) {
          await room.disconnect();
          return;
        }

        const videoTrack = await createLocalVideoTrack({
          resolution: { width: 320, height: 240, frameRate: 10 },
          facingMode: "user",
        });
        trackRef.current = videoTrack;

        videoTrack.mediaStreamTrack.addEventListener("ended", () => {
          if (!cancelled) {
            setLiveState("error");
            setErrorNote("Webcam feed stopped or permission was revoked.");
            onStatusChange("Denied");
          }
        });

        if (videoRef.current) {
          videoTrack.attach(videoRef.current);
        }

        await room.localParticipant.publishTrack(videoTrack, {
          videoEncoding: {
            maxBitrate: 150_000,
            maxFramerate: 10,
          },
          simulcast: false,
        });

        if (!cancelled) {
          setLiveState("live");
          onStatusChange("Connected");
        }
      } catch (err) {
        if (!cancelled) {
          const msg =
            err instanceof Error ? err.message : "Camera or LiveKit limit error.";
          const denied = /permission|notallowed/i.test(msg);
          setLiveState("error");
          setErrorNote(
            /limit|quota|429|402/i.test(msg)
              ? "Live camera streaming quota reached on server. Your exam responses continue normally; notify your instructor."
              : msg
          );
          onStatusChange(denied ? "Denied" : "Disconnected");
        }
      }
    };

    connectCamera();

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [enabled, examToken, retryNonce, cleanup, onStatusChange]);

  if (!enabled) return null;

  return (
    <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#09245E]">
          {liveState === "live" ? (
            <>
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              Camera Proctoring Live
            </>
          ) : liveState === "connecting" ? (
            <>
              <Camera className="h-3.5 w-3.5 text-[#1769F5]" />
              Connecting Camera...
            </>
          ) : (
            <>
              <VideoOff className="h-3.5 w-3.5 text-rose-600" />
              Camera Interrupted
            </>
          )}
        </span>

        {liveState === "error" && (
          <button
            type="button"
            onClick={() => {
              cleanup();
              setRetryNonce((n) => n + 1);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-[#09245E] px-2 py-1 text-[10px] font-semibold text-white hover:bg-[#1769F5]"
          >
            <RefreshCw className="h-3 w-3" /> Retry
          </button>
        )}
      </div>

      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        className={`aspect-video w-full rounded-xl bg-slate-900 object-cover ${
          liveState === "error" ? "opacity-30" : "opacity-100"
        }`}
      />

      {errorNote && (
        <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-snug text-rose-700">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{errorNote}</span>
        </p>
      )}
    </div>
  );
}
