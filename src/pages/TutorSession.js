// src/pages/TutorSession.js
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate, useLocation, useParams } from 'react-router-dom';
import * as pdfjsLib from 'pdfjs-dist';
import {
  Radio, BookOpen, Bell, BellOff, Hourglass, Headphones, Wifi, MessageCircle,
  Users, Timer, Pencil, MessageSquare, Hand, TriangleAlert, Settings, ArrowLeft,
  Volume2, VolumeX, Highlighter, Eraser, Undo2, Redo2, Trash2, Maximize2,
  Minimize2, Paperclip, FileText, ChevronLeft, ChevronRight, X, Smile, Send,
  GraduationCap, Presentation, LogOut, UserPlus, UserMinus, Loader2, MicOff
} from 'lucide-react';
import useWebRTC from '../hooks/useWebRTC';
import { supabase } from '../services/supabaseClient';
import './TutorSession.css';
import './TutorSessionSlides.css';

// ============================================
// ICON COLOURS (change these to restyle every icon at once)
// ============================================
const IC = {
  red: '#f87171',
  amber: '#fbbf24',
  green: '#34d399',
  blue: '#60a5fa',
  violet: '#a78bfa',
  pink: '#f472b6',
  cyan: '#22d3ee',
  slate: '#94a3b8',
  white: '#ffffff'
};

// ============================================
// SLIDE SHARING CONFIG
// ============================================
// Use CDN to avoid Webpack "fake worker" issues.
// NOTE: pdfjs-dist v4+ ships the worker as .mjs. If your version is v4 or newer,
// change "pdf.worker.min.js" below to "pdf.worker.min.mjs".
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;

const SLIDES_BUCKET = 'session-slides';
const MAX_PDF_MB = 25;
const PDF_RENDER_WIDTH = 1600; // px the page is drawn at; CSS scales it to the stage

// One shared AudioContext. Creating a new one for every beep (the old way)
// leaks contexts; browsers cap how many can exist and every sound then fails
// silently. The waiting-room beep alone made two per beep, every 3 seconds.
let sharedAudioCtx = null;
const getAudioCtx = () => {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') sharedAudioCtx = new Ctx();
    if (sharedAudioCtx.state === 'suspended') sharedAudioCtx.resume();
    return sharedAudioCtx;
  } catch (e) { return null; }
};

// Browsers only allow audio after a user gesture: unlock on the first one.
['pointerdown', 'keydown', 'touchstart'].forEach((evt) =>
  window.addEventListener(evt, () => { getAudioCtx(); }, { once: true, passive: true })
);

// Short sine tone with a soft fade. `delay` is in seconds.
const playTone = ({ freq, volume, duration, delay = 0, attack = 0.01 }) => {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    osc.connect(gain);
    gain.connect(ctx.destination);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  } catch (e) {}
};

const SoundGenerator = {
  generateTypingSound: () => playTone({ freq: 800, volume: 0.08, duration: 0.04 }),
  generateMessageSound: () => playTone({ freq: 523, volume: 0.12, duration: 0.15 }),
  generateRaiseHandSound: () => playTone({ freq: 880, volume: 0.15, duration: 0.3 }),
  playWaitingBeep: () => {
    playTone({ freq: 587.33, volume: 0.05, duration: 0.26, attack: 0.06 }); // D5
    playTone({ freq: 783.99, volume: 0.035, duration: 0.2, delay: 0.18, attack: 0.05 }); // G5
  }
};

// Chat emoji picker contents stay as real emojis: they are message content.
const EMOJIS = ['😀','😁','😂','🤣','😃','😄','😅','😆','😉','😊','😋','😎','😍','🥰','😘','😗','😙','😚','🙂','🤗','🤩','🤔','🤨','😐','😑','😶','🙄','😏','😣','😥','😮','🤐','😯','😪','😫','😴','😌','😛','😜','😝','🤤','😒','😓','😔','😕','🙃','🤑','😲','☹️','🙁','😖','😞','😟','😤','😢','😭','😦','😧','😨','😩','🤯','😬','😰','😱','🥵','🥶','😳','🤪','😵','😡','😠','🤬','👍','👎','👊','✊','🤛','🤜','👏','🙌','👐','🤲','🤝','🙏','✌️','🤟','🤘','👌','🤌','🤞','🖕','🖐️','✋','👋','🤙','💪','🦾','🖖','👆','👇','👉','👈','🙋','🙇','💁','🙅','🙆','🙎','🙍','❤️','🧡','💛','💚','💙','💜','🖤','🤍','🤎','💔','❤️‍🔥','❤️‍🩹','💕','💞','💓','💗','💖','💘','💝','💟','📚','📖','📕','📗','📘','📙','📓','📒','📃','📜','📄','📰','📑','🔖','🏷️','💰','💵','💴','💶','💷','🪙','💳','🧾','💎','⚖️','🪝','🔧','🔩','⚙️','🗜️','⚗️','🧪','🧫','🧬','🔬','🔭','📡','💉','🩸','💊','🩹','🩺','🧴','🧵','🧶','🪡','🧥','🥼','🦺','👔','👕','👖','🧣','🧤','🧦','👗','👘','🥻','🩱','🩲','🩳','👙','👚','👛','👜','👝','🎒','👞','👟','🥾','🥿','👠','👡','🩰','👢','👑','👒','🎩','🎓','🧢','⛑️','📿','💄','💍'];

// ============================================
// PROFESSIONAL WAITING ROOM (Zoom/Meet style)
// ============================================
const WaitingForTutor = ({ onLeave, tutorName, sessionTopic }) => {
  const [dotCount, setDotCount] = useState(1);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const beepIntervalRef = useRef(null);
  const dotIntervalRef = useRef(null);
  const timerIntervalRef = useRef(null);

  useEffect(() => {
    dotIntervalRef.current = setInterval(() => {
      setDotCount(prev => (prev % 3) + 1);
    }, 500);
    return () => clearInterval(dotIntervalRef.current);
  }, []);

  useEffect(() => {
    timerIntervalRef.current = setInterval(() => {
      setElapsedSeconds(prev => prev + 1);
    }, 1000);
    return () => clearInterval(timerIntervalRef.current);
  }, []);

  useEffect(() => {
    if (isMuted) return;

    const initialDelay = setTimeout(() => {
      SoundGenerator.playWaitingBeep();
    }, 1000);

    beepIntervalRef.current = setInterval(() => {
      SoundGenerator.playWaitingBeep();
    }, 3000);

    return () => {
      clearTimeout(initialDelay);
      clearInterval(beepIntervalRef.current);
    };
  }, [isMuted]);

  const formatElapsed = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  return (
    <div className="waiting-room">
      <div className="waiting-bg">
        <div className="waiting-orb orb-a"></div>
        <div className="waiting-orb orb-b"></div>
        <div className="waiting-orb orb-c"></div>
      </div>

      <div className="waiting-card">
        <div className="waiting-topbar">
          <div className="waiting-session-info">
            <span className="waiting-live-badge">
              <span className="live-dot"></span>
              Live Session
            </span>
            {sessionTopic && (
              <span className="waiting-topic">
                <BookOpen size={14} color={IC.cyan} className="ic-inline" />
                {sessionTopic}
              </span>
            )}
          </div>
          <button
            className={`waiting-mute-btn ${isMuted ? 'muted' : ''}`}
            onClick={() => setIsMuted(!isMuted)}
            title={isMuted ? 'Unmute waiting sound' : 'Mute waiting sound'}
          >
            {isMuted ? <BellOff size={18} color={IC.red} /> : <Bell size={18} color={IC.amber} />}
          </button>
        </div>

        <div className="waiting-main">
          <div className="waiting-avatar-container">
            <div className="waiting-ring ring-1"></div>
            <div className="waiting-ring ring-2"></div>
            <div className="waiting-ring ring-3"></div>
            <div className="waiting-avatar">
              <Hourglass className="waiting-avatar-emoji" size={44} color={IC.white} />
            </div>
            <div className="waiting-pulse-dot"></div>
          </div>

          <h1 className="waiting-title">
            Waiting for tutor{'.'.repeat(dotCount)}
          </h1>

          {tutorName && (
            <p className="waiting-tutor-name">
              <span className="tutor-name-label">Tutor:</span>
              <strong>{tutorName}</strong>
            </p>
          )}

          <p className="waiting-description">
            Your tutor will join the session shortly.
            <br />
            Please stay connected — you'll be notified the moment they arrive.
          </p>

          <div className="waiting-status-pill">
            <span className="status-pulse"></span>
            <span>Connecting to session</span>
            <span className="waiting-timer">{formatElapsed(elapsedSeconds)}</span>
          </div>

          <div className="waiting-tips">
            <div className="waiting-tip">
              <Headphones size={16} color={IC.cyan} className="tip-icon" />
              <span>Check your audio is on</span>
            </div>
            <div className="waiting-tip">
              <Wifi size={16} color={IC.green} className="tip-icon" />
              <span>Keep this tab open</span>
            </div>
            <div className="waiting-tip">
              <MessageCircle size={16} color={IC.violet} className="tip-icon" />
              <span>Chat will be available once they join</span>
            </div>
          </div>
        </div>

        <div className="waiting-footer">
          <button className="waiting-leave-btn" onClick={onLeave}>
            Leave Waiting Room
          </button>
          <p className="waiting-footer-note">
            You won't be charged until the session starts
          </p>
        </div>
      </div>
    </div>
  );
};

// ============================================
// DRAWING HELPERS
// ============================================
const STROKE_BASE_WIDTH = 900;

const paintStroke = (ctx, stroke, cw, ch) => {
  if (!stroke || !stroke.points || stroke.points.length === 0) return;

  const scale = cw / STROKE_BASE_WIDTH;
  const tool = stroke.tool || 'pen';
  let lineWidth = (stroke.width || 3) * scale;
  let alpha = 1;
  let composite = 'source-over';

  if (tool === 'eraser') { composite = 'destination-out'; lineWidth *= 5; }
  if (tool === 'highlighter') { alpha = 0.35; lineWidth *= 5; }

  ctx.save();
  ctx.globalCompositeOperation = composite;
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = stroke.color || '#1a1a2e';
  ctx.fillStyle = stroke.color || '#1a1a2e';
  ctx.lineWidth = lineWidth;
  ctx.lineCap = tool === 'highlighter' ? 'butt' : 'round';
  ctx.lineJoin = 'round';

  const pts = stroke.points;
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x * cw, pts[0].y * ch, lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(pts[0].x * cw, pts[0].y * ch);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x * cw, pts[i].y * ch);
    ctx.stroke();
  }
  ctx.restore();
};

const TutorSession = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { sessionId: routeSessionId } = useParams();
  const tutor = location.state?.tutor;
  const sessionId = routeSessionId || location.state?.sessionId || `session-${Date.now()}`;

  const [userRole, setUserRole] = useState('student');
  const [userId, setUserId] = useState(null);
  const [userName, setUserName] = useState('You');
  const [isTutorUser, setIsTutorUser] = useState(false);
  const [roleLoaded, setRoleLoaded] = useState(false);

  // ============================================
  // ROLE DETECTION
  // ============================================
  useEffect(() => {
    const checkRole = async () => {
      let token = localStorage.getItem('accessToken');
      if (!token) {
        setUserRole('student'); setUserId(`user-${Date.now()}`);
        setUserName('You'); setIsTutorUser(false); setRoleLoaded(true);
        return;
      }
      try {
        const API_URL = process.env.REACT_APP_API_URL || 'https://eduspantech-backend.onrender.com/api';
        let response = await fetch(`${API_URL}/auth/me`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });

        if (response.status === 401) {
          const refreshToken = localStorage.getItem('refreshToken');
          if (refreshToken) {
            const refreshRes = await fetch(`${API_URL}/auth/refresh`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ refreshToken })
            });
            if (refreshRes.ok) {
              const refreshData = await refreshRes.json();
              localStorage.setItem('accessToken', refreshData.accessToken);
              token = refreshData.accessToken;
              response = await fetch(`${API_URL}/auth/me`, {
                headers: { 'Authorization': `Bearer ${token}` }
              });
            }
          }
        }

        if (response.ok) {
          const data = await response.json();
          const user = data.user || data;
          const isTutor = user.is_tutor === true || user.role === 'tutor';
          const id = user.id || user.userId || `user-${Date.now()}`;
          const name = user.name || user.fullName || 'You';
          setUserRole(isTutor ? 'tutor' : 'student');
          setUserId(id); setUserName(name);
          setIsTutorUser(isTutor); setRoleLoaded(true);
        } else { throw new Error('Backend rejected token'); }
      } catch (error) {
        try {
          const { data: { session } } = await supabase.auth.getSession();
          if (session?.user) {
            const { data: profile } = await supabase.from('users').select('*').eq('id', session.user.id).single();
            if (profile) {
              const isTutor = profile.is_tutor === true || profile.role === 'tutor';
              setUserRole(isTutor ? 'tutor' : 'student');
              setUserId(profile.id); setUserName(profile.name || 'You');
              setIsTutorUser(isTutor);
            }
          }
        } catch (supaErr) {}
        setRoleLoaded(true);
      }
    };
    checkRole();
  }, []);

  // ============================================
  // WEBRTC
  // ============================================
  const {
    isConnected, participants, error: webrtcError, isAudioEnabled, connectionStatus,
    tutorJoined, audioBlocked, enableAudio, toggleAudio, leaveSession: leaveWebRTCSession,
    broadcastWhiteboardUpdate, clearWhiteboard: clearWhiteboardRemote
  } = useWebRTC(
    roleLoaded ? sessionId : null,
    roleLoaded ? userRole : 'student',
    roleLoaded ? userId : null
  );

  const [showWaitingScreen, setShowWaitingScreen] = useState(false);
  const [sessionReady, setSessionReady] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [activePopup, setActivePopup] = useState(null);

  const prevParticipantsRef = useRef([]);

  useEffect(() => {
    if (!roleLoaded) return;
    if (userRole === 'tutor') { setShowWaitingScreen(false); setSessionReady(true); return; }
    if (userRole === 'student') {
      const hasTutor = participants.some(p => p.role === 'tutor');
      if (hasTutor || tutorJoined) { setShowWaitingScreen(false); setSessionReady(true); }
      else { setShowWaitingScreen(true); setSessionReady(false); }
    }
  }, [roleLoaded, userRole, participants, tutorJoined]);

  // ============================================
  // TRIGGER WEBRTC OFFER (Only Tutor initiates)
  // ============================================
  useEffect(() => {
    if (!isConnected || !roleLoaded) return;
    if (userRole !== 'tutor') return;

    const target = participants.find(p => p.role !== userRole);
    if (!target) return;
    window.dispatchEvent(new CustomEvent('request-offer', {
      detail: { targetUserId: target.userId }
    }));
  }, [isConnected, roleLoaded, participants, userRole]);

  // ============================================
  // JOIN / LEAVE POPUPS & SYSTEM MESSAGES
  // ============================================
  useEffect(() => {
    if (!sessionReady || !userId) return;

    const currentIds = participants.map(p => p.userId);
    const prevIds = prevParticipantsRef.current.map(p => p.userId);

    participants.forEach(p => {
      if (!prevIds.includes(p.userId) && p.userId !== userId) {
        setActivePopup({ type: 'join', name: p.name || 'A participant' });
        setTimeout(() => setActivePopup(null), 4000);

        supabase.from('messages').insert([{
          session_id: sessionId,
          sender_id: 'system',
          sender_name: 'System',
          sender_role: 'system',
          message: `${p.name || 'A participant'} joined the session`,
          type: 'system'
        }]);
      }
    });

    prevParticipantsRef.current.forEach(p => {
      if (!currentIds.includes(p.userId) && p.userId !== userId) {
        setActivePopup({ type: 'leave', name: p.name || 'A participant' });
        setTimeout(() => setActivePopup(null), 4000);

        supabase.from('messages').insert([{
          session_id: sessionId,
          sender_id: 'system',
          sender_name: 'System',
          sender_role: 'system',
          message: `${p.name || 'A participant'} left the session`,
          type: 'system'
        }]);
      }
    });

    prevParticipantsRef.current = participants;
  }, [participants, sessionId, userId, sessionReady]);

  // ============================================
  // WHITEBOARD STATE
  // ============================================
  const [currentTool, setCurrentTool] = useState('pen');
  const [selectedColor, setSelectedColor] = useState('#1a1a2e');
  const [strokeWidth, setStrokeWidth] = useState(3);

  // ============================================
  // SLIDE SHARING STATE
  // ============================================
  const [sharedDoc, setSharedDoc] = useState(null);      // { url, name, numPages }
  const [currentPage, setCurrentPage] = useState(1);
  const [pdfDoc, setPdfDoc] = useState(null);
  const [pageAspect, setPageAspect] = useState(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [shareError, setShareError] = useState('');
  const [wrapSize, setWrapSize] = useState({ w: 0, h: 0 });
  const [containerH, setContainerH] = useState(null);

  // ============================================
  // CHAT & UI
  // ============================================
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [typingUsers, setTypingUsers] = useState([]);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [isHandRaised, setIsHandRaised] = useState(false);
  const [handRaiseNotification, setHandRaiseNotification] = useState(null);
  const [showChat, setShowChat] = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
  const [timeElapsed, setTimeElapsed] = useState(0);
  const [showSettings, setShowSettings] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [sessionEnded, setSessionEnded] = useState(false);
  const [sessionStats, setSessionStats] = useState({ whiteboardActions: 0, messagesSent: 0, handRaises: 0, startTime: Date.now() });

  const canvasRef = useRef(null);
  const ctxRef = useRef(null);
  const wrapperRef = useRef(null);
  const pdfCanvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const renderTaskRef = useRef(null);
  const messagesEndRef = useRef(null);
  const chatInputRef = useRef(null);
  const emojiPickerRef = useRef(null);
  const timerRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const channelRef = useRef(null);
  const containerRef = useRef(null);

  // drawing state lives in refs (fast, no stale closures)
  const drawingDataRef = useRef([]);            // strokes of the page being shown
  const pageStrokesRef = useRef({});            // tutor: strokes saved per page
  const redoRef = useRef([]);
  const isDrawingRef = useRef(false);
  const lastBroadcastRef = useRef(0);
  const sharedDocRef = useRef(null);
  const currentPageRef = useRef(1);
  const broadcastWBRef = useRef(broadcastWhiteboardUpdate);

  useEffect(() => { sharedDocRef.current = sharedDoc; }, [sharedDoc]);
  useEffect(() => { currentPageRef.current = currentPage; }, [currentPage]);
  useEffect(() => { broadcastWBRef.current = broadcastWhiteboardUpdate; });

  const getSenderColor = (name) => {
    const colors = ['#ef4444', '#10b981', '#3b82f6', '#f59e0b', '#8b5cf6', '#ec4899'];
    const hash = (name || '').split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
    return colors[Math.abs(hash) % colors.length];
  };

  // ============================================
  // CANVAS: paint + size
  // ============================================
  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = ctxRef.current;
    if (!canvas || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const cw = canvas.width / dpr;
    const ch = canvas.height / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    drawingDataRef.current.forEach(stroke => paintStroke(ctx, stroke, cw, ch));
  }, []);

  const setStrokes = useCallback((next) => {
    drawingDataRef.current = Array.isArray(next) ? next : [];
    redraw();
  }, [redraw]);

  // keep the drawing canvas sharp and in step with the stage size
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const stage = canvas.parentElement;

    // The drawing layer must be see-through or it hides the PDF underneath.
    // An inline !important wins over any global "canvas { background }" rule.
    canvas.style.setProperty('background', 'transparent', 'important');

    const apply = () => {
      const r = stage.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      ctxRef.current = canvas.getContext('2d');
      redraw();
    };

    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [sessionReady, redraw]);

  // size of the area the stage has to fit in
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return undefined;
    const measure = () => setWrapSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [sessionReady, isFullscreen]);

  // With a PDF: a page-shaped stage that fits the area. Without: fill it.
  const stage = useMemo(() => {
    if (!sharedDoc || !pageAspect || !wrapSize.w || !wrapSize.h) {
      return { fit: false, w: '100%', h: '100%' };
    }
    const pad = 10;
    const availW = Math.max(wrapSize.w - pad * 2, 50);
    const availH = Math.max(wrapSize.h - pad * 2, 50);
    const w = Math.floor(Math.min(availW, availH * pageAspect));
    return { fit: true, w, h: Math.floor(w / pageAspect) };
  }, [sharedDoc, pageAspect, wrapSize]);

  // ============================================
  // PDF: load document via Uint8Array
  // ============================================
  useEffect(() => {
    if (!sharedDoc?.url) {
      setPdfDoc(null);
      setPageAspect(null);
      setPdfLoading(false);
      return undefined;
    }

    let cancelled = false;
    setPdfDoc(null);
    setPageAspect(null);
    setPdfLoading(true);
    setShareError('');

    const loadPdf = async () => {
      try {
        const response = await fetch(sharedDoc.url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const arrayBuffer = await response.arrayBuffer();
        if (cancelled) return;

        const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
        const doc = await loadingTask.promise;
        if (cancelled) { doc.destroy(); return; }

        // Read page 1's shape NOW so the stage can size itself.
        // This is what breaks the deadlock: the render effect needs
        // stagePixelWidth, which needs pageAspect, which used to be
        // set only inside the render effect.
        const firstPage = await doc.getPage(1);
        const vp = firstPage.getViewport({ scale: 1 });
        if (cancelled) { doc.destroy(); return; }

        setPageAspect(vp.width / vp.height);
        setPdfDoc(doc);
      } catch (err) {
        if (cancelled) return;
        console.error('PDF load error:', err);
        setPdfLoading(false);
        setShareError(`Failed to load PDF: ${err.message || 'Unknown error'}`);
      }
    };

    loadPdf();

    return () => {
      cancelled = true;
    };
  }, [sharedDoc?.url]);


  // ============================================
  // PDF: render current page
  // ============================================
  useEffect(() => {
    if (!pdfDoc || !pdfCanvasRef.current) return undefined;

    let cancelled = false;

    const renderPage = async () => {
      try {
        const pageNum = Math.min(Math.max(currentPage, 1), pdfDoc.numPages);
        const page = await pdfDoc.getPage(pageNum);
        if (cancelled) return;

        const base = page.getViewport({ scale: 1 });
        setPageAspect(base.width / base.height);

        // Draw at a FIXED resolution. The canvas is stretched to the stage by
        // CSS, so resizing the window or sidebar never triggers a re-render
        // (re-renders racing each other is what left the slide blank on PC).
        const viewport = page.getViewport({ scale: PDF_RENDER_WIDTH / base.width });

        // Cancel the previous render AND wait until it has really stopped.
        const prev = renderTaskRef.current;
        if (prev) {
          try { prev.cancel(); } catch (e) {}
          try { await prev.promise; } catch (e) {}
          if (cancelled) return;
        }

        const canvas = pdfCanvasRef.current;
        if (!canvas) return;

        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);

        const renderTask = page.render({
          canvas,
          canvasContext: canvas.getContext('2d'),
          viewport
        });
        renderTaskRef.current = renderTask;

        await renderTask.promise;
        console.log('PDF page rendered', { pageNum, w: canvas.width, h: canvas.height });
        if (!cancelled) setPdfLoading(false);
      } catch (err) {
        if (err?.name === 'RenderingCancelledException') return;
        console.error('PDF render error:', err);
        if (!cancelled) {
          setPdfLoading(false);
          setShareError(`Could not draw the slide: ${err?.message || err}`);
        }
      }
    };

    renderPage();

    return () => { cancelled = true; };
  }, [pdfDoc, currentPage]);

  // ============================================
  // DRAWING (tutor only, pointer events = mouse + touch + stylus)
  // ============================================
  const getPoint = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height))
    };
  };

  const startDrawing = (e) => {
    if (userRole !== 'tutor' || !canvasRef.current) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {}

    isDrawingRef.current = true;
    redoRef.current = [];
    drawingDataRef.current = [
      ...drawingDataRef.current,
      { tool: currentTool, color: selectedColor, width: strokeWidth, points: [getPoint(e)] }
    ];
    redraw();
    setSessionStats(prev => ({ ...prev, whiteboardActions: prev.whiteboardActions + 1 }));
  };

  const draw = (e) => {
    if (!isDrawingRef.current || userRole !== 'tutor') return;
    e.preventDefault();
    const strokes = drawingDataRef.current;
    const last = strokes[strokes.length - 1];
    if (!last) return;
    last.points.push(getPoint(e));
    redraw();

    // live feel: students see the stroke as it is written
    const now = Date.now();
    if (now - lastBroadcastRef.current > 120) {
      lastBroadcastRef.current = now;
      broadcastWBRef.current('draw', drawingDataRef.current);
    }
  };

  const stopDrawing = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    if (userRole === 'tutor') {
      pageStrokesRef.current[currentPageRef.current] = drawingDataRef.current;
      broadcastWBRef.current('draw', drawingDataRef.current);
    }
  };

  const clearWhiteboard = () => {
    if (userRole !== 'tutor') return;
    redoRef.current = [];
    setStrokes([]);
    pageStrokesRef.current[currentPageRef.current] = [];
    clearWhiteboardRemote();
  };

  const undo = () => {
    if (userRole !== 'tutor') return;
    const strokes = drawingDataRef.current;
    if (!strokes.length) return;
    redoRef.current.push(strokes[strokes.length - 1]);
    const next = strokes.slice(0, -1);
    setStrokes(next);
    pageStrokesRef.current[currentPageRef.current] = next;
    broadcastWBRef.current('draw', next);
  };

  const redo = () => {
    if (userRole !== 'tutor' || !redoRef.current.length) return;
    const stroke = redoRef.current.pop();
    const next = [...drawingDataRef.current, stroke];
    setStrokes(next);
    pageStrokesRef.current[currentPageRef.current] = next;
    broadcastWBRef.current('draw', next);
  };

  // ============================================
  // WHITEBOARD MESSAGE HANDLERS (from WebRTC hook)
  // ============================================
  useEffect(() => {
    const handleWhiteboardUpdate = (event) => {
      const { action, data } = event.detail || {};
      if (Array.isArray(data)) setStrokes(data);
      else if (action === 'clear') setStrokes([]);
    };
    const handleWhiteboardSync = (event) => {
      const { data } = event.detail || {};
      if (Array.isArray(data)) setStrokes(data);
    };
    const handleClearWhiteboard = () => setStrokes([]);
    window.addEventListener('whiteboard-update', handleWhiteboardUpdate);
    window.addEventListener('whiteboard-sync', handleWhiteboardSync);
    window.addEventListener('clear-whiteboard', handleClearWhiteboard);
    return () => {
      window.removeEventListener('whiteboard-update', handleWhiteboardUpdate);
      window.removeEventListener('whiteboard-sync', handleWhiteboardSync);
      window.removeEventListener('clear-whiteboard', handleClearWhiteboard);
    };
  }, [setStrokes]);

  // ============================================
  // SLIDE SHARING: tutor actions
  // ============================================
  const sendSlideState = useCallback((doc, page) => {
    if (!channelRef.current || !doc) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'slide_state',
      payload: { url: doc.url, name: doc.name, numPages: doc.numPages, page, senderId: userId }
    });
  }, [userId]);

  const handleFilePicked = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || userRole !== 'tutor') return;

    setShareError('');

    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setShareError('Please choose a PDF file.');
      return;
    }
    if (file.size > MAX_PDF_MB * 1024 * 1024) {
      setShareError(`That file is too big. The limit is ${MAX_PDF_MB} MB.`);
      return;
    }

    setUploading(true);
    try {
      // 1. make sure it really is a readable PDF and count the pages
      const bytes = new Uint8Array(await file.arrayBuffer());
      const probe = await pdfjsLib.getDocument({ data: bytes }).promise;
      const numPages = probe.numPages;
      probe.destroy();

      // 2. upload via OUR BACKEND (service role bypasses Supabase RLS)
      const API_URL = process.env.REACT_APP_API_URL || 'https://eduspantech-backend.onrender.com/api';
      const formData = new FormData();
      formData.append('file', file);
      formData.append('sessionId', sessionId);

      const uploadRes = await fetch(`${API_URL}/upload/session-slides`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${localStorage.getItem('accessToken') || ''}` },
        body: formData
      });

      if (!uploadRes.ok) {
        const errData = await uploadRes.json().catch(() => ({}));
        throw new Error(errData.error || `Upload failed (${uploadRes.status})`);
      }

      const { url } = await uploadRes.json();
      if (!url) throw new Error('Backend did not return a file URL');

      // 3. start from a clean page 1 and tell the students
      pageStrokesRef.current = {};
      redoRef.current = [];
      setStrokes([]);
      clearWhiteboardRemote();

      const doc = { url, name: file.name, numPages };
      setSharedDoc(doc);
      setCurrentPage(1);
      currentPageRef.current = 1;
      sendSlideState(doc, 1);

      supabase.from('messages').insert([{
        session_id: sessionId,
        sender_id: 'system',
        sender_name: 'System',
        sender_role: 'system',
        message: `${userName} shared "${file.name}"`,
        type: 'system'
      }]);
    } catch (err) {
      console.error('Share file error:', err);
      setShareError(err?.message || 'Could not share that file. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const goToPage = useCallback((n) => {
    const doc = sharedDocRef.current;
    if (userRole !== 'tutor' || !doc) return;
    if (n < 1 || n > doc.numPages || n === currentPageRef.current) return;

    // keep what was written on the page we are leaving
    pageStrokesRef.current[currentPageRef.current] = drawingDataRef.current;

    const strokes = pageStrokesRef.current[n] || [];
    redoRef.current = [];
    setStrokes(strokes);
    setCurrentPage(n);
    currentPageRef.current = n;

    channelRef.current?.send({ type: 'broadcast', event: 'slide_page', payload: { page: n } });
    broadcastWBRef.current('draw', strokes);
  }, [userRole, setStrokes]);

  const stopSharing = useCallback(() => {
    if (userRole !== 'tutor') return;
    channelRef.current?.send({ type: 'broadcast', event: 'slide_stop', payload: {} });
    pageStrokesRef.current = {};
    redoRef.current = [];
    setStrokes([]);
    clearWhiteboardRemote();
    setSharedDoc(null);
    setCurrentPage(1);
    currentPageRef.current = 1;
  }, [userRole, setStrokes, clearWhiteboardRemote]);

  // Left / Right arrows change slides (tutor, when not typing in chat)
  useEffect(() => {
    if (userRole !== 'tutor' || !sharedDoc) return undefined;
    const onKey = (e) => {
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') goToPage(currentPageRef.current + 1);
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') goToPage(currentPageRef.current - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [userRole, sharedDoc, goToPage]);

  // when a new person joins, the tutor re-sends the slide + what is written on it
  useEffect(() => {
    if (userRole !== 'tutor' || !sharedDocRef.current) return;
    sendSlideState(sharedDocRef.current, currentPageRef.current);
    broadcastWBRef.current('draw', drawingDataRef.current);
  }, [participants.length, userRole, sendSlideState]);

  // ============================================
  // CHAT + SLIDE MESSAGES (SUPABASE REALTIME)
  // ============================================
  useEffect(() => {
    if (!sessionId || !userId) return undefined;

    const fetchMessages = async () => {
      const { data } = await supabase
        .from('messages')
        .select('*')
        .eq('session_id', sessionId)
        .order('created_at', { ascending: true });
      if (data) setMessages(data);
    };
    fetchMessages();

    const channel = supabase.channel(`chat-${sessionId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `session_id=eq.${sessionId}` }, (payload) => {
        const newMsg = payload.new;
        setMessages(prev => {
          if (prev.find(m => m.id === newMsg.id)) return prev;
          return [...prev, newMsg];
        });
        if (newMsg.sender_id !== userId && newMsg.type !== 'system') {
          SoundGenerator.generateMessageSound();
        }
        if (newMsg.type === 'raise_hand' && userRole === 'tutor') {
          SoundGenerator.generateRaiseHandSound();
          setHandRaiseNotification(`${newMsg.sender_name} raised their hand!`);
          setTimeout(() => setHandRaiseNotification(null), 5000);
        }
      })
      .on('broadcast', { event: 'typing' }, (payload) => {
        if (payload.payload.userId !== userId) {
          setTypingUsers([payload.payload.name]);
        }
      })
      .on('broadcast', { event: 'stopped_typing' }, (payload) => {
        if (payload.payload.userId !== userId) {
          setTypingUsers([]);
        }
      })
      // ---- slide sharing ----
      .on('broadcast', { event: 'slide_state' }, ({ payload }) => {
        if (!payload || payload.senderId === userId) return;
        setSharedDoc(prev => {
          if (prev?.url === payload.url) return { ...prev, numPages: payload.numPages };
          drawingDataRef.current = [];
          return { url: payload.url, name: payload.name, numPages: payload.numPages };
        });
        setCurrentPage(payload.page || 1);
        currentPageRef.current = payload.page || 1;
      })
      .on('broadcast', { event: 'slide_page' }, ({ payload }) => {
        if (userRole === 'tutor' || !payload) return;
        drawingDataRef.current = [];   // clear old page ink right away
        redraw();
        setCurrentPage(payload.page || 1);
        currentPageRef.current = payload.page || 1;
      })
      .on('broadcast', { event: 'slide_stop' }, () => {
        if (userRole === 'tutor') return;
        drawingDataRef.current = [];
        redraw();
        setSharedDoc(null);
        setCurrentPage(1);
      })
      .on('broadcast', { event: 'slides_request' }, () => {
        // a student just arrived and asks what is being shown
        if (userRole !== 'tutor' || !sharedDocRef.current) return;
        sendSlideState(sharedDocRef.current, currentPageRef.current);
        broadcastWBRef.current('draw', drawingDataRef.current);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED' && userRole !== 'tutor') {
          channel.send({ type: 'broadcast', event: 'slides_request', payload: { userId } });
        }
      });

    channelRef.current = channel;

    return () => supabase.removeChannel(channel);
  }, [sessionId, userId, userRole, redraw, sendSlideState]);

  // ============================================
  // TIMERS, EFFECTS
  // ============================================
  useEffect(() => {
    timerRef.current = setInterval(() => setTimeElapsed(prev => prev + 1), 1000);
    return () => clearInterval(timerRef.current);
  }, []);

  useEffect(() => {
    const chatBox = document.querySelector('.chat-messages');
    if (chatBox) {
      chatBox.scrollTop = chatBox.scrollHeight;
    }
  }, [messages, typingUsers]);

  useEffect(() => { chatInputRef.current?.focus(); }, []);
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (emojiPickerRef.current && !emojiPickerRef.current.contains(event.target)) setShowEmojiPicker(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);
  useEffect(() => { if (!isMobile) setShowChat(false); }, [isMobile]);

  // The site navbar sits above this page, so "100vh" is taller than the space
  // that is really left and the bottom of the stage got cut off. Measure it.
  useEffect(() => {
    const fit = () => {
      const el = containerRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      setContainerH(Math.max(420, Math.floor(window.innerHeight - top)));
    };
    fit();
    const t = setTimeout(fit, 300); // again once the navbar has settled
    window.addEventListener('resize', fit);
    return () => {
      clearTimeout(t);
      window.removeEventListener('resize', fit);
    };
  }, [roleLoaded, sessionReady, showWaitingScreen]);

  useEffect(() => {
    if (!shareError) return undefined;
    const t = setTimeout(() => setShareError(''), 6000);
    return () => clearTimeout(t);
  }, [shareError]);

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60); const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const renderTutorAvatar = (tutorData) => {
    if (!tutorData) return <div className="tutor-avatar-default" style={{ width: '100%', height: '100%', borderRadius: '50%', background: '#4f46e5', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '18px', fontWeight: 'bold' }}>T</div>;
    const photoUrl = tutorData.avatar || tutorData.profileImage;
    if (photoUrl && typeof photoUrl === 'string') {
      return <img src={photoUrl} alt={tutorData.name || 'Tutor'} className="tutor-avatar-img" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} onError={(e) => { e.target.style.display = 'none'; }} />;
    }
    const name = tutorData.name || 'Tutor';
    const initials = name.split(' ').map(w => (w && w[0]) || '').join('').toUpperCase().slice(0, 2);
    const colors = ['#1a73e8', '#e91e63', '#ff6f00', '#7b1fa2', '#0d47a1', '#00695c', '#bf360c', '#4a148c', '#1a237e', '#880e4f', '#004d40'];
    const hash = name.split('').reduce((acc, char) => acc + (char.charCodeAt(0) || 0), 0);
    const color = colors[Math.abs(hash) % colors.length] || '#4f46e5';
    return <div className="tutor-avatar-default" style={{ width: '100%', height: '100%', borderRadius: '50%', background: color, color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '18px', fontWeight: 'bold', textTransform: 'uppercase' }}>{initials || 'T'}</div>;
  };

  const sendMessage = async (e) => {
    e?.preventDefault();
    if (!newMessage.trim()) return;

    const messageText = newMessage;
    setNewMessage('');
    setShowEmojiPicker(false);
    setSessionStats(prev => ({ ...prev, messagesSent: prev.messagesSent + 1 }));

    setTypingUsers([]);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    if (channelRef.current) {
      channelRef.current.send({
        type: 'broadcast',
        event: 'stopped_typing',
        payload: { userId: userId }
      });
    }

    await supabase.from('messages').insert([{
      session_id: sessionId,
      sender_id: userId,
      sender_name: userName || 'You',
      sender_role: userRole,
      message: messageText,
      type: 'text'
    }]);
  };

  const handleTyping = (e) => {
    setNewMessage(e.target.value);

    if (channelRef.current) {
      channelRef.current.send({
        type: 'broadcast',
        event: 'typing',
        payload: { name: userName || 'You', userId: userId }
      });
    }

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      if (channelRef.current) {
        channelRef.current.send({
          type: 'broadcast',
          event: 'stopped_typing',
          payload: { userId: userId }
        });
      }
    }, 1500);
  };

  const toggleRaiseHand = async () => {
    const newState = !isHandRaised;
    setIsHandRaised(newState);

    if (newState) {
      SoundGenerator.generateRaiseHandSound();
      setSessionStats(prev => ({ ...prev, handRaises: prev.handRaises + 1 }));

      await supabase.from('messages').insert([{
        session_id: sessionId,
        sender_id: userId,
        sender_name: userName || 'You',
        sender_role: userRole,
        message: `${userName} raised their hand!`,
        type: 'raise_hand'
      }]);
    }
  };

  const insertEmoji = (emoji) => { setNewMessage(prev => prev + emoji); setShowEmojiPicker(false); chatInputRef.current?.focus(); };

  const endSession = async () => {
    if (sessionEnded) return;
    const duration = Math.floor((Date.now() - sessionStats.startTime) / 1000);
    setSessionStats(prev => ({ ...prev, duration }));
    setSessionEnded(true);

    if (userRole === 'tutor' && sharedDocRef.current) {
      channelRef.current?.send({ type: 'broadcast', event: 'slide_stop', payload: {} });
    }

    leaveWebRTCSession();

    try {
      const token = localStorage.getItem('accessToken');
      if (sessionId && sessionId !== 'temp_session') {
        const API_URL = process.env.REACT_APP_API_URL || 'https://eduspantech-backend.onrender.com/api';
        await fetch(`${API_URL}/sessions/end`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ sessionId, duration })
        });
      }
    } catch (error) { console.error('Error ending session:', error); }

    if (userRole === 'tutor') {
      navigate('/tutor/dashboard');
    } else {
      navigate('/my-sessions');
    }
  };

  const handleLeaveWaitingRoom = () => { leaveWebRTCSession(); navigate('/my-sessions'); };

  if (!roleLoaded) return <div className="session-loading"><div className="loading-spinner"></div><p>Loading session...</p></div>;
  if (!tutor) {
    return (
      <div className="session-loading">
        <h2><Hourglass size={22} color={IC.amber} className="ic-inline" /> Loading session...</h2>
        <button onClick={() => navigate('/tutors')}>Back to Tutors</button>
      </div>
    );
  }
  if (showWaitingScreen && userRole === 'student') {
    return (
      <WaitingForTutor
        onLeave={handleLeaveWaitingRoom}
        tutorName={tutor?.name}
        sessionTopic={tutor?.topic || tutor?.subjects?.[0] || 'Tutoring Session'}
      />
    );
  }

  return (
    <div
      ref={containerRef}
      className="session-container dark"
      style={containerH ? { height: containerH } : undefined}
    >

      {activePopup && (
        <div className={`session-popup ${activePopup.type}`}>
          {activePopup.type === 'join'
            ? <UserPlus size={16} color={IC.green} className="ic-inline" />
            : <UserMinus size={16} color={IC.red} className="ic-inline" />}
          {activePopup.name} {activePopup.type === 'join' ? 'joined the session' : 'left the session'}
        </div>
      )}

      {handRaiseNotification && (
        <div className="hand-raise-popup">
          <Hand size={18} className="ic-inline" /> {handRaiseNotification}
        </div>
      )}

      {audioBlocked && (
        <button type="button" className="enable-audio-banner" onClick={enableAudio}>
          <Volume2 size={16} className="ic-inline" /> Tap here to turn on sound
        </button>
      )}

      <header className="session-header">
        <div className="session-header-left">
          <button className="btn-back" onClick={() => navigate('/tutors')}>
            <ArrowLeft size={16} className="ic-inline" /> Back
          </button>
          <div className="session-info">
            <h2>Session with {tutor.name}</h2>
            <div className="session-meta">
              <span className={`session-status ${isConnected ? 'connected' : 'disconnected'}`}>
                {isConnected
                  ? <><Radio size={14} color={IC.green} /> Live</>
                  : <><Loader2 size={14} color={IC.amber} className="spin" /> Connecting...</>}
              </span>
              <span className="session-timer"><Timer size={14} color={IC.cyan} /> {formatTime(timeElapsed)}</span>
              <span className="session-participants"><Users size={14} color={IC.blue} /> {participants.length}</span>
              <span className="session-stats">
                <Pencil size={14} color={IC.violet} /> {sessionStats.whiteboardActions}
                <span style={{ opacity: 0.4 }}>|</span>
                <MessageSquare size={14} color={IC.pink} /> {sessionStats.messagesSent}
              </span>
              {isHandRaised && <span className="hand-raised-badge"><Hand size={13} /> Hand Raised</span>}
              {webrtcError && <span className="error-badge"><TriangleAlert size={14} color={IC.amber} /> {webrtcError}</span>}
            </div>
          </div>
        </div>
        <div className="session-header-right">
          <span className="video-free-badge"><Headphones size={14} color={IC.cyan} /> Audio + Whiteboard</span>
          <span className="connection-quality" style={{ color: connectionStatus === 'connected' ? '#27ae60' : connectionStatus === 'connecting' ? '#f59e0b' : '#ef4444' }}>
            <span className="quality-dot" style={{ background: connectionStatus === 'connected' ? '#27ae60' : connectionStatus === 'connecting' ? '#f59e0b' : '#ef4444' }}></span>
            {connectionStatus === 'connected' ? 'Connected' : connectionStatus === 'connecting' ? 'Connecting...' : 'Disconnected'}
          </span>
          <button className="btn-settings" onClick={() => setShowSettings(true)} title="Settings">
            <Settings size={18} color={IC.slate} />
          </button>
          {isMobile && (
            <button className="mobile-chat-toggle" onClick={() => setShowChat(!showChat)} aria-label="Toggle chat">
              <MessageCircle size={18} color={IC.violet} /> <span className="chat-badge">{messages.length}</span>
            </button>
          )}
          <button className="btn-end" onClick={endSession} disabled={sessionEnded}>
            <LogOut size={14} className="ic-inline" /> End Session
          </button>
        </div>
      </header>

      <div className={`session-grid ${showChat ? 'chat-open' : ''} ${isFullscreen ? 'fullscreen-mode' : ''}`}>
        <div className="session-main" style={{ position: 'relative' }}>
          <div className="floating-tutor-card">
            <div className="tutor-avatar-small">{renderTutorAvatar(tutor)}<span className="tutor-status-dot-small"></span></div>
            <div className="tutor-card-info">
              <span className="tutor-card-name">{tutor.name}</span>
              <span className="tutor-card-role">
                {isTutorUser
                  ? <><Presentation size={11} color={IC.amber} className="ic-inline" />Tutor</>
                  : <><GraduationCap size={11} color={IC.green} className="ic-inline" />Student</>}
              </span>
            </div>
            <div className="tutor-card-controls">
              <button className={`tutor-control-btn ${isMuted ? 'muted' : ''}`} onClick={() => { setIsMuted(!isMuted); toggleAudio(); }} title="Mute Audio">
                {isMuted ? <VolumeX size={13} color={IC.red} /> : <Volume2 size={13} color={IC.green} />}
              </button>
              {!isTutorUser && (
                <button className={`tutor-control-btn ${isHandRaised ? 'raised' : ''}`} onClick={toggleRaiseHand} title="Raise Hand">
                  <Hand size={13} color={IC.amber} fill={isHandRaised ? IC.amber : 'none'} />
                </button>
              )}
            </div>
          </div>

          {!isFullscreen && (
            <div className="video-free-overlay">
              <span><Headphones size={14} color={IC.cyan} className="ic-inline" />Audio Only</span>
              <span className="video-free-sub">Real-time Voice + Whiteboard</span>
            </div>
          )}

          <div className="whiteboard-area" style={{ height: '100%' }}>
            <div className="whiteboard-header">
              <h4>
                <Pencil size={15} color={IC.violet} className="ic-inline" /> Interactive Whiteboard{' '}
                {!isTutorUser && <span style={{ fontSize: '11px', color: IC.red }}>(View Only)</span>}
              </h4>

              {/* ===== Slide sharing controls ===== */}
              <div className="slide-share-bar">
                {isTutorUser && (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/pdf,.pdf"
                      onChange={handleFilePicked}
                      style={{ display: 'none' }}
                    />
                    <button
                      type="button"
                      className="slide-btn primary"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploading}
                      title="Upload a PDF and share it with everyone in the session"
                    >
                      {uploading
                        ? <><Loader2 size={15} className="spin ic-inline" /> Uploading…</>
                        : <><Paperclip size={15} className="ic-inline" /> Upload and Share file</>}
                    </button>
                  </>
                )}

                {sharedDoc && (
                  <>
                    <span className="slide-chip" title={sharedDoc.name}>
                      <FileText size={14} color={IC.blue} className="ic-inline" /> {sharedDoc.name}
                    </span>
                    {isTutorUser && (
                      <button type="button" className="slide-btn" onClick={stopSharing}>
                        Stop sharing
                      </button>
                    )}
                  </>
                )}
              </div>

              <div className="whiteboard-tools">
                {isTutorUser ? (
                  <>
                    <button className={`tool-btn ${currentTool === 'pen' ? 'active' : ''}`} onClick={() => setCurrentTool('pen')} title="Pen">
                      <Pencil size={16} color={currentTool === 'pen' ? IC.white : IC.violet} />
                    </button>
                    <button className={`tool-btn ${currentTool === 'highlighter' ? 'active' : ''}`} onClick={() => setCurrentTool('highlighter')} title="Highlighter">
                      <Highlighter size={16} color={currentTool === 'highlighter' ? IC.white : IC.amber} />
                    </button>
                    <button className={`tool-btn ${currentTool === 'eraser' ? 'active' : ''}`} onClick={() => setCurrentTool('eraser')} title="Eraser">
                      <Eraser size={16} color={currentTool === 'eraser' ? IC.white : IC.pink} />
                    </button>
                    <input type="color" value={selectedColor} onChange={(e) => setSelectedColor(e.target.value)} className="color-picker" title="Color" />
                    <select value={strokeWidth} onChange={(e) => setStrokeWidth(Number(e.target.value))} className="stroke-select">
                      <option value={2}>Thin</option><option value={4}>Medium</option><option value={6}>Thick</option>
                    </select>
                    <button className="tool-btn" onClick={undo} title="Undo"><Undo2 size={16} color={IC.blue} /></button>
                    <button className="tool-btn" onClick={redo} title="Redo"><Redo2 size={16} color={IC.cyan} /></button>
                    <button className="tool-btn clear" onClick={clearWhiteboard} title="Clear this page"><Trash2 size={16} color={IC.red} /></button>
                    <button className="tool-btn" onClick={() => setIsFullscreen(!isFullscreen)} title="Toggle Fullscreen">
                      {isFullscreen ? <Minimize2 size={16} color={IC.green} /> : <Maximize2 size={16} color={IC.green} />}
                    </button>
                  </>
                ) : (
                  <button className="tool-btn" onClick={() => setIsFullscreen(!isFullscreen)} title="Toggle Fullscreen">
                    {isFullscreen ? <Minimize2 size={16} color={IC.green} /> : <Maximize2 size={16} color={IC.green} />}
                  </button>
                )}
              </div>
            </div>

            {shareError && <div className="slide-error" role="alert">{shareError}</div>}

            <div ref={wrapperRef} className={`whiteboard-wrapper ${sharedDoc ? 'has-doc' : ''}`}>
              <div
                className={`slide-stage ${stage.fit ? 'fit' : ''}`}
                style={{ width: stage.w, height: stage.h }}
              >
                {sharedDoc && <canvas ref={pdfCanvasRef} className="pdf-canvas" />}
                <canvas
                  ref={canvasRef}
                  className="draw-canvas"
                  onPointerDown={startDrawing}
                  onPointerMove={draw}
                  onPointerUp={stopDrawing}
                  onPointerCancel={stopDrawing}
                  onPointerLeave={stopDrawing}
                  style={{ cursor: isTutorUser ? 'crosshair' : 'default', background: 'transparent' }}
                />
              </div>

              {sharedDoc && pdfLoading && (
                <div className="slide-loading">Loading slides…</div>
              )}

              {sharedDoc && (
                <div className="slide-nav">
                  {isTutorUser ? (
                    <>
                      <button type="button" className="slide-nav-btn" onClick={() => goToPage(currentPage - 1)} disabled={currentPage <= 1} aria-label="Previous slide"><ChevronLeft size={18} /></button>
                      <span className="slide-nav-count">{currentPage} / {sharedDoc.numPages}</span>
                      <button type="button" className="slide-nav-btn" onClick={() => goToPage(currentPage + 1)} disabled={currentPage >= sharedDoc.numPages} aria-label="Next slide"><ChevronRight size={18} /></button>
                    </>
                  ) : (
                    <span className="slide-nav-count">Slide {currentPage} / {sharedDoc.numPages}</span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="bottom-control-dock">
            <button className={`dock-btn ${isMuted ? 'active' : ''}`} onClick={() => { setIsMuted(!isMuted); toggleAudio(); }} title="Toggle Audio">
              {isMuted ? <VolumeX size={17} color={IC.red} /> : <Volume2 size={17} color={IC.green} />}
            </button>
            {!isTutorUser && (
              <button className={`dock-btn ${isHandRaised ? 'raised' : ''}`} onClick={toggleRaiseHand} title="Raise Hand">
                <Hand size={17} color={IC.amber} fill={isHandRaised ? IC.amber : 'none'} />
              </button>
            )}
            <button className="dock-btn leave-btn" onClick={endSession} disabled={sessionEnded} title="Leave Session">
              <LogOut size={17} color={IC.red} />
            </button>
          </div>
        </div>

        {!isFullscreen && (
          <div className={`session-sidebar ${isMobile ? 'mobile-sidebar' : ''} ${showChat ? 'mobile-open' : ''}`}>
            <div className="participants-list">
              <h4><Users size={15} color={IC.blue} className="ic-inline" /> Participants</h4>
              {participants.length === 0 ? (
                <div className="participant-item">
                  <span className="status-dot online"></span>
                  <span>{userName || 'You'}</span>
                  <span className="role-badge">{userRole === 'tutor' ? 'Tutor' : 'Student'}</span>
                </div>
              ) : (
                participants.map(p => (
                  <div key={p.userId} className="participant-item">
                    <span className="status-dot online"></span>
                    <span>{p.name || (p.userId ? p.userId.slice(0, 8) : 'User')}</span>
                    <span className="role-badge">{p.role === 'tutor' ? 'Tutor' : 'Student'}</span>
                    {!p.audioEnabled && <MicOff size={14} color={IC.red} />}
                  </div>
                ))
              )}
            </div>

            <div className="chat-container">
              <div className="chat-header">
                <h4><MessageCircle size={15} color={IC.violet} className="ic-inline" /> Live Chat</h4>
                <span className="chat-count">{messages.length} messages</span>
                {isMobile && <button className="close-chat-btn" onClick={() => setShowChat(false)}><X size={18} /></button>}
              </div>

              <div className="chat-messages">
                {messages.map((msg) => {
                  const isMe = msg.sender_id === userId;

                  if (msg.type === 'system') {
                    return (
                      <div key={msg.id} className="system-message">
                        {msg.message}
                      </div>
                    );
                  }

                  if (msg.type === 'raise_hand') {
                    return (
                      <div key={msg.id} className="system-message hand-raise-msg">
                        <Hand size={13} color={IC.amber} className="ic-inline" /> {msg.message}
                      </div>
                    );
                  }

                  return (
                    <div key={msg.id} className={`msg-wrapper ${isMe ? 'outgoing' : 'incoming'}`}>
                      {!isMe && participants.length > 2 && (
                        <div className="sender-name">
                          <span className="color-dot" style={{ background: getSenderColor(msg.sender_name) }}></span>
                          {msg.sender_name}
                        </div>
                      )}

                      <div className="bubble">
                        {msg.message}
                      </div>

                      <div className="time">
                        {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                  );
                })}

                {typingUsers.length > 0 && (
                  <div className="typing-indicator">
                    {typingUsers.join(', ')} is typing<span className="typing-dots"><span>.</span><span>.</span><span>.</span></span>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              <form onSubmit={sendMessage} className="chat-input-area">
                <button type="button" className="emoji-btn" onClick={() => setShowEmojiPicker(!showEmojiPicker)}>
                  <Smile size={20} color={IC.amber} />
                </button>
                {showEmojiPicker && (
                  <div className="emoji-picker" ref={emojiPickerRef}>
                    <div className="emoji-grid">
                      {EMOJIS.map((emoji) => <button key={emoji} onClick={() => insertEmoji(emoji)} type="button" className="emoji-item">{emoji}</button>)}
                    </div>
                  </div>
                )}
                <input
                  ref={chatInputRef}
                  type="text"
                  value={newMessage}
                  onChange={handleTyping}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(e); }
                  }}
                  placeholder="Type your message..."
                  className="chat-input"
                />
                <button type="submit" className="send-btn" disabled={!newMessage.trim()}>
                  <Send size={15} className="ic-inline" /> Send
                </button>
              </form>
            </div>
          </div>
        )}
      </div>

      {showSettings && <div className="settings-modal">Settings Modal</div>}
    </div>
  );
};

export default TutorSession;
