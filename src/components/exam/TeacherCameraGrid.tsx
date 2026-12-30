"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Maximize2,
  RefreshCw,
  ShieldAlert,
  Video,
  VideoOff,
  X,
} from "lucide-react";
import {
  RemoteParticipant,
  RemoteTrack,
  RemoteTrackPublication,
  Room,
  RoomEvent,
  Track,
} from "livekit-client";
import { AttemptStatusBadge } from "@/components/ExamStatusBadge";
import { ExamAttemptRecord } from "@/lib/types";

function VideoTrackView({
  track,
  className,
}: {
  track: RemoteTrack | null;
  className?: string;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!track || !el) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [track]);

  if (!track) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-slate-900 text-slate-400 ${className || ""}`}
      >
        <VideoOff className="h-6 w-6" />
        <span className="mt-1 text-[11px]">No active video stream</span>
      </div>
    );
  }

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted
      className={`bg-slate-950 object-cover ${className || ""}`}
    />
  );
}

interface TeacherCameraGridProps {
  examId: string;
  enabled: boolean;
  attempts: ExamAttemptRecord[];
}

export function TeacherCameraGrid({
  examId,
  enabled,
  attempts,
}: TeacherCameraGridProps) {
  const roomRef = useRef<Room | null>(null);
  const [connectionState, setConnectionState] = useState<
    "connecting" | "connected" | "error"
  >("connecting");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tracksByAttemptId, setTracksByAttemptId] = useState<
    Record<string, RemoteTrack>
  >({});
  const [focusedAttemptId, setFocusedAttemptId] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;

    const extractAttemptId = (participant: RemoteParticipant): string | null => {
      if (participant.identity.startsWith("student-")) {
        return participant.identity.slice("student-".length);
      }
      return null;
    };

    const connectRoom = async () => {
      try {
        const res = await fetch(`/api/exams/${examId}/monitor/token`, {
          method: "POST",
        });
        const data = await res.json();
        if (!res.ok) {
          if (!cancelled) {
            setConnectionState("error");
            setErrorMsg(
              data?.error || "Unable to connect to LiveKit monitoring room."
            );
          }
          return;
        }

        const room = new Room({
          adaptiveStream: true,
          dynacast: true,
        });
        roomRef.current = room;

        room.on(
          RoomEvent.TrackSubscribed,
          (
            track: RemoteTrack,
            _pub: RemoteTrackPublication,
            participant: RemoteParticipant
          ) => {
            if (track.kind !== Track.Kind.Video) return;
            const attId = extractAttemptId(participant);
            if (!attId || cancelled) return;
            setTracksByAttemptId((prev) => ({ ...prev, [attId]: track }));
          }
        );

        room.on(
          RoomEvent.TrackUnsubscribed,
          (
            track: RemoteTrack,
            _pub: RemoteTrackPublication,
            participant: RemoteParticipant
          ) => {
            if (track.kind !== Track.Kind.Video) return;
            const attId = extractAttemptId(participant);
            if (!attId || cancelled) return;
            setTracksByAttemptId((prev) => {
              const copy = { ...prev };
              delete copy[attId];
              return copy;
            });
          }
        );

        room.on(
          RoomEvent.ParticipantDisconnected,
          (participant: RemoteParticipant) => {
            const attId = extractAttemptId(participant);
            if (!attId || cancelled) return;
            setTracksByAttemptId((prev) => {
              const copy = { ...prev };
              delete copy[attId];
              return copy;
            });
          }
        );

        room.on(RoomEvent.Disconnected, () => {
          if (!cancelled) {
            setConnectionState("error");
            setErrorMsg("LiveKit video room disconnected.");
          }
        });

        await room.connect(data.serverUrl, data.token);

        if (cancelled) {
          await room.disconnect();
          return;
        }

        // Pick up any already-subscribed video tracks
        const existingMap: Record<string, RemoteTrack> = {};
        room.remoteParticipants.forEach((participant) => {
          const attId = extractAttemptId(participant);
          if (!attId) return;
          participant.trackPublications.forEach((pub) => {
            if (pub.isSubscribed && pub.track && pub.track.kind === Track.Kind.Video) {
              existingMap[attId] = pub.track;
            }
          });
        });

        setTracksByAttemptId(existingMap);
        setConnectionState("connected");
        setErrorMsg(null);
      } catch (err) {
        if (!cancelled) {
          const msg =
            err instanceof Error ? err.message : "LiveKit connection failed.";
          setConnectionState("error");
          setErrorMsg(
            /quota|limit|429|402/i.test(msg)
              ? "LiveKit free Build plan usage limit reached. Student status and violation logs remain active."
              : msg
          );
        }
      }
    };

    connectRoom();

    return () => {
      cancelled = true;
      if (roomRef.current) {
        roomRef.current.disconnect().catch(() => {});
        roomRef.current = null;
      }
    };
  }, [enabled, examId, retryNonce]);

  const monitoredAttempts = useMemo(
    () =>
      attempts.filter(
        (a) => a.status === "Active" || a.status === "Disconnected"
      ),
    [attempts]
  );

  const focusedAttempt =
    monitoredAttempts.find((a) => a.id === focusedAttemptId) || null;

  if (!enabled) return null;

  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_rgb(9,36,94,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2">
          <Video className="h-4 w-4 text-[#1769F5]" />
          <div>
            <h2 className="text-sm font-bold text-[#09245E]">
              Live Student Camera Feeds (LiveKit WebRTC)
            </h2>
            <p className="text-xs text-slate-500">
              Low-bitrate ephemeral video supervision (no automatic recording)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
              connectionState === "connected"
                ? "bg-emerald-50 text-emerald-700"
                : connectionState === "connecting"
                  ? "bg-blue-50 text-[#1769F5]"
                  : "bg-rose-50 text-rose-700"
            }`}
          >
            {connectionState === "connected"
              ? "Room Connected"
              : connectionState === "connecting"
                ? "Connecting Room..."
                : "Room Offline"}
          </span>

          {connectionState === "error" && (
            <button
              type="button"
              onClick={() => {
                setConnectionState("connecting");
                setErrorMsg(null);
                setRetryNonce((n) => n + 1);
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-[#09245E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1769F5]"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Reconnect
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="mt-4 flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-800">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {monitoredAttempts.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500">
          No active students currently taking this examination. Camera feeds appear automatically when students start.
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {monitoredAttempts.map((student) => {
            const track = tracksByAttemptId[student.id] || null;
            return (
              <div
                key={student.id}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/70"
              >
                <div className="relative aspect-video w-full bg-slate-900">
                  <VideoTrackView track={track} className="h-full w-full" />
                  <button
                    type="button"
                    onClick={() => setFocusedAttemptId(student.id)}
                    className="absolute right-2 top-2 rounded-lg bg-slate-900/75 p-1.5 text-white hover:bg-[#1769F5]"
                    title="Open larger view"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>
                  <span
                    className={`absolute bottom-2 left-2 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      track
                        ? "bg-emerald-500/90 text-white"
                        : "bg-rose-600/90 text-white"
                    }`}
                  >
                    {track ? "LIVE" : student.cameraStatus.toUpperCase()}
                  </span>
                </div>

                <div className="space-y-1.5 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs font-bold text-[#09245E]">
                      {student.studentName}
                    </p>
                    <AttemptStatusBadge status={student.status} />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                    <span className="font-mono">{student.rollNumber}</span>
                    {student.violationCount > 0 ? (
                      <span className="inline-flex items-center gap-1 font-bold text-rose-600">
                        <ShieldAlert className="h-3 w-3" />
                        {student.violationCount} violation(s)
                      </span>
                    ) : (
                      <span className="text-emerald-700">0 violations</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Enlarged Single-Student Camera Modal */}
      {focusedAttempt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs">
          <div className="w-full max-w-3xl overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-sm font-bold text-[#09245E]">
                  {focusedAttempt.studentName} ({focusedAttempt.rollNumber})
                </h3>
                <p className="text-xs text-slate-500">
                  Camera: {focusedAttempt.cameraStatus} · Violations:{" "}
                  {focusedAttempt.violationCount}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFocusedAttemptId(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="aspect-video w-full bg-slate-950">
              <VideoTrackView
                track={tracksByAttemptId[focusedAttempt.id] || null}
                className="h-full w-full"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
