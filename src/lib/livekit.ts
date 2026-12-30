import { AccessToken, TrackSource } from "livekit-server-sdk";

export interface LiveKitCredentials {
  url: string;
  apiKey: string;
  apiSecret: string;
}

export class LiveKitNotConfiguredError extends Error {
  status = 503;
  code = "LIVEKIT_NOT_CONFIGURED";
  constructor(
    message = "Live camera monitoring is not configured on the server (LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET missing)."
  ) {
    super(message);
    this.name = "LiveKitNotConfiguredError";
  }
}

export function getLiveKitCredentials(): LiveKitCredentials | null {
  const url = process.env.LIVEKIT_URL?.trim();
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();

  if (!url || !apiKey || !apiSecret) {
    return null;
  }
  return { url, apiKey, apiSecret };
}

export function isLiveKitConfigured(): boolean {
  return Boolean(getLiveKitCredentials());
}

export function getExamLiveKitRoomName(examId: string): string {
  return `papercraft-${examId}`;
}

export interface IssuedLiveKitToken {
  serverUrl: string;
  roomName: string;
  identity: string;
  token: string;
  expiresInSeconds: number;
}

/**
 * Issues a tightly-scoped student camera publisher token:
 * - Can publish ONLY their own camera track (no microphone audio, no screen share).
 * - CANNOT subscribe to other students' tracks (prevents privacy leaks and N*(N-1) mesh bandwidth).
 */
export async function issueStudentCameraToken(params: {
  examId: string;
  attemptId: string;
  studentName: string;
  rollNumber: string;
  ttlSeconds?: number;
}): Promise<IssuedLiveKitToken> {
  const creds = getLiveKitCredentials();
  if (!creds) {
    throw new LiveKitNotConfiguredError();
  }

  const roomName = getExamLiveKitRoomName(params.examId);
  const identity = `student-${params.attemptId}`;
  const ttl = Math.max(
    600,
    Math.min(14400, Math.round(params.ttlSeconds ?? 7200))
  );

  const at = new AccessToken(creds.apiKey, creds.apiSecret, {
    identity,
    name: `${params.studentName} (${params.rollNumber})`,
    ttl,
    metadata: JSON.stringify({
      role: "student",
      attemptId: params.attemptId,
      rollNumber: params.rollNumber,
    }),
  });

  at.addGrant({
    room: roomName,
    roomJoin: true,
    canPublish: true,
    canPublishSources: [TrackSource.CAMERA],
    canSubscribe: false,
    canPublishData: false,
    canUpdateOwnMetadata: false,
  });

  const token = await at.toJwt();
  return {
    serverUrl: creds.url,
    roomName,
    identity,
    token,
    expiresInSeconds: ttl,
  };
}

/**
 * Issues a subscribe-only LiveKit token for the authenticated exam teacher.
 * Teacher watches student cameras without publishing any media back.
 */
export async function issueTeacherMonitorToken(params: {
  examId: string;
  teacherId: string;
  teacherName: string;
}): Promise<IssuedLiveKitToken> {
  const creds = getLiveKitCredentials();
  if (!creds) {
    throw new LiveKitNotConfiguredError();
  }

  const roomName = getExamLiveKitRoomName(params.examId);
  const identity = `teacher-${params.teacherId}`;
  const ttl = 7200; // 2 hours

  const at = new AccessToken(creds.apiKey, creds.apiSecret, {
    identity,
    name: params.teacherName,
    ttl,
    metadata: JSON.stringify({
      role: "teacher",
      teacherId: params.teacherId,
    }),
  });

  at.addGrant({
    room: roomName,
    roomJoin: true,
    canPublish: false,
    canSubscribe: true,
    canPublishData: false,
    hidden: false,
  });

  const token = await at.toJwt();
  return {
    serverUrl: creds.url,
    roomName,
    identity,
    token,
    expiresInSeconds: ttl,
  };
}
