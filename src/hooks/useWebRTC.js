// src/hooks/useWebRTC.js
//
// Dual-transport session hook.
//
//   sessionMode === 'one_on_one'  → Mesh WebRTC (original behaviour, unchanged)
//   sessionMode === 'classroom'   → LiveKit SFU (new, for up to 50 students + tutor)
//
// Both paths return the SAME object shape so TutorSession.js doesn't care
// which transport is active.

import { useState, useEffect, useRef, useCallback } from 'react';
import { Room, RoomEvent, Track } from 'livekit-client';

// ============================================================
// MESH HELPERS (unchanged from original)
// ============================================================
const isDead = (pc) => !pc || pc.connectionState === 'closed' || pc.connectionState === 'failed';

const buildIceServers = () => {
  const servers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' }
  ];
  const turnUrl = process.env.REACT_APP_TURN_URL;
  if (turnUrl) {
    servers.push({
      urls: turnUrl.split(',').map((u) => u.trim()).filter(Boolean),
      username: process.env.REACT_APP_TURN_USERNAME || '',
      credential: process.env.REACT_APP_TURN_CREDENTIAL || ''
    });
  }
  return servers;
};

const MIC_WAIT_MS = 8000;
const OFFER_RETRY_MS = 15000;
const MAX_OFFER_RETRIES = 5;

const API_BASE =
  process.env.REACT_APP_API_URL ||
  'https://eduspantech-backend.onrender.com/api';

// ============================================================
// MAIN HOOK
// ============================================================
const useWebRTC = (sessionId, role, userId, sessionMode = 'one_on_one') => {
  // ============================================================
  // CLASSROOM STATE (LiveKit)
  // Only used when sessionMode === 'classroom'. Safe to define always.
  // ============================================================
  const [lkRoom, setLkRoom] = useState(null);
  const [lkParticipants, setLkParticipants] = useState([]);
  const [lkConnected, setLkConnected] = useState(false);
  const [lkError, setLkError] = useState(null);
  const [lkAudioEnabled, setLkAudioEnabled] = useState(false); // students start muted
  const [lkConnectionStatus, setLkConnectionStatus] = useState('disconnected');
  const [lkClassroomFull, setLkClassroomFull] = useState(false);
  const [lkAudioBlocked, setLkAudioBlocked] = useState(false);

  const lkRoomRef = useRef(null);
  const lkAudioElsRef = useRef([]);
  const lkBlockedAudioRef = useRef(new Set());

  // ============================================================
  // MESH STATE (unchanged)
  // ============================================================
  const [ws, setWs] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [participants, setParticipants] = useState([]);
  const [error, setError] = useState(null);
  const [isAudioEnabled, setIsAudioEnabled] = useState(true);
  const [connectionStatus, setConnectionStatus] = useState('disconnected');
  const [tutorJoined, setTutorJoined] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);

  const peerConnections = useRef({});
  const localStream = useRef(null);
  const remoteStreams = useRef({});
  const reconnectAttempts = useRef(0);
  const maxReconnectAttempts = 5;
  const audioElements = useRef({});
  const socketRef = useRef(null);
  const pendingCandidates = useRef({});
  const micPromise = useRef(null);
  const pcPromises = useRef({});
  const offering = useRef({});
  const retryTimers = useRef({});
  const retryCount = useRef({});
  const blockedAudio = useRef(new Set());
  const participantsRef = useRef([]);
  const makeOfferRef = useRef(null);
  const handlersRef = useRef({});
  const manualClose = useRef(false);

  participantsRef.current = participants;

  const WS_URL =
    process.env.REACT_APP_WS_URL ||
    (process.env.REACT_APP_API_URL?.replace('http', 'ws') || 'ws://localhost:3000');

  // ============================================================
  // CLASSROOM EFFECT (LiveKit)
  // Runs only when sessionMode === 'classroom'. No-op otherwise.
  // ============================================================
  useEffect(() => {
    if (sessionMode !== 'classroom') return undefined;
    if (!sessionId || !userId) return undefined;

    let cancelled = false;
    let room = null;

    const attachAudio = (track) => {
      try {
        const el = track.attach();
        el.autoplay = true;
        el.setAttribute('data-lk-audio', track.sid || '');
        el.style.display = 'none';
        document.body.appendChild(el);
        lkAudioElsRef.current.push(el);
        const p = el.play();
        if (p && p.then) {
          p.then(() => {
            lkBlockedAudioRef.current.delete(el);
            if (lkBlockedAudioRef.current.size === 0) setLkAudioBlocked(false);
          }).catch(() => {
            lkBlockedAudioRef.current.add(el);
            setLkAudioBlocked(true);
          });
        }
      } catch (e) {
        console.warn('Audio attach failed:', e);
      }
    };

    const connect = async () => {
      try {
        setLkConnectionStatus('connecting');
        setLkError(null);
        setLkClassroomFull(false);

        const tokenRes = await fetch(`${API_BASE}/livekit/token/${sessionId}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${localStorage.getItem('accessToken') || ''}`
          }
        });

        const tokenJson = await tokenRes.json().catch(() => ({}));

        if (tokenRes.status === 403 && tokenJson.error === 'CLASSROOM_FULL') {
          setLkClassroomFull(true);
          setLkError(tokenJson.message || 'Classroom is full');
          setLkConnectionStatus('disconnected');
          return;
        }
        if (tokenRes.status === 403 && tokenJson.error === 'NOT_BOOKED') {
          setLkError('You are not booked into this classroom.');
          setLkConnectionStatus('disconnected');
          return;
        }
        if (tokenRes.status === 410) {
          setLkError('This session has ended.');
          setLkConnectionStatus('disconnected');
          return;
        }
        if (!tokenRes.ok || !tokenJson.success) {
          setLkError(tokenJson.message || tokenJson.error || 'Could not get a classroom token.');
          setLkConnectionStatus('disconnected');
          return;
        }

        if (cancelled) return;

        room = new Room({
          adaptiveStream: true,
          dynacast: true
        });
        lkRoomRef.current = room;

        const sync = () => {
          if (!room) return;
          const all = [room.localParticipant, ...Array.from(room.remoteParticipants.values())];
          setLkParticipants(
            all.map((p) => ({
              userId: p.identity,
              name: p.name || p.identity || 'User',
              role:
                p.identity === userId
                  ? role
                  : (p.metadata && String(p.metadata).includes('tutor') ? 'tutor' : 'student'),
              audioEnabled: p.isMicrophoneEnabled,
              avatar_url: null
            }))
          );
        };

        room
          .on(RoomEvent.ParticipantConnected, sync)
          .on(RoomEvent.ParticipantDisconnected, sync)
          .on(RoomEvent.TrackMuted, sync)
          .on(RoomEvent.TrackUnmuted, sync)
          .on(RoomEvent.LocalTrackPublished, sync)
          .on(RoomEvent.LocalTrackUnpublished, sync)
          .on(RoomEvent.ActiveSpeakersChanged, sync)
          .on(RoomEvent.TrackSubscribed, (track) => {
            if (track.kind === Track.Kind.Audio) attachAudio(track);
          })
          .on(RoomEvent.TrackUnsubscribed, (track) => {
            try {
              track.detach().forEach((el) => {
                el.remove();
                lkAudioElsRef.current = lkAudioElsRef.current.filter((x) => x !== el);
              });
            } catch (e) {}
          })
          .on(RoomEvent.Disconnected, () => {
            setLkConnected(false);
            setLkConnectionStatus('disconnected');
          });

        await room.connect(tokenJson.serverUrl, tokenJson.token);
        if (cancelled) {
          room.disconnect();
          return;
        }

        setLkRoom(room);
        setLkConnected(true);
        setLkConnectionStatus('connected');

        // Tutor publishes mic immediately. Students stay muted (token has canPublish=false).
        if (role === 'tutor') {
          try {
            await room.localParticipant.setMicrophoneEnabled(true);
            setLkAudioEnabled(true);
          } catch (e) {
            console.warn('Tutor mic publish failed:', e);
          }
        }

        sync();
      } catch (err) {
        console.error('LiveKit connect error:', err);
        setLkError(err.message || 'Failed to connect to classroom');
        setLkConnectionStatus('disconnected');
      }
    };

    connect();

    return () => {
      cancelled = true;
      if (room) {
        try { room.disconnect(); } catch (e) {}
      }
      lkRoomRef.current = null;
      // Clean up any audio elements we attached
      lkAudioElsRef.current.forEach((el) => { try { el.remove(); } catch (e) {} });
      lkAudioElsRef.current = [];
      lkBlockedAudioRef.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionMode, sessionId, userId, role]);

  // ------------------------------------------------------------
  // Classroom controls
  // ------------------------------------------------------------
  const lkEnableAudio = useCallback(() => {
    lkBlockedAudioRef.current.forEach((el) => {
      const p = el.play();
      if (p && p.then) p.then(() => lkBlockedAudioRef.current.delete(el)).catch(() => {});
    });
    if (lkBlockedAudioRef.current.size === 0) setLkAudioBlocked(false);
  }, []);

  const lkToggleAudio = useCallback(async () => {
    if (!lkRoomRef.current?.localParticipant) return;
    try {
      const next = !lkRoomRef.current.localParticipant.isMicrophoneEnabled;
      await lkRoomRef.current.localParticipant.setMicrophoneEnabled(next);
      setLkAudioEnabled(next);
    } catch (e) {
      setLkError('Could not toggle your microphone. Your tutor may not have allowed you to speak yet.');
    }
  }, []);

  const lkLeaveSession = useCallback(() => {
    if (lkRoomRef.current) {
      try { lkRoomRef.current.disconnect(); } catch (e) {}
      setLkConnected(false);
      setLkConnectionStatus('disconnected');
    }
  }, []);

  // ------------------------------------------------------------
  // Classroom early return
  // ------------------------------------------------------------
  if (sessionMode === 'classroom') {
    return {
      isConnected: lkConnected,
      participants: lkParticipants,
      error: lkError,
      isAudioEnabled: lkAudioEnabled,
      connectionStatus: lkConnectionStatus,
      tutorJoined: false,
      audioBlocked: lkAudioBlocked,
      classroomFull: lkClassroomFull,
      enableAudio: lkEnableAudio,
      toggleAudio: lkToggleAudio,
      leaveSession: lkLeaveSession,
      // Whiteboard + chat still flow through the Supabase channel managed by
      // TutorSession.js, so these remain no-ops here.
      broadcastWhiteboardUpdate: () => {},
      clearWhiteboard: () => {},
      sendChatMessage: () => {},
      raiseHand: () => {},
      sendTyping: () => {},
      ws: null,
      mode: 'classroom',
      livekitRoom: lkRoom
    };
  }

  // ============================================================
  // MESH PATH — ORIGINAL CODE, UNCHANGED
  // ============================================================

  const send = useCallback((obj) => {
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(obj));
      return true;
    }
    return false;
  }, []);

  // ------------------------------------------------------------------
  // MICROPHONE
  // ------------------------------------------------------------------
  const initializeAudio = useCallback(() => {
    if (micPromise.current) return micPromise.current;

    if (!navigator.mediaDevices?.getUserMedia) {
      console.warn('⚠️ getUserMedia not available on this device');
      setError('Microphone not available. Voice features disabled.');
      micPromise.current = Promise.resolve(null);
      return micPromise.current;
    }

    micPromise.current = navigator.mediaDevices
      .getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      })
      .then((stream) => {
        localStream.current = stream;
        setIsAudioEnabled(true);
        console.log('🎤 Audio initialized', stream.getAudioTracks().length, 'track(s)');
        return stream;
      })
      .catch((err) => {
        console.warn('⚠️ No microphone available, continuing without audio:', err.message);
        setError('Microphone not available. Voice features disabled.');
        return null;
      });

    return micPromise.current;
  }, []);

  // ------------------------------------------------------------------
  // REMOTE AUDIO PLAYBACK
  // ------------------------------------------------------------------
  const tryPlay = useCallback((audio) => {
    const p = audio.play();
    if (p && p.then) {
      p.then(() => {
        blockedAudio.current.delete(audio);
        if (blockedAudio.current.size === 0) setAudioBlocked(false);
      }).catch(() => {
        console.warn('🔇 Autoplay blocked. Waiting for a click/tap...');
        blockedAudio.current.add(audio);
        setAudioBlocked(true);
      });
    }
  }, []);

  const enableAudio = useCallback(() => {
    Array.from(blockedAudio.current).forEach(tryPlay);
  }, [tryPlay]);

  useEffect(() => {
    if (!audioBlocked) return undefined;
    const unlock = () => enableAudio();
    const events = ['click', 'touchstart', 'keydown'];
    events.forEach((e) => document.addEventListener(e, unlock));
    return () => events.forEach((e) => document.removeEventListener(e, unlock));
  }, [audioBlocked, enableAudio]);

  // ------------------------------------------------------------------
  // CLEAN-UP HELPERS
  // ------------------------------------------------------------------
  const closePC = useCallback((id) => {
    clearTimeout(retryTimers.current[id]);
    delete retryTimers.current[id];
    const pc = peerConnections.current[id];
    if (pc) {
      try {
        pc.onconnectionstatechange = null;
        pc.oniceconnectionstatechange = null;
        pc.ontrack = null;
        pc.onicecandidate = null;
        pc.close();
      } catch (e) {}
      delete peerConnections.current[id];
    }
  }, []);

  const closePeer = useCallback((id) => {
    closePC(id);
    const audio = audioElements.current[id];
    if (audio) {
      try { audio.pause(); audio.srcObject = null; } catch (e) {}
      blockedAudio.current.delete(audio);
      delete audioElements.current[id];
    }
    delete remoteStreams.current[id];
  }, [closePC]);

  const teardownAll = useCallback(() => {
    const ids = new Set([
      ...Object.keys(peerConnections.current),
      ...Object.keys(audioElements.current)
    ]);
    ids.forEach(closePeer);
    Object.values(retryTimers.current).forEach(clearTimeout);
    retryTimers.current = {};
    retryCount.current = {};
    pcPromises.current = {};
    offering.current = {};
    blockedAudio.current.clear();
    if (localStream.current) {
      localStream.current.getTracks().forEach((t) => t.stop());
      localStream.current = null;
    }
    micPromise.current = null;
    setAudioBlocked(false);
  }, [closePeer]);

  // ------------------------------------------------------------------
  // PEER CONNECTION
  // ------------------------------------------------------------------
  const scheduleRetry = useCallback((targetUserId, pc, delay) => {
    if (role !== 'tutor') return;
    clearTimeout(retryTimers.current[targetUserId]);
    retryTimers.current[targetUserId] = setTimeout(() => {
      const cur = peerConnections.current[targetUserId];
      const stillHere = (participantsRef.current || []).some((p) => p.userId === targetUserId);
      if (!stillHere || cur !== pc || pc.connectionState === 'connected') return;

      const tries = retryCount.current[targetUserId] || 0;
      if (tries >= MAX_OFFER_RETRIES) {
        console.warn('❌ Giving up on voice call with', targetUserId);
        return;
      }
      retryCount.current[targetUserId] = tries + 1;
      console.log(`🔁 Call not connected, re-offering to ${targetUserId} (try ${tries + 1})`);
      closePC(targetUserId);
      if (makeOfferRef.current) makeOfferRef.current(targetUserId);
    }, delay);
  }, [role, closePC]);

  const createPeerConnection = useCallback((targetUserId, { fresh = false } = {}) => {
    if (!fresh) {
      const live = peerConnections.current[targetUserId];
      if (live && !isDead(live)) {
        console.log('♻️ Reusing existing peer connection for', targetUserId);
        return Promise.resolve(live);
      }
      if (pcPromises.current[targetUserId]) return pcPromises.current[targetUserId];
    }

    const build = async () => {
      await Promise.race([initializeAudio(), new Promise((r) => setTimeout(r, MIC_WAIT_MS))]);

      const pc = new RTCPeerConnection({ iceServers: buildIceServers() });

      const tracks = localStream.current ? localStream.current.getAudioTracks() : [];
      if (tracks.length) {
        tracks.forEach((track) => pc.addTrack(track, localStream.current));
        console.log(`🎙️ Added ${tracks.length} local audio track(s) for`, targetUserId);
      } else {
        pc.addTransceiver('audio', { direction: 'recvonly' });
        console.warn('🎙️ No microphone track: this side can hear but not speak');
      }

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        console.log('🔗 Peer connection state:', targetUserId, state);
        if (state === 'connected') {
          setConnectionStatus('connected');
          clearTimeout(retryTimers.current[targetUserId]);
          retryCount.current[targetUserId] = 0;
        } else if (state === 'failed') {
          setConnectionStatus('connecting');
          scheduleRetry(targetUserId, pc, 500);
        } else if (state === 'disconnected') {
          setConnectionStatus('connecting');
          scheduleRetry(targetUserId, pc, 5000);
        } else if (state === 'connecting' || state === 'closed') {
          setConnectionStatus('connecting');
        }
      };

      pc.oniceconnectionstatechange = () => {
        console.log('🧊 ICE state:', targetUserId, pc.iceConnectionState);
      };

      pc.ontrack = (event) => {
        console.log(`🎧 Received remote track from ${targetUserId}:`, event.track.kind);

        if (localStream.current && localStream.current.getTracks().some((t) => t.id === event.track.id)) {
          console.warn('⚠️ Blocked attempt to play local microphone track (echo prevention)');
          return;
        }

        const stream = (event.streams && event.streams[0]) || new MediaStream([event.track]);
        remoteStreams.current[targetUserId] = stream;

        let audio = audioElements.current[targetUserId];
        if (!audio) {
          audio = new Audio();
          audio.autoplay = true;
          audio.playsInline = true;
          audioElements.current[targetUserId] = audio;
        }
        audio.srcObject = stream;
        tryPlay(audio);

        window.dispatchEvent(new CustomEvent('remote-audio', {
          detail: { userId: targetUserId, stream }
        }));
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          send({
            type: 'ice-candidate',
            targetUserId,
            candidate: event.candidate,
            roomId: sessionId
          });
        }
      };

      const stale = peerConnections.current[targetUserId];
      if (stale && stale !== pc) closePC(targetUserId);
      peerConnections.current[targetUserId] = pc;
      return pc;
    };

    const promise = build().finally(() => {
      if (pcPromises.current[targetUserId] === promise) delete pcPromises.current[targetUserId];
    });
    pcPromises.current[targetUserId] = promise;
    return promise;
  }, [sessionId, initializeAudio, tryPlay, closePC, scheduleRetry, send]);

  // ICE candidates that arrived before the remote description was set
  const flushCandidates = useCallback(async (id, pc) => {
    const queued = pendingCandidates.current[id] || [];
    pendingCandidates.current[id] = [];
    for (const c of queued) {
      try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch (e) {}
    }
  }, []);

  // ------------------------------------------------------------------
  // SIGNALING HANDLERS
  // ------------------------------------------------------------------
  const handleOffer = useCallback(async (data) => {
    const { fromUserId, offer } = data;
    try {
      const pc = await createPeerConnection(fromUserId, { fresh: true });
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      await flushCandidates(fromUserId, pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      send({
        type: 'answer',
        targetUserId: fromUserId,
        answer: pc.localDescription,
        roomId: sessionId
      });
    } catch (err) {
      console.error('Error handling offer:', err);
    }
  }, [createPeerConnection, flushCandidates, send, sessionId]);

  const handleAnswer = useCallback(async (data) => {
    const { fromUserId, answer } = data;
    try {
      const pc = peerConnections.current[fromUserId];
      if (!pc) return;
      if (pc.signalingState !== 'have-local-offer') {
        console.warn('⚠️ Ignoring answer in state', pc.signalingState);
        return;
      }
      await pc.setRemoteDescription(new RTCSessionDescription(answer));
      await flushCandidates(fromUserId, pc);
    } catch (err) {
      console.error('Error handling answer:', err);
    }
  }, [flushCandidates]);

  const handleIceCandidate = useCallback(async (data) => {
    const { fromUserId, candidate } = data;
    try {
      const pc = peerConnections.current[fromUserId];
      if (pc && pc.remoteDescription && pc.remoteDescription.type) {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } else {
        if (!pendingCandidates.current[fromUserId]) pendingCandidates.current[fromUserId] = [];
        pendingCandidates.current[fromUserId].push(candidate);
      }
    } catch (err) {
      console.error('Error handling ICE candidate:', err);
    }
  }, []);

  const makeOffer = useCallback(async (targetUserId) => {
    const existing = peerConnections.current[targetUserId];
    if (existing && !isDead(existing)) return;
    if (offering.current[targetUserId]) return;

    offering.current[targetUserId] = true;
    try {
      console.log('📞 Creating offer for:', targetUserId);
      const pc = await createPeerConnection(targetUserId, { fresh: true });
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      send({
        type: 'offer',
        targetUserId,
        offer: pc.localDescription,
        roomId: sessionId
      });
      scheduleRetry(targetUserId, pc, OFFER_RETRY_MS);
    } catch (err) {
      console.error('Offer creation failed:', err);
    } finally {
      offering.current[targetUserId] = false;
    }
  }, [createPeerConnection, scheduleRetry, send, sessionId]);

  makeOfferRef.current = makeOffer;
  handlersRef.current = { handleOffer, handleAnswer, handleIceCandidate };

  const handleWebSocketMessage = useCallback((data) => {
    switch (data.type) {
      case 'connected':
        console.log('✅ Connected to server:', data.userId, '| role:', data.role);
        break;

      case 'room-joined':
        console.log('✅ Joined room:', data.roomId, '| role:', data.role);
        setParticipants(data.participants || []);
        break;

      case 'participants-update':
        console.log('👥 Participants update:', data.participants);
        setParticipants(data.participants || []);
        break;

      case 'tutor-joined':
        console.log('👨‍🏫 TUTOR JOINED THE SESSION!');
        setTutorJoined(true);
        window.dispatchEvent(new CustomEvent('tutor-joined', {
          detail: { tutorId: data.tutorId, name: data.name }
        }));
        break;

      case 'student-joined':
        window.dispatchEvent(new CustomEvent('student-joined', { detail: data }));
        break;

      case 'tutor-left':
        console.log('👨‍🏫 TUTOR LEFT THE SESSION');
        setTutorJoined(false);
        window.dispatchEvent(new CustomEvent('tutor-left'));
        break;

      case 'student-left':
        window.dispatchEvent(new CustomEvent('student-left', { detail: data }));
        break;

      case 'offer':
        if (data.fromUserId === userId) break;
        console.log('📞 Received offer from:', data.fromUserId);
        handlersRef.current.handleOffer(data);
        break;

      case 'answer':
        if (data.fromUserId === userId) break;
        console.log('📞 Received answer from:', data.fromUserId);
        handlersRef.current.handleAnswer(data);
        break;

      case 'ice-candidate':
        if (data.fromUserId === userId) break;
        console.log('🧊 Received ICE candidate from:', data.fromUserId);
        handlersRef.current.handleIceCandidate(data);
        break;

      case 'whiteboard-update':
        window.dispatchEvent(new CustomEvent('whiteboard-update', {
          detail: {
            action: data.action || 'sync',
            data: Array.isArray(data.data) ? data.data : [],
            pathCount: data.pathCount,
            timestamp: data.timestamp
          }
        }));
        break;

      case 'whiteboard-sync':
        window.dispatchEvent(new CustomEvent('whiteboard-sync', {
          detail: {
            data: Array.isArray(data.data) ? data.data : [],
            timestamp: data.timestamp
          }
        }));
        break;

      case 'whiteboard-clear':
        window.dispatchEvent(new CustomEvent('clear-whiteboard'));
        break;

      case 'chat-message':
        window.dispatchEvent(new CustomEvent('chat-message', { detail: data }));
        break;

      case 'chat-history':
        window.dispatchEvent(new CustomEvent('chat-history', { detail: data.messages }));
        break;

      case 'typing-start':
        window.dispatchEvent(new CustomEvent('typing-start', { detail: data }));
        break;

      case 'typing-stop':
        window.dispatchEvent(new CustomEvent('typing-stop'));
        break;

      case 'hand-raise':
        window.dispatchEvent(new CustomEvent('hand-raise', { detail: data }));
        break;

      case 'audio-toggle':
        setParticipants(prev => prev.map(p =>
          p.userId === data.userId ? { ...p, audioEnabled: data.enabled } : p
        ));
        break;

      case 'session-ended':
        window.dispatchEvent(new CustomEvent('session-ended'));
        break;

      case 'error':
        console.error('Server error:', data.message);
        setError(data.message);
        break;

      default:
        console.log('Unknown message type:', data.type);
    }
  }, [userId]);

  // ------------------------------------------------------------------
  // WEBSOCKET
  // ------------------------------------------------------------------
  const connectWebSocket = useCallback(() => {
    const encodedUserId = encodeURIComponent(userId || 'unknown');
    const encodedRole = encodeURIComponent(role || 'student');
    const encodedRoomId = encodeURIComponent(sessionId || 'default');

    const wsUrl = `${WS_URL}/webrtc?userId=${encodedUserId}&roomId=${encodedRoomId}&role=${encodedRole}`;
    console.log(`🔗 Connecting to WebSocket: ${wsUrl}`);

    const socket = new WebSocket(wsUrl);
    socketRef.current = socket;

    socket.onopen = () => {
      console.log('🔗 WebSocket connected');
      setIsConnected(true);
      setConnectionStatus('connected');
      setError(null);
      reconnectAttempts.current = 0;
      initializeAudio();
    };

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        console.log('📨 Received message:', data.type);
        handleWebSocketMessage(data);
      } catch (err) {
        console.error('❌ Failed to parse WebSocket message:', err);
      }
    };

    socket.onclose = (event) => {
      console.log(`🔌 WebSocket closed: ${event.code} ${event.reason || 'No reason'}`);
      setIsConnected(false);
      setConnectionStatus('disconnected');

      if (manualClose.current) return;

      if (event.code !== 1000 && reconnectAttempts.current < maxReconnectAttempts) {
        reconnectAttempts.current++;
        const delay = 2000 * reconnectAttempts.current;
        console.log(`🔄 Reconnecting attempt ${reconnectAttempts.current}/${maxReconnectAttempts} in ${delay}ms...`);
        setTimeout(() => {
          if (!manualClose.current) connectWebSocket();
        }, delay);
      } else if (reconnectAttempts.current >= maxReconnectAttempts) {
        console.log('❌ Max reconnect attempts reached');
        setError('Failed to connect to WebRTC server');
      }
    };

    socket.onerror = (err) => {
      console.error('❌ WebSocket error:', err);
      setError('WebSocket connection error');
    };

    setWs(socket);
    return socket;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [WS_URL, userId, sessionId, role, handleWebSocketMessage, initializeAudio]);

  useEffect(() => {
    if (!sessionId || !userId) {
      console.log('⏸️ useWebRTC: waiting for sessionId/userId', { sessionId, userId });
      return undefined;
    }

    console.log('🚀 useWebRTC: initializing connection', { sessionId, role, userId });
    manualClose.current = false;
    initializeAudio();
    const socket = connectWebSocket();

    return () => {
      console.log('🧹 useWebRTC: cleaning up connection');
      manualClose.current = true;
      try {
        if (socket && socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: 'leave-room' }));
          socket.close(1000, 'component-unmount');
        }
      } catch (e) {}
      teardownAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, userId, role]);

  useEffect(() => {
    const present = new Set((participants || []).map((p) => p.userId));

    Object.keys(peerConnections.current).forEach((id) => {
      if (!present.has(id)) {
        console.log('👋 Peer left, closing call with', id);
        closePeer(id);
      }
    });

    if (!isConnected || role !== 'tutor' || !userId) return;

    (participants || [])
      .filter((p) => p.userId && p.userId !== userId)
      .forEach((p) => makeOffer(p.userId));
  }, [isConnected, role, userId, participants, makeOffer, closePeer]);

  useEffect(() => {
    const handleRequestOffer = (e) => {
      const { targetUserId } = e.detail || {};
      if (targetUserId && role === 'tutor') makeOffer(targetUserId);
    };
    window.addEventListener('request-offer', handleRequestOffer);
    return () => window.removeEventListener('request-offer', handleRequestOffer);
  }, [makeOffer, role]);

  // ------------------------------------------------------------------
  // CONTROLS
  // ------------------------------------------------------------------
  const toggleAudio = useCallback(() => {
    if (localStream.current) {
      localStream.current.getTracks().forEach(track => { track.enabled = !isAudioEnabled; });
      setIsAudioEnabled(!isAudioEnabled);
      send({ type: 'audio-toggle', enabled: !isAudioEnabled });
    } else {
      setError('No microphone to toggle');
    }
  }, [isAudioEnabled, send]);

  const broadcastWhiteboardUpdate = useCallback((action, data) => {
    send({
      type: 'whiteboard-update',
      action: action || 'draw',
      data: Array.isArray(data) ? data : [],
      timestamp: Date.now()
    });
  }, [send]);

  const clearWhiteboard = useCallback(() => {
    send({ type: 'whiteboard-clear' });
  }, [send]);

  const sendChatMessage = useCallback((message, name) => {
    send({
      type: 'chat-message',
      message,
      name: name || 'You',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });
  }, [send]);

  const raiseHand = useCallback((raised) => {
    send({ type: 'hand-raise', raised });
  }, [send]);

  const sendTyping = useCallback((isTyping) => {
    send({ type: isTyping ? 'typing-start' : 'typing-stop' });
  }, [send]);

  const leaveSession = useCallback(() => {
    manualClose.current = true;
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: 'leave-room' }));
      socket.close(1000, 'user-left');
    }
    teardownAll();
  }, [teardownAll]);

  return {
    isConnected,
    participants,
    error,
    isAudioEnabled,
    connectionStatus,
    tutorJoined,
    audioBlocked,
    enableAudio,
    toggleAudio,
    leaveSession,
    broadcastWhiteboardUpdate,
    clearWhiteboard,
    sendChatMessage,
    raiseHand,
    sendTyping,
    ws,
    classroomFull: false,
    mode: 'mesh'
  };
};

export default useWebRTC;
