// src/hooks/useWebRTC.js
import { useState, useEffect, useRef, useCallback } from 'react';
import { Room, RoomEvent, Track } from 'livekit-client';

const isDead = (pc) => !pc || pc.connectionState === 'closed' || pc.connectionState === 'failed';

const MIC_WAIT_MS = 8000;
const OFFER_RETRY_MS = 15000;
const MAX_OFFER_RETRIES = 5;
const API_BASE = process.env.REACT_APP_API_URL || 'https://eduspantech-backend.onrender.com/api';

const useWebRTC = (sessionId, role, userId, sessionMode = 'one_on_one') => {
  // ============================================================
  // CLASSROOM STATE (LiveKit)
  // ============================================================
  const [lkRoom, setLkRoom] = useState(null);
  const [lkParticipants, setLkParticipants] = useState([]);
  const [lkConnected, setLkConnected] = useState(false);
  const [lkError, setLkError] = useState(null);
  const [lkAudioEnabled, setLkAudioEnabled] = useState(false);
  const [lkConnectionStatus, setLkConnectionStatus] = useState('disconnected');
  const [lkClassroomFull, setLkClassroomFull] = useState(false);

  const lkRoomRef = useRef(null);
  const lkAudioElsRef = useRef([]);

  // ============================================================
  // SHARED WHITEBOARD STATE (used by BOTH modes)
  // ============================================================
  const whiteboardWsRef = useRef(null);

  // ============================================================
  // MESH STATE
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
  const reconnectAttempts = useRef(0);
  const maxReconnectAttempts = 5;

  participantsRef.current = participants;

  const WS_URL =
    process.env.REACT_APP_WS_URL ||
    (process.env.REACT_APP_API_URL?.replace('http', 'ws') || 'ws://localhost:3000');

  // ============================================================
  // SHARED: Whiteboard WS connection (runs in BOTH modes)
  // ============================================================
  useEffect(() => {
    if (!sessionId || !userId || !role) return undefined;

    let cancelled = false;
    let socket = null;

    const connect = () => {
      const encodedUserId = encodeURIComponent(userId);
      const encodedRole = encodeURIComponent(role);
      const encodedRoomId = encodeURIComponent(sessionId);
      const wsUrl = `${WS_URL}/webrtc?userId=${encodedUserId}&roomId=${encodedRoomId}&role=${encodedRole}`;

      socket = new WebSocket(wsUrl);
      whiteboardWsRef.current = socket;

      socket.onopen = () => {
        if (cancelled) return;
        // Tutor sends "request-offer" to kick off mesh (only relevant for 1-on-1)
        if (role === 'tutor' && sessionMode !== 'classroom') {
          window.dispatchEvent(new CustomEvent('wb-ws-open'));
        }
      };

      socket.onmessage = (event) => {
        if (cancelled) return;
        try {
          const data = JSON.parse(event.data);

          // Forward all whiteboard/chat/collab messages as window events
          switch (data.type) {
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
                detail: { data: Array.isArray(data.data) ? data.data : [], timestamp: data.timestamp }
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
            case 'participants-update':
              setParticipants(data.participants || []);
              break;
            default:
              // mesh-only messages (offer/answer/ice) are handled in mesh effect
              break;
          }
        } catch (err) {
          console.error('Whiteboard WS parse error:', err);
        }
      };

      socket.onclose = () => {
        if (cancelled || manualClose.current) return;
        if (sessionMode !== 'classroom') {
          if (reconnectAttempts.current < maxReconnectAttempts) {
            reconnectAttempts.current++;
            const delay = 2000 * reconnectAttempts.current;
            setTimeout(() => {
              if (!cancelled && !manualClose.current) connect();
            }, delay);
          }
        }
      };

      socket.onerror = () => {
        console.error('Whiteboard WS error');
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (socket && socket.readyState === WebSocket.OPEN) {
        try { socket.send(JSON.stringify({ type: 'leave-room' })); socket.close(1000, 'unmount'); } catch (e) {}
      }
      whiteboardWsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, userId, role, WS_URL]);

  // ============================================================
  // Shared: send over whiteboard WS
  // ============================================================
  const wbSend = useCallback((obj) => {
    const socket = whiteboardWsRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      try { socket.send(JSON.stringify(obj)); return true; } catch (e) {}
    }
    return false;
  }, []);

  // ============================================================
  // CLASSROOM EFFECT (LiveKit)
  // ============================================================
  useEffect(() => {
    if (sessionMode !== 'classroom') return undefined;
    if (!sessionId || !userId || !role) return undefined;

    let cancelled = false;
    let room = null;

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
        if (!tokenRes.ok || !tokenJson.success) {
          setLkError(tokenJson.error || tokenJson.message || 'Could not get a classroom token.');
          setLkConnectionStatus('disconnected');
          return;
        }

        if (cancelled) return;

        room = new Room({ adaptiveStream: true, dynacast: true });
        lkRoomRef.current = room;

        const sync = () => {
          if (!room) return;
          const all = [room.localParticipant, ...Array.from(room.remoteParticipants.values())];
          setLkParticipants(
            all.map((p) => ({
              userId: p.identity,
              name: p.name || p.identity || 'User',
              role: p.identity === userId ? role : (p.metadata === 'tutor' ? 'tutor' : 'student'),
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
          .on(RoomEvent.TrackSubscribed, (track) => {
            if (track.kind === Track.Kind.Audio) {
              const el = track.attach();
              el.autoplay = true;
              el.style.display = 'none';
              el.setAttribute('data-lk-audio', track.sid);
              document.body.appendChild(el);
              lkAudioElsRef.current.push(el);
              el.play().catch(() => {});
            }
          })
          .on(RoomEvent.TrackUnsubscribed, (track) => {
            track.detach().forEach((el) => {
              el.remove();
              lkAudioElsRef.current = lkAudioElsRef.current.filter((x) => x !== el);
            });
          })
          .on(RoomEvent.Disconnected, () => {
            setLkConnected(false);
            setLkConnectionStatus('disconnected');
          });

        await room.connect(tokenJson.serverUrl, tokenJson.token);
        if (cancelled) { room.disconnect(); return; }

        setLkRoom(room);
        setLkConnected(true);
        setLkConnectionStatus('connected');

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
      if (room) { try { room.disconnect(); } catch (e) {} }
      lkRoomRef.current = null;
      lkAudioElsRef.current.forEach((el) => { try { el.remove(); } catch (e) {} });
      lkAudioElsRef.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionMode, sessionId, userId, role]);

  // ============================================================
  // Classroom controls
  // ============================================================
  const lkToggleAudio = useCallback(async () => {
    if (!lkRoomRef.current?.localParticipant) return;
    try {
      const next = !lkRoomRef.current.localParticipant.isMicrophoneEnabled;
      await lkRoomRef.current.localParticipant.setMicrophoneEnabled(next);
      setLkAudioEnabled(next);
    } catch (e) {
      setLkError('Could not toggle microphone.');
    }
  }, []);

  const lkLeaveSession = useCallback(() => {
    if (lkRoomRef.current) {
      try { lkRoomRef.current.disconnect(); } catch (e) {}
      setLkConnected(false);
      setLkConnectionStatus('disconnected');
    }
  }, []);

  // ============================================================
  // CLASSROOM RETURN
  // ============================================================
  if (sessionMode === 'classroom') {
    return {
      isConnected: lkConnected,
      participants: lkParticipants,
      error: lkError,
      isAudioEnabled: lkAudioEnabled,
      connectionStatus: lkConnectionStatus,
      tutorJoined: false,
      audioBlocked: false,
      classroomFull: lkClassroomFull,
      enableAudio: () => {},
      toggleAudio: lkToggleAudio,
      leaveSession: lkLeaveSession,
      // 🔥 Whiteboard + chat now actually send over the shared WS
      broadcastWhiteboardUpdate: (action, data) => {
        wbSend({
          type: 'whiteboard-update',
          action: action || 'draw',
          data: Array.isArray(data) ? data : [],
          timestamp: Date.now()
        });
      },
      clearWhiteboard: () => wbSend({ type: 'whiteboard-clear' }),
      sendChatMessage: (message, name) => {
        wbSend({
          type: 'chat-message',
          message,
          name: name || 'You',
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        });
      },
      raiseHand: (raised) => wbSend({ type: 'hand-raise', raised }),
      sendTyping: (isTyping) => wbSend({ type: isTyping ? 'typing-start' : 'typing-stop' }),
      ws: null,
      mode: 'classroom',
      livekitRoom: lkRoom
    };
  }

  // ============================================================
  // MESH PATH — unchanged (audio/video via WebRTC, whiteboard via same WS)
  // ============================================================
  const send = wbSend;

  const initializeAudio = useCallback(() => {
    if (micPromise.current) return micPromise.current;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone not available.');
      micPromise.current = Promise.resolve(null);
      return micPromise.current;
    }
    micPromise.current = navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
      .then((stream) => {
        localStream.current = stream;
        setIsAudioEnabled(true);
        return stream;
      })
      .catch(() => {
        setError('Microphone not available.');
        return null;
      });
    return micPromise.current;
  }, []);

  const tryPlay = useCallback((audio) => {
    const p = audio.play();
    if (p && p.then) {
      p.then(() => {
        blockedAudio.current.delete(audio);
        if (blockedAudio.current.size === 0) setAudioBlocked(false);
      }).catch(() => {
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

  // Mesh: peer connections, offers, ICE, etc.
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
    const ids = new Set([...Object.keys(peerConnections.current), ...Object.keys(audioElements.current)]);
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

  const scheduleRetry = useCallback((targetUserId, pc, delay) => {
    if (role !== 'tutor') return;
    clearTimeout(retryTimers.current[targetUserId]);
    retryTimers.current[targetUserId] = setTimeout(() => {
      const cur = peerConnections.current[targetUserId];
      const stillHere = (participantsRef.current || []).some((p) => p.userId === targetUserId);
      if (!stillHere || cur !== pc || pc.connectionState === 'connected') return;
      const tries = retryCount.current[targetUserId] || 0;
      if (tries >= MAX_OFFER_RETRIES) return;
      retryCount.current[targetUserId] = tries + 1;
      closePC(targetUserId);
      if (makeOfferRef.current) makeOfferRef.current(targetUserId);
    }, delay);
  }, [role, closePC]);

  const createPeerConnection = useCallback((targetUserId, { fresh = false } = {}) => {
    if (!fresh) {
      const live = peerConnections.current[targetUserId];
      if (live && !isDead(live)) return Promise.resolve(live);
      if (pcPromises.current[targetUserId]) return pcPromises.current[targetUserId];
    }

    const build = async () => {
      await Promise.race([initializeAudio(), new Promise((r) => setTimeout(r, MIC_WAIT_MS))]);
      const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
      const tracks = localStream.current ? localStream.current.getAudioTracks() : [];
      if (tracks.length) tracks.forEach((track) => pc.addTrack(track, localStream.current));
      else pc.addTransceiver('audio', { direction: 'recvonly' });

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (state === 'connected') {
          setConnectionStatus('connected');
          clearTimeout(retryTimers.current[targetUserId]);
          retryCount.current[targetUserId] = 0;
        } else if (state === 'failed') { setConnectionStatus('connecting'); scheduleRetry(targetUserId, pc, 500); }
        else if (state === 'disconnected') { setConnectionStatus('connecting'); scheduleRetry(targetUserId, pc, 5000); }
        else { setConnectionStatus('connecting'); }
      };

      pc.ontrack = (event) => {
        if (localStream.current && localStream.current.getTracks().some((t) => t.id === event.track.id)) return;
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
        window.dispatchEvent(new CustomEvent('remote-audio', { detail: { userId: targetUserId, stream } }));
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          wbSend({ type: 'ice-candidate', targetUserId, candidate: event.candidate, roomId: sessionId });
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
  }, [sessionId, initializeAudio, tryPlay, closePC, scheduleRetry, wbSend]);

  const flushCandidates = useCallback(async (id, pc) => {
    const queued = pendingCandidates.current[id] || [];
    pendingCandidates.current[id] = [];
    for (const c of queued) { try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch (e) {} }
  }, []);

  const handleOffer = useCallback(async (data) => {
    const { fromUserId, offer } = data;
    try {
      const pc = await createPeerConnection(fromUserId, { fresh: true });
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      await flushCandidates(fromUserId, pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      wbSend({ type: 'answer', targetUserId: fromUserId, answer: pc.localDescription, roomId: sessionId });
    } catch (err) { console.error('Error handling offer:', err); }
  }, [createPeerConnection, flushCandidates, wbSend, sessionId]);

  const handleAnswer = useCallback(async (data) => {
    const { fromUserId, answer } = data;
    try {
      const pc = peerConnections.current[fromUserId];
      if (!pc || pc.signalingState !== 'have-local-offer') return;
      await pc.setRemoteDescription(new RTCSessionDescription(answer));
      await flushCandidates(fromUserId, pc);
    } catch (err) { console.error('Error handling answer:', err); }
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
    } catch (err) { console.error('Error handling ICE:', err); }
  }, []);

  const makeOffer = useCallback(async (targetUserId) => {
    const existing = peerConnections.current[targetUserId];
    if (existing && !isDead(existing)) return;
    if (offering.current[targetUserId]) return;

    offering.current[targetUserId] = true;
    try {
      const pc = await createPeerConnection(targetUserId, { fresh: true });
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      wbSend({ type: 'offer', targetUserId, offer: pc.localDescription, roomId: sessionId });
      scheduleRetry(targetUserId, pc, OFFER_RETRY_MS);
    } catch (err) { console.error('Offer creation failed:', err); }
    finally { offering.current[targetUserId] = false; }
  }, [createPeerConnection, scheduleRetry, wbSend, sessionId]);

  makeOfferRef.current = makeOffer;
  handlersRef.current = { handleOffer, handleAnswer, handleIceCandidate };

  // Mesh-only: WS messages for offer/answer/ice + participant updates
  useEffect(() => {
    if (sessionMode === 'classroom') return undefined;
    // Reattach to socket (the shared effect already opened it)
    const socket = whiteboardWsRef.current;
    if (!socket) return undefined;

    const onMessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        switch (data.type) {
          case 'room-joined':
          case 'participants-update':
            setParticipants(data.participants || []);
            break;
          case 'tutor-joined':
            setTutorJoined(true);
            break;
          case 'tutor-left':
            setTutorJoined(false);
            break;
          case 'offer':
            if (data.fromUserId === userId) break;
            handlersRef.current.handleOffer(data);
            break;
          case 'answer':
            if (data.fromUserId === userId) break;
            handlersRef.current.handleAnswer(data);
            break;
          case 'ice-candidate':
            if (data.fromUserId === userId) break;
            handlersRef.current.handleIceCandidate(data);
            break;
          case 'audio-toggle':
            setParticipants(prev => prev.map(p => p.userId === data.userId ? { ...p, audioEnabled: data.enabled } : p));
            break;
          default:
            break;
        }
        setIsConnected(true);
        setConnectionStatus('connected');
      } catch (err) { console.error('Mesh WS parse error:', err); }
    };

    socket.addEventListener('message', onMessage);
    initializeAudio();
    setIsConnected(true);
    setConnectionStatus('connected');

    return () => {
      socket.removeEventListener('message', onMessage);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionMode, sessionId, userId, role]);

  useEffect(() => {
    const present = new Set((participants || []).map((p) => p.userId));
    Object.keys(peerConnections.current).forEach((id) => {
      if (!present.has(id)) closePeer(id);
    });
    if (!isConnected || role !== 'tutor' || !userId) return;
    (participants || []).filter((p) => p.userId && p.userId !== userId).forEach((p) => makeOffer(p.userId));
  }, [isConnected, role, userId, participants, makeOffer, closePeer]);

  useEffect(() => {
    const handleRequestOffer = (e) => {
      const { targetUserId } = e.detail || {};
      if (targetUserId && role === 'tutor') makeOffer(targetUserId);
    };
    window.addEventListener('request-offer', handleRequestOffer);
    return () => window.removeEventListener('request-offer', handleRequestOffer);
  }, [makeOffer, role]);

  const toggleAudio = useCallback(() => {
    if (localStream.current) {
      localStream.current.getTracks().forEach(track => { track.enabled = !isAudioEnabled; });
      setIsAudioEnabled(!isAudioEnabled);
      wbSend({ type: 'audio-toggle', enabled: !isAudioEnabled });
    } else setError('No microphone to toggle');
  }, [isAudioEnabled, wbSend]);

  const broadcastWhiteboardUpdate = useCallback((action, data) => {
    wbSend({
      type: 'whiteboard-update',
      action: action || 'draw',
      data: Array.isArray(data) ? data : [],
      timestamp: Date.now()
    });
  }, [wbSend]);

  const clearWhiteboard = useCallback(() => wbSend({ type: 'whiteboard-clear' }), [wbSend]);

  const sendChatMessage = useCallback((message, name) => {
    wbSend({
      type: 'chat-message',
      message,
      name: name || 'You',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });
  }, [wbSend]);

  const raiseHand = useCallback((raised) => wbSend({ type: 'hand-raise', raised }), [wbSend]);
  const sendTyping = useCallback((isTyping) => wbSend({ type: isTyping ? 'typing-start' : 'typing-stop' }), [wbSend]);

  const leaveSession = useCallback(() => {
    manualClose.current = true;
    const socket = whiteboardWsRef.current;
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
