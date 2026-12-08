// src/pages/TutorSession.js
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate, useLocation, useParams } from 'react-router-dom';
import * as pdfjsLib from 'pdfjs-dist';
import {
  Radio, BookOpen, Bell, BellOff, Hourglass, Headphones, Wifi, MessageCircle,
  Users, Timer, Pencil, MessageSquare, Hand, TriangleAlert, Settings, ArrowLeft,
  Volume2, VolumeX, Highlighter, Eraser, Undo2, Redo2, Trash2, Maximize2,
  Minimize2, Paperclip, FileText, ChevronLeft, ChevronRight, X, Smile, Send,
  GraduationCap, Presentation, LogOut, UserPlus, UserMinus, Loader2, MicOff, Mic,
  Minus, ArrowUpRight, Square, Circle, Type, Crosshair, Download, Eye, ShieldCheck, ShieldOff,
  Image as ImageIcon, ExternalLink
} from 'lucide-react';
import useWebRTC from '../hooks/useWebRTC';
import { supabase } from '../services/supabaseClient';
import './TutorSession.css';
import './TutorSessionSlides.css';

// ============================================
// ICON COLOURS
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

// ✅ CLASSROOM: constants
const CLASSROOM_MAX_STUDENTS = 50;
const CLASSROOM_MAX_TOTAL = CLASSROOM_MAX_STUDENTS + 1; // +tutor

// ============================================
// SLIDE SHARING CONFIG
// ============================================
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;

const SLIDES_BUCKET = 'session-slides';
const MAX_PDF_MB = 25;
const PDF_RENDER_WIDTH = 1600;

// ============================================
// CHAT FILE SHARING CONFIG
// ============================================
const MAX_CHAT_FILE_MB = 10;
const CHAT_FILE_EXTS = {
  pdf: ['pdf'],
  image: ['png', 'jpg', 'jpeg', 'gif', 'webp'],
  doc: ['doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'txt', 'csv']
};
const ACCEPT_CHAT_FILES = Object.values(CHAT_FILE_EXTS).flat().map(e => `.${e}`).join(',');

const getFileKind = (name = '') => {
  const ext = String(name).toLowerCase().split('.').pop();
  if (CHAT_FILE_EXTS.pdf.includes(ext)) return 'pdf';
  if (CHAT_FILE_EXTS.image.includes(ext)) return 'image';
  if (CHAT_FILE_EXTS.doc.includes(ext)) return 'doc';
  return 'other';
};

const formatBytes = (n) => {
  if (!n && n !== 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
};

const parseFileMsg = (m) => {
  try {
    const f = JSON.parse(m.message);
    if (!f || typeof f.url !== 'string' || !/^https?:\/\//i.test(f.url)) return null;
    return { url: f.url, name: f.name || 'File', size: f.size, kind: f.kind || getFileKind(f.name) };
  } catch (e) { return null; }
};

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

['pointerdown', 'keydown', 'touchstart'].forEach((evt) =>
  window.addEventListener(evt, () => { getAudioCtx(); }, { once: true, passive: true })
);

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
  generatePermissionSound: () => {
    playTone({ freq: 660, volume: 0.1, duration: 0.12 });
    playTone({ freq: 880, volume: 0.08, duration: 0.15, delay: 0.1 });
  },
  playWaitingBeep: () => {
    playTone({ freq: 587.33, volume: 0.05, duration: 0.26, attack: 0.06 });
    playTone({ freq: 783.99, volume: 0.035, duration: 0.2, delay: 0.18, attack: 0.05 });
  }
};

const EMOJIS = ['😀','😁','😂','🤣','😃','😄','😅','😆','😉','😊','😋','😎','😍','🥰','😘','😗','😙','😚','🙂','🤗','🤩','🤔','🤨','😐','😑','😶','🙄','😏','😣','😥','😮','🤐','😯','😪','😫','😴','😌','😛','😜','😝','🤤','😒','😓','😔','😕','🙃','🤑','😲','☹️','🙁','😖','😞','😟','😤','😢','😭','😦','😧','😨','😩','🤯','😬','😰','😱','🥵','🥶','😳','🤪','😵','😡','😠','🤬','👍','👎','👊','✊','🤛','🤜','👏','🙌','👐','🤲','🤝','🙏','✌️','🤟','🤘','👌','🤌','🤞','🖕','🖐️','✋','👋','🤙','💪','🦾','🖖','👆','👇','👉','👈','🙋','🙇','💁','🙅','🙆','🙎','🙍','❤️','🧡','💛','💚','💙','💜','🖤','🤍','🤎','💔','❤️‍🔥','❤️‍🩹','💕','💞','💓','💗','💖','💘','💝','💟','📚','📖','📕','📗','📘','📙','📓','📒','📃','📜','📄','📰','📑','🔖','🏷️','💰','💵','💴','💶','💷','🪙','💳','🧾','💎','⚖️','🪝','🔧','🔩','⚙️','🗜️','⚗️','🧪','🧫','🧬','🔬','🔭','📡','💉','🩸','💊','🩹','🩺','🧴','🧵','🧶','🪡','🧥','🥼','🦺','👔','👕','👖','🧣','🧤','🧦','👗','👘','🥻','🩱','🩲','🩳','👙','👚','👛','👜','👝','🎒','👞','👟','🥾','🥿','👠','👡','🩰','👢','👑','👒','🎩','🎓','🧢','⛑️','📿','💄','💍'];

// ============================================
// WAITING ROOM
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
const SHAPE_TOOLS = ['line', 'arrow', 'rect', 'ellipse'];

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
  const p0 = pts[0];
  const p1 = pts[pts.length - 1];

  if (tool === 'text') {
    const size = (12 + (stroke.width || 3) * 4) * scale;
    ctx.font = `600 ${size}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
    ctx.textBaseline = 'top';
    ctx.fillText(stroke.text || '', p0.x * cw, p0.y * ch);
  } else if (tool === 'line' || tool === 'arrow') {
    const x0 = p0.x * cw, y0 = p0.y * ch, x1 = p1.x * cw, y1 = p1.y * ch;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    if (tool === 'arrow' && (x0 !== x1 || y0 !== y1)) {
      const angle = Math.atan2(y1 - y0, x1 - x0);
      const head = Math.max(10 * scale, lineWidth * 3.5);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 - head * Math.cos(angle - Math.PI / 6), y1 - head * Math.sin(angle - Math.PI / 6));
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 - head * Math.cos(angle + Math.PI / 6), y1 - head * Math.sin(angle + Math.PI / 6));
      ctx.stroke();
    }
  } else if (tool === 'rect') {
    const x = Math.min(p0.x, p1.x) * cw;
    const y = Math.min(p0.y, p1.y) * ch;
    ctx.strokeRect(x, y, Math.abs(p1.x - p0.x) * cw, Math.abs(p1.y - p0.y) * ch);
  } else if (tool === 'ellipse') {
    const cx = ((p0.x + p1.x) / 2) * cw;
    const cy = ((p0.y + p1.y) / 2) * ch;
    const rx = Math.abs(p1.x - p0.x) * cw / 2;
    const ry = Math.abs(p1.y - p0.y) * ch / 2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(rx, 0.5), Math.max(ry, 0.5), 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(p0.x * cw, p0.y * ch, lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(p0.x * cw, p0.y * ch);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x * cw, pts[i].y * ch);
    ctx.stroke();
  }
  ctx.restore();
};

const bgCss = (bg, w) => {
  const width = w || 900;
  if (bg === 'grid') {
    const cell = Math.max(12, Math.round(width / 30));
    return {
      backgroundImage: 'linear-gradient(#e5e9f2 1px, transparent 1px), linear-gradient(90deg, #e5e9f2 1px, transparent 1px)',
      backgroundSize: `${cell}px ${cell}px`
    };
  }
  if (bg === 'lined') {
    const gap = Math.max(18, Math.round(width / 18));
    return {
      backgroundImage: 'linear-gradient(#cbd5e1 1px, transparent 1px)',
      backgroundSize: `100% ${gap}px`
    };
  }
  return {};
};

const drawBackground = (ctx, W, H, bg) => {
  if (bg === 'grid') {
    const cell = W / 30;
    ctx.strokeStyle = '#e5e9f2';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = cell; x < W; x += cell) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    for (let y = cell; y < H; y += cell) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();
  } else if (bg === 'lined') {
    const gap = W / 18;
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = gap; y < H; y += gap) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();
  }
};

const upsertStroke = (store, page, stroke) => {
  const list = store[page] || (store[page] = []);
  const i = list.findIndex((s) => s.id === stroke.id);
  if (i >= 0) list[i] = stroke; else list.push(stroke);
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

  // ✅ CLASSROOM: session mode (one_on_one vs classroom)
  const [sessionMode, setSessionMode] = useState(
    location.state?.sessionMode || 'one_on_one'
  );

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

  // ✅ CLASSROOM: fetch session mode from backend (once)
  useEffect(() => {
    if (!sessionId) return;
    // If already set via route state, skip fetch
    if (location.state?.sessionMode) return;

    const API = process.env.REACT_APP_API_URL || 'https://eduspantech-backend.onrender.com/api';
    fetch(`${API}/sessions/${sessionId}`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('accessToken') || ''}` }
    })
      .then(r => r.ok ? r.json() : null)
      .then(j => {
        const m = j?.session?.mode || j?.mode || j?.data?.mode || 'one_on_one';
        setSessionMode(m === 'classroom' ? 'classroom' : 'one_on_one');
      })
      .catch(() => setSessionMode('one_on_one'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  // ============================================
  // WEBRTC
  // ============================================
  const {
    isConnected, participants, error: webrtcError, isAudioEnabled, connectionStatus,
    tutorJoined, audioBlocked, enableAudio, toggleAudio, leaveSession: leaveWebRTCSession,
    broadcastWhiteboardUpdate, clearWhiteboard: clearWhiteboardRemote,
    classroomFull // ✅ CLASSROOM
  } = useWebRTC(
    roleLoaded ? sessionId : null,
    roleLoaded ? userRole : 'student',
    roleLoaded ? userId : null,
    sessionMode // ✅ CLASSROOM: 4th argument
  );

  const [showWaitingScreen, setShowWaitingScreen] = useState(false);
  const [sessionReady, setSessionReady] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [activePopup, setActivePopup] = useState(null);

  const prevParticipantsRef = useRef([]);

  // ✅ CLASSROOM: In classroom mode, students don't wait for tutor — everyone is there
  useEffect(() => {
    if (!roleLoaded) return;
    if (sessionMode === 'classroom') {
      setShowWaitingScreen(false);
      setSessionReady(true);
      return;
    }
    if (userRole === 'tutor') { setShowWaitingScreen(false); setSessionReady(true); return; }
    if (userRole === 'student') {
      const hasTutor = participants.some(p => p.role === 'tutor');
      if (hasTutor || tutorJoined) { setShowWaitingScreen(false); setSessionReady(true); }
      else { setShowWaitingScreen(true); setSessionReady(false); }
    }
  }, [roleLoaded, userRole, participants, tutorJoined, sessionMode]);

  // ============================================
  // TRIGGER WEBRTC OFFER (Only for mesh — classroom skips this)
  // ============================================
  useEffect(() => {
    if (sessionMode === 'classroom') return; // ✅ CLASSROOM: LiveKit handles this
    if (!isConnected || !roleLoaded) return;
    if (userRole !== 'tutor') return;

    const target = participants.find(p => p.role !== userRole);
    if (!target) return;
    window.dispatchEvent(new CustomEvent('request-offer', {
      detail: { targetUserId: target.userId }
    }));
  }, [isConnected, roleLoaded, participants, userRole, sessionMode]);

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

  const [allowedIds, setAllowedIds] = useState([]);
  const [boardBg, setBoardBg] = useState('plain');
  const [lasers, setLasers] = useState({});
  const [textDraft, setTextDraftState] = useState(null);

  // ============================================
  // SLIDE SHARING STATE
  // ============================================
  const [sharedDoc, setSharedDoc] = useState(null);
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
  const [showChat, setShowChat] = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
  const [timeElapsed, setTimeElapsed] = useState(0);
  const [showSettings, setShowSettings] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [sessionEnded, setSessionEnded] = useState(false);
  const [sessionStats, setSessionStats] = useState({ whiteboardActions: 0, messagesSent: 0, handRaises: 0, startTime: Date.now() });

  // ===== MODAL / POPUP STATES =====
  const [handRaiseToasts, setHandRaiseToasts] = useState([]);
  const [permissionModal, setPermissionModal] = useState(null);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [chatError, setChatError] = useState('');
  const [chatUploading, setChatUploading] = useState(false);
  const [sharingUrl, setSharingUrl] = useState(null);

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
  const remoteTypingTimerRef = useRef(null);
  const seenMsgIdsRef = useRef(new Set());
  const channelRef = useRef(null);
  const containerRef = useRef(null);
  const textInputRef = useRef(null);
  const chatFileInputRef = useRef(null);
  const shareImgRef = useRef(null);

  const drawingDataRef = useRef([]);
  const pageStrokesRef = useRef({});
  const peerInkRef = useRef({});
  const peerRedoRef = useRef([]);
  const redoRef = useRef([]);
  const isDrawingRef = useRef(false);
  const activeStrokeRef = useRef(null);
  const pendingPtsRef = useRef([]);
  const lastBroadcastRef = useRef(0);
  const lastInkFlushRef = useRef(0);
  const lastLaserRef = useRef(0);
  const laserTimersRef = useRef({});
  const sharedDocRef = useRef(null);
  const currentPageRef = useRef(1);
  const broadcastWBRef = useRef(broadcastWhiteboardUpdate);
  const allowedRef = useRef([]);
  const boardBgRef = useRef('plain');
  const textDraftRef = useRef(null);

  useEffect(() => { sharedDocRef.current = sharedDoc; }, [sharedDoc]);
  useEffect(() => { currentPageRef.current = currentPage; }, [currentPage]);
  useEffect(() => { broadcastWBRef.current = broadcastWhiteboardUpdate; });

  const setTextDraft = (v) => { textDraftRef.current = v; setTextDraftState(v); };

  const getSenderColor = (name) => {
    const colors = ['#ef4444', '#10b981', '#3b82f6', '#f59e0b', '#8b5cf6', '#ec4899'];
    const hash = (name || '').split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
    return colors[Math.abs(hash) % colors.length];
  };

  const getAuthorColor = (id) => getSenderColor(String(id || ''));
  const myInkColor = useMemo(() => getAuthorColor(userId || userName), [userId, userName]);

  const isTutor = userRole === 'tutor';
  const canDraw = isTutor || (userId != null && allowedIds.includes(userId));

  const newId = () => `${userId || 'u'}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

  const sendChannel = useCallback((event, payload) => {
    const ch = channelRef.current;
    if (!ch) return;
    try { ch.send({ type: 'broadcast', event, payload }); } catch (e) {}
  }, []);

  // ============================================
  // CHAT HELPERS
  // ============================================
  const addMessage = useCallback((msg, opts = {}) => {
    if (!msg || msg.id == null) return;
    const { replaceId, silent } = opts;
    const isNew = !seenMsgIdsRef.current.has(msg.id);
    seenMsgIdsRef.current.add(msg.id);

    setMessages(prev => {
      const base = replaceId ? prev.filter(m => m.id !== replaceId) : prev;
      return base.some(m => m.id === msg.id) ? base : [...base, msg];
    });

    if (isNew && !silent && msg.sender_id !== userId && msg.type !== 'system') {
      SoundGenerator.generateMessageSound();
      setTypingUsers([]);
    }
  }, [userId]);

  const insertAndShare = useCallback(async (row, replaceId) => {
    const { data, error } = await supabase.from('messages').insert([row]).select().single();
    if (error || !data) {
      console.error('Message insert failed:', error);
      return null;
    }
    addMessage(data, { replaceId, silent: true });
    sendChannel('chat_message', { message: data });
    return data;
  }, [addMessage, sendChannel]);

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
    const peers = peerInkRef.current[currentPageRef.current] || [];
    peers.forEach(stroke => paintStroke(ctx, stroke, cw, ch));
  }, []);

  const setStrokes = useCallback((next) => {
    drawingDataRef.current = Array.isArray(next) ? next : [];
    redraw();
  }, [redraw]);

  useEffect(() => { redraw(); }, [currentPage, redraw]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const stageEl = canvas.parentElement;

    canvas.style.setProperty('background', 'transparent', 'important');

    const apply = () => {
      const r = stageEl.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      ctxRef.current = canvas.getContext('2d');
      redraw();
    };

    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(stageEl);
    return () => ro.disconnect();
  }, [sessionReady, redraw]);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return undefined;
    const measure = () => setWrapSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [sessionReady, isFullscreen]);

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

  const stagePxW = stage.fit ? stage.w : (wrapSize.w || 900);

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

    if (sharedDoc.kind === 'image') {
      setPdfDoc(null);
      setPageAspect(null);
      setPdfLoading(true);
      setShareError('');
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
    return () => { cancelled = true; };
  }, [sharedDoc?.url, sharedDoc?.kind]);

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

        const viewport = page.getViewport({ scale: PDF_RENDER_WIDTH / base.width });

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
  // DRAWING
  // ============================================
  const getPoint = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height))
    };
  };

  const flushPending = (stroke) => {
    if (!stroke || !pendingPtsRef.current.length) return;
    sendChannel('ink_points', { page: stroke.page, id: stroke.id, points: pendingPtsRef.current });
    pendingPtsRef.current = [];
  };

  const commitStroke = (stroke) => {
    if (isTutor) {
      drawingDataRef.current = [...drawingDataRef.current, stroke];
      pageStrokesRef.current[currentPageRef.current] = drawingDataRef.current;
      redraw();
      broadcastWBRef.current('draw', drawingDataRef.current);
    } else {
      upsertStroke(peerInkRef.current, stroke.page, stroke);
      redraw();
      sendChannel('ink_start', { page: stroke.page, stroke });
    }
    setSessionStats(prev => ({ ...prev, whiteboardActions: prev.whiteboardActions + 1 }));
  };

  const commitText = () => {
    const d = textDraftRef.current;
    setTextDraft(null);
    if (!d || !d.value.trim() || !canDraw) return;
    commitStroke({
      id: newId(),
      authorId: userId,
      authorName: userName,
      page: currentPageRef.current,
      tool: 'text',
      text: d.value.trim(),
      color: isTutor ? selectedColor : myInkColor,
      width: strokeWidth,
      points: [d.p]
    });
  };

  const startDrawing = (e) => {
    if (!canDraw || !canvasRef.current) return;
    if (currentTool === 'laser') return;

    if (currentTool === 'text') {
      e.preventDefault();
      if (textDraftRef.current) commitText();
      setTextDraft({ p: getPoint(e), value: '', t0: Date.now() });
      return;
    }

    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {}

    isDrawingRef.current = true;
    redoRef.current = [];
    peerRedoRef.current = [];
    pendingPtsRef.current = [];

    const isShape = SHAPE_TOOLS.includes(currentTool);
    const p = getPoint(e);
    const stroke = {
      id: newId(),
      authorId: userId,
      authorName: userName,
      page: currentPageRef.current,
      tool: currentTool,
      color: isTutor ? selectedColor : myInkColor,
      width: strokeWidth,
      points: isShape ? [p, { ...p }] : [p]
    };
    activeStrokeRef.current = stroke;

    if (isTutor) {
      drawingDataRef.current = [...drawingDataRef.current, stroke];
    } else {
      upsertStroke(peerInkRef.current, stroke.page, stroke);
      if (!isShape) sendChannel('ink_start', { page: stroke.page, stroke: { ...stroke, points: [p] } });
    }
    redraw();
    setSessionStats(prev => ({ ...prev, whiteboardActions: prev.whiteboardActions + 1 }));
  };

  const sendLaser = (e) => {
    if (!canDraw || !canvasRef.current) return;
    const now = Date.now();
    if (now - lastLaserRef.current < 40) return;
    lastLaserRef.current = now;
    const p = getPoint(e);
    sendChannel('laser', {
      userId, name: userName, x: p.x, y: p.y, on: true,
      color: isTutor ? '#ef4444' : myInkColor
    });
  };

  const draw = (e) => {
    if (currentTool === 'laser') { sendLaser(e); return; }
    if (!isDrawingRef.current || !canDraw) return;
    e.preventDefault();
    const stroke = activeStrokeRef.current;
    if (!stroke) return;
    const p = getPoint(e);
    const isShape = SHAPE_TOOLS.includes(stroke.tool);

    if (isShape) stroke.points[1] = p;
    else stroke.points.push(p);
    redraw();

    const now = Date.now();
    if (isTutor) {
      if (now - lastBroadcastRef.current > 120) {
        lastBroadcastRef.current = now;
        broadcastWBRef.current('draw', drawingDataRef.current);
      }
    } else if (!isShape) {
      pendingPtsRef.current.push(p);
      if (now - lastInkFlushRef.current > 100) {
        lastInkFlushRef.current = now;
        flushPending(stroke);
      }
    }
  };

  const stopDrawing = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const stroke = activeStrokeRef.current;
    activeStrokeRef.current = null;

    if (isTutor) {
      pageStrokesRef.current[currentPageRef.current] = drawingDataRef.current;
      broadcastWBRef.current('draw', drawingDataRef.current);
    } else if (stroke) {
      if (SHAPE_TOOLS.includes(stroke.tool)) {
        sendChannel('ink_start', { page: stroke.page, stroke });
      } else {
        flushPending(stroke);
      }
    }
  };

  const handlePointerLeave = () => {
    stopDrawing();
    if (currentTool === 'laser' && canDraw) sendChannel('laser', { userId, on: false });
  };

  const clearWhiteboard = () => {
    if (!canDraw) return;
    const page = currentPageRef.current;
    if (isTutor) {
      redoRef.current = [];
      setStrokes([]);
      pageStrokesRef.current[page] = [];
      peerInkRef.current[page] = [];
      redraw();
      clearWhiteboardRemote();
      sendChannel('ink_clear_page', { page });
    } else {
      peerInkRef.current[page] = (peerInkRef.current[page] || []).filter(s => s.authorId !== userId);
      peerRedoRef.current = [];
      redraw();
      sendChannel('ink_clear_mine', { page, authorId: userId });
    }
  };

  const undo = () => {
    if (!canDraw) return;
    if (isTutor) {
      const strokes = drawingDataRef.current;
      if (!strokes.length) return;
      redoRef.current.push(strokes[strokes.length - 1]);
      const next = strokes.slice(0, -1);
      setStrokes(next);
      pageStrokesRef.current[currentPageRef.current] = next;
      broadcastWBRef.current('draw', next);
    } else {
      const page = currentPageRef.current;
      const list = peerInkRef.current[page] || [];
      let idx = -1;
      for (let i = list.length - 1; i >= 0; i--) { if (list[i].authorId === userId) { idx = i; break; } }
      if (idx < 0) return;
      const [removed] = list.splice(idx, 1);
      peerRedoRef.current.push(removed);
      redraw();
      sendChannel('ink_remove', { page, id: removed.id });
    }
  };

  const redo = () => {
    if (!canDraw) return;
    if (isTutor) {
      if (!redoRef.current.length) return;
      const stroke = redoRef.current.pop();
      const next = [...drawingDataRef.current, stroke];
      setStrokes(next);
      pageStrokesRef.current[currentPageRef.current] = next;
      broadcastWBRef.current('draw', next);
    } else {
      if (!peerRedoRef.current.length) return;
      const stroke = peerRedoRef.current.pop();
      upsertStroke(peerInkRef.current, stroke.page, stroke);
      redraw();
      sendChannel('ink_start', { page: stroke.page, stroke });
    }
  };

  // ============================================
  // PERMISSIONS, BACKGROUND, EXPORT
  // ============================================
  const togglePermission = (uid) => {
    if (!isTutor || !uid) return;
    const cur = allowedRef.current;
    const next = cur.includes(uid) ? cur.filter(x => x !== uid) : [...cur, uid];
    allowedRef.current = next;
    setAllowedIds(next);
    sendChannel('perm', { allowed: next });
  };

  // ✅ CLASSROOM: Mute/unmute a specific student server-side
  const setStudentSpeaking = async (studentUserId, allow) => {
    if (!isTutor || !studentUserId) return;
    try {
      const API = process.env.REACT_APP_API_URL || 'https://eduspantech-backend.onrender.com/api';
      const res = await fetch(
        `${API}/livekit/participant/${sessionId}/${studentUserId}/speaking`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${localStorage.getItem('accessToken') || ''}`
          },
          body: JSON.stringify({ allow })
        }
      );
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setChatError(j.error || 'Could not update mic permission.');
      }
    } catch (e) {
      setChatError(e.message || 'Could not update mic permission.');
    }
  };

  const changeBackground = (bg) => {
    if (!isTutor) return;
    boardBgRef.current = bg;
    setBoardBg(bg);
    sendChannel('board_bg', { bg });
  };

  const exportPng = () => {
    const stageEl = canvasRef.current?.parentElement;
    if (!stageEl) return;
    const r = stageEl.getBoundingClientRect();
    if (!r.width || !r.height) return;

    const W = 1600;
    const H = Math.max(1, Math.round(W * r.height / r.width));
    const out = document.createElement('canvas');
    out.width = W; out.height = H;
    const octx = out.getContext('2d');
    octx.fillStyle = '#ffffff';
    octx.fillRect(0, 0, W, H);

    const sd = sharedDocRef.current;
    if (sd?.kind === 'image' && shareImgRef.current?.naturalWidth) {
      octx.drawImage(shareImgRef.current, 0, 0, W, H);
    } else if (sd && pdfCanvasRef.current && pdfCanvasRef.current.width) {
      octx.drawImage(pdfCanvasRef.current, 0, 0, W, H);
    } else {
      drawBackground(octx, W, H, boardBgRef.current);
    }

    const ink = document.createElement('canvas');
    ink.width = W; ink.height = H;
    const ictx = ink.getContext('2d');
    drawingDataRef.current.forEach(s => paintStroke(ictx, s, W, H));
    (peerInkRef.current[currentPageRef.current] || []).forEach(s => paintStroke(ictx, s, W, H));
    octx.drawImage(ink, 0, 0);

    out.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `whiteboard-page-${currentPageRef.current}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }, 'image/png');
  };

  // ============================================
  // WHITEBOARD MESSAGE HANDLERS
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
      payload: { url: doc.url, name: doc.name, numPages: doc.numPages, kind: doc.kind || 'pdf', page, senderId: userId }
    });
  }, [userId]);

  const sendBoardState = useCallback(() => {
    if (userRole !== 'tutor') return;
    sendChannel('perm', { allowed: allowedRef.current });
    sendChannel('board_bg', { bg: boardBgRef.current });
    sendChannel('ink_sync', { byPage: peerInkRef.current });
  }, [userRole, sendChannel]);

  const activateSharedDoc = useCallback((doc) => {
    pageStrokesRef.current = {};
    peerInkRef.current = {};
    redoRef.current = [];
    setStrokes([]);
    clearWhiteboardRemote();
    setSharedDoc(doc);
    setCurrentPage(1);
    currentPageRef.current = 1;
    sendSlideState(doc, 1);
  }, [setStrokes, clearWhiteboardRemote, sendSlideState]);

  const shareFileOnScreen = async (f) => {
    if (userRole !== 'tutor' || !f?.url) return;
    if (f.kind !== 'pdf' && f.kind !== 'image') {
      setShareError('Only PDFs and images can be shown on screen. Use Open to view this file.');
      return;
    }
    setShareError('');
    setSharingUrl(f.url);
    try {
      if (f.kind === 'image') {
        activateSharedDoc({ url: f.url, name: f.name, numPages: 1, kind: 'image' });
      } else {
        const res = await fetch(f.url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const probe = await pdfjsLib.getDocument({ data: new Uint8Array(await res.arrayBuffer()) }).promise;
        const numPages = probe.numPages;
        probe.destroy();
        activateSharedDoc({ url: f.url, name: f.name, numPages, kind: 'pdf' });
      }
      insertAndShare({
        session_id: sessionId,
        sender_id: 'system',
        sender_name: 'System',
        sender_role: 'system',
        message: `${userName} is showing "${f.name}" on screen`,
        type: 'system'
      });
    } catch (err) {
      console.error('Share from chat error:', err);
      setShareError(err?.message || 'Could not share that file on screen.');
    } finally {
      setSharingUrl(null);
    }
  };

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
      const bytes = new Uint8Array(await file.arrayBuffer());
      const probe = await pdfjsLib.getDocument({ data: bytes }).promise;
      const numPages = probe.numPages;
      probe.destroy();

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

      activateSharedDoc({ url, name: file.name, numPages, kind: 'pdf' });

      insertAndShare({
        session_id: sessionId,
        sender_id: 'system',
        sender_name: 'System',
        sender_role: 'system',
        message: `${userName} shared "${file.name}"`,
        type: 'system'
      });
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

    pageStrokesRef.current[currentPageRef.current] = drawingDataRef.current;

    const strokes = pageStrokesRef.current[n] || [];
    redoRef.current = [];
    currentPageRef.current = n;
    setStrokes(strokes);
    setCurrentPage(n);

    channelRef.current?.send({ type: 'broadcast', event: 'slide_page', payload: { page: n } });
    broadcastWBRef.current('draw', strokes);
  }, [userRole, setStrokes]);

  const stopSharing = useCallback(() => {
    if (userRole !== 'tutor') return;
    channelRef.current?.send({ type: 'broadcast', event: 'slide_stop', payload: {} });
    pageStrokesRef.current = {};
    peerInkRef.current = {};
    redoRef.current = [];
    setStrokes([]);
    clearWhiteboardRemote();
    setSharedDoc(null);
    setCurrentPage(1);
    currentPageRef.current = 1;
  }, [userRole, setStrokes, clearWhiteboardRemote]);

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

  useEffect(() => {
    if (userRole !== 'tutor') return;
    sendBoardState();
    if (!sharedDocRef.current) return;
    sendSlideState(sharedDocRef.current, currentPageRef.current);
    broadcastWBRef.current('draw', drawingDataRef.current);
  }, [participants.length, userRole, sendSlideState, sendBoardState]);

  // ============================================
  // CHAT + SLIDE + COLLABORATION (SUPABASE REALTIME)
  // ============================================
  useEffect(() => {
    if (!sessionId || !userId) return undefined;

    const fetchMessages = async () => {
      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .eq('session_id', sessionId)
        .order('created_at', { ascending: true });
      if (error) { console.error('Fetch messages failed:', error); return; }
      if (!data) return;
      data.forEach(m => seenMsgIdsRef.current.add(m.id));
      setMessages(prev => {
        const byId = new Map();
        data.forEach(m => byId.set(m.id, m));
        prev.forEach(m => { if (!byId.has(m.id)) byId.set(m.id, m); });
        return Array.from(byId.values()).sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
      });
    };
    fetchMessages();

    const channel = supabase.channel(`chat-${sessionId}`, { config: { broadcast: { self: false } } })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `session_id=eq.${sessionId}` }, (payload) => {
        addMessage(payload.new);
      })
      .on('broadcast', { event: 'chat_message' }, ({ payload }) => {
        if (payload?.message) addMessage(payload.message);
      })
      .on('broadcast', { event: 'hand_raise' }, ({ payload }) => {
        if (userRole !== 'tutor' || !payload || payload.userId === userId) return;
        SoundGenerator.generateRaiseHandSound();
        setHandRaiseToasts(prev => [
          ...prev.filter(t => t.userId !== payload.userId),
          { id: payload.id || `hr-${Date.now()}`, userId: payload.userId, name: payload.name || 'A student', time: Date.now() }
        ]);
      })
      .on('broadcast', { event: 'hand_lower' }, ({ payload }) => {
        if (userRole !== 'tutor' || !payload) return;
        setHandRaiseToasts(prev => prev.filter(t => t.userId !== payload.userId));
      })
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if (!payload || payload.userId === userId) return;
        setTypingUsers([payload.name]);
        clearTimeout(remoteTypingTimerRef.current);
        remoteTypingTimerRef.current = setTimeout(() => setTypingUsers([]), 3000);
      })
      .on('broadcast', { event: 'stopped_typing' }, ({ payload }) => {
        if (!payload || payload.userId === userId) return;
        clearTimeout(remoteTypingTimerRef.current);
        setTypingUsers([]);
      })
      .on('broadcast', { event: 'slide_state' }, ({ payload }) => {
        if (!payload || payload.senderId === userId) return;
        setSharedDoc(prev => {
          if (prev?.url === payload.url) return { ...prev, numPages: payload.numPages, kind: payload.kind || prev.kind || 'pdf' };
          drawingDataRef.current = [];
          peerInkRef.current = {};
          return { url: payload.url, name: payload.name, numPages: payload.numPages, kind: payload.kind || 'pdf' };
        });
        currentPageRef.current = payload.page || 1;
        setCurrentPage(payload.page || 1);
        redraw();
      })
      .on('broadcast', { event: 'slide_page' }, ({ payload }) => {
        if (userRole === 'tutor' || !payload) return;
        drawingDataRef.current = [];
        currentPageRef.current = payload.page || 1;
        redraw();
        setCurrentPage(payload.page || 1);
      })
      .on('broadcast', { event: 'slide_stop' }, () => {
        if (userRole === 'tutor') return;
        drawingDataRef.current = [];
        peerInkRef.current = {};
        currentPageRef.current = 1;
        redraw();
        setSharedDoc(null);
        setCurrentPage(1);
      })
      .on('broadcast', { event: 'slides_request' }, () => {
        if (userRole !== 'tutor') return;
        sendBoardState();
        if (!sharedDocRef.current) return;
        sendSlideState(sharedDocRef.current, currentPageRef.current);
        broadcastWBRef.current('draw', drawingDataRef.current);
      })
      .on('broadcast', { event: 'ink_start' }, ({ payload }) => {
        const stroke = payload?.stroke;
        if (!stroke || stroke.authorId === userId) return;
        if (userRole === 'tutor' && !allowedRef.current.includes(stroke.authorId)) return;
        upsertStroke(peerInkRef.current, payload.page, stroke);
        redraw();
      })
      .on('broadcast', { event: 'ink_points' }, ({ payload }) => {
        if (!payload) return;
        const list = peerInkRef.current[payload.page] || [];
        const s = list.find(x => x.id === payload.id);
        if (!s || s.authorId === userId) return;
        s.points.push(...(payload.points || []));
        redraw();
      })
      .on('broadcast', { event: 'ink_remove' }, ({ payload }) => {
        if (!payload) return;
        const list = peerInkRef.current[payload.page];
        if (!list) return;
        peerInkRef.current[payload.page] = list.filter(s => s.id !== payload.id);
        redraw();
      })
      .on('broadcast', { event: 'ink_clear_mine' }, ({ payload }) => {
        if (!payload) return;
        const list = peerInkRef.current[payload.page];
        if (!list) return;
        peerInkRef.current[payload.page] = list.filter(s => s.authorId !== payload.authorId);
        redraw();
      })
      .on('broadcast', { event: 'ink_clear_page' }, ({ payload }) => {
        if (!payload) return;
        peerInkRef.current[payload.page] = [];
        redraw();
      })
      .on('broadcast', { event: 'ink_sync' }, ({ payload }) => {
        if (userRole === 'tutor' || !payload?.byPage) return;
        peerInkRef.current = payload.byPage;
        redraw();
      })
      .on('broadcast', { event: 'perm' }, ({ payload }) => {
        if (userRole === 'tutor' || !payload) return;
        const next = Array.isArray(payload.allowed) ? payload.allowed : [];
        const wasAllowed = allowedRef.current.includes(userId);
        const nowAllowed = next.includes(userId);
        allowedRef.current = next;
        setAllowedIds(next);

        if (nowAllowed && !wasAllowed) {
          SoundGenerator.generatePermissionSound();
          setPermissionModal({ type: 'granted', name: userName });
        } else if (!nowAllowed && wasAllowed) {
          setPermissionModal({ type: 'revoked', name: userName });
        }
      })
      .on('broadcast', { event: 'board_bg' }, ({ payload }) => {
        if (userRole === 'tutor' || !payload) return;
        boardBgRef.current = payload.bg || 'plain';
        setBoardBg(payload.bg || 'plain');
      })
      .on('broadcast', { event: 'laser' }, ({ payload }) => {
        if (!payload || payload.userId === userId) return;
        const id = payload.userId;
        clearTimeout(laserTimersRef.current[id]);
        if (!payload.on) {
          setLasers(prev => { const n = { ...prev }; delete n[id]; return n; });
          return;
        }
        setLasers(prev => ({ ...prev, [id]: { x: payload.x, y: payload.y, color: payload.color, name: payload.name } }));
        laserTimersRef.current[id] = setTimeout(() => {
          setLasers(prev => { const n = { ...prev }; delete n[id]; return n; });
        }, 1500);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          fetchMessages();
          if (userRole !== 'tutor') {
            channel.send({ type: 'broadcast', event: 'slides_request', payload: { userId } });
          }
        }
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error('Realtime channel problem:', status);
        }
      });

    channelRef.current = channel;

    return () => {
      Object.values(laserTimersRef.current).forEach(clearTimeout);
      laserTimersRef.current = {};
      clearTimeout(remoteTypingTimerRef.current);
      supabase.removeChannel(channel);
    };
  }, [sessionId, userId, userRole, redraw, sendSlideState, sendBoardState, addMessage]);

  // ============================================
  // AUTO-DISMISS
  // ============================================
  useEffect(() => {
    if (!handRaiseToasts.length) return undefined;
    const iv = setInterval(() => {
      setHandRaiseToasts(prev => {
        const next = prev.filter(t => Date.now() - t.time < 12000);
        return next.length === prev.length ? prev : next;
      });
    }, 1000);
    return () => clearInterval(iv);
  }, [handRaiseToasts.length]);

  useEffect(() => {
    if (!permissionModal) return undefined;
    const t = setTimeout(() => setPermissionModal(null), 6000);
    return () => clearTimeout(t);
  }, [permissionModal]);

  useEffect(() => {
    if (!chatError) return undefined;
    const t = setTimeout(() => setChatError(''), 5000);
    return () => clearTimeout(t);
  }, [chatError]);

  useEffect(() => {
    if (canDraw) return;
    isDrawingRef.current = false;
    activeStrokeRef.current = null;
    setTextDraft(null);
  }, [canDraw]);

  useEffect(() => {
    if (!textDraft) return undefined;
    const t = setTimeout(() => textInputRef.current?.focus(), 30);
    return () => clearTimeout(t);
  }, [textDraft?.t0]);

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

  useEffect(() => {
    const fit = () => {
      const el = containerRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      setContainerH(Math.max(420, Math.floor(window.innerHeight - top)));
    };
    fit();
    const t = setTimeout(fit, 300);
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

  // ============================================
  // SEND MESSAGE
  // ============================================
  const sendMessage = async (e) => {
    e?.preventDefault();
    const messageText = newMessage.trim();
    if (!messageText) return;

    setNewMessage('');
    setShowEmojiPicker(false);
    setSessionStats(prev => ({ ...prev, messagesSent: prev.messagesSent + 1 }));
    setTypingUsers([]);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    sendChannel('stopped_typing', { userId });

    const tempId = `tmp-${newId()}`;
    const row = {
      session_id: sessionId,
      sender_id: userId,
      sender_name: userName || 'You',
      sender_role: userRole,
      message: messageText,
      type: 'text'
    };
    setMessages(prev => [...prev, { ...row, id: tempId, created_at: new Date().toISOString() }]);

    const saved = await insertAndShare(row, tempId);
    if (!saved) {
      setMessages(prev => prev.filter(m => m.id !== tempId));
      setNewMessage(messageText);
      setChatError('Message failed to send. Please try again.');
    }
  };

  // ============================================
  // CHAT FILE UPLOAD
  // ============================================
  const handleChatFilePicked = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !userId) return;

    const kind = getFileKind(file.name);
    if (kind === 'other') {
      setChatError('That file type is not supported. Use PDF, image, Word, PowerPoint or Excel.');
      return;
    }
    if (file.size > MAX_CHAT_FILE_MB * 1024 * 1024) {
      setChatError(`That file is too big. The limit is ${MAX_CHAT_FILE_MB} MB.`);
      return;
    }

    setChatUploading(true);
    try {
      const API_URL = process.env.REACT_APP_API_URL || 'https://eduspantech-backend.onrender.com/api';
      const formData = new FormData();
      formData.append('file', file);
      formData.append('sessionId', sessionId);

      const res = await fetch(`${API_URL}/upload/session-files`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${localStorage.getItem('accessToken') || ''}` },
        body: formData
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Upload failed (${res.status})`);
      }
      const { url } = await res.json();
      if (!url) throw new Error('Backend did not return a file URL');

      const saved = await insertAndShare({
        session_id: sessionId,
        sender_id: userId,
        sender_name: userName || 'You',
        sender_role: userRole,
        message: JSON.stringify({ url, name: file.name, size: file.size, kind }),
        type: 'file'
      });
      if (!saved) throw new Error('The file uploaded but could not be posted to chat.');
      setSessionStats(prev => ({ ...prev, messagesSent: prev.messagesSent + 1 }));
    } catch (err) {
      console.error('Chat file error:', err);
      setChatError(err?.message || 'Could not send that file. Please try again.');
    } finally {
      setChatUploading(false);
    }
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

  // ============================================
  // RAISE HAND
  // ============================================
  const toggleRaiseHand = async () => {
    const newState = !isHandRaised;
    setIsHandRaised(newState);

    if (newState) {
      SoundGenerator.generateRaiseHandSound();
      setSessionStats(prev => ({ ...prev, handRaises: prev.handRaises + 1 }));
      sendChannel('hand_raise', { id: newId(), userId, name: userName || 'A student' });
      insertAndShare({
        session_id: sessionId,
        sender_id: userId,
        sender_name: userName || 'You',
        sender_role: userRole,
        message: `${userName} raised their hand!`,
        type: 'raise_hand'
      });
    } else {
      sendChannel('hand_lower', { userId });
    }
  };

  const insertEmoji = (emoji) => { setNewMessage(prev => prev + emoji); setShowEmojiPicker(false); chatInputRef.current?.focus(); };

  // ============================================
  // LEAVE / END SESSION
  // ============================================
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

  // ============================================
  // RENDER HELPERS
  // ============================================
  const renderTool = (tool, Icon, idle, title) => (
    <button
      key={tool}
      className={`tool-btn ${currentTool === tool ? 'active' : ''}`}
      onClick={() => { if (textDraftRef.current) commitText(); setCurrentTool(tool); }}
      title={title}
    >
      <Icon size={16} color={currentTool === tool ? IC.white : idle} />
    </button>
  );

  if (!roleLoaded) return <div className="session-loading"><div className="loading-spinner"></div><p>Loading session...</p></div>;

  // ✅ CLASSROOM: full-room screen
  if (sessionMode === 'classroom' && classroomFull) {
    return (
      <div className="session-loading">
        <h2><Users size={22} color={IC.amber} className="ic-inline" /> Classroom is full</h2>
        <p style={{ maxWidth: 420, textAlign: 'center', color: IC.slate }}>
          This classroom has reached its {CLASSROOM_MAX_STUDENTS}-student limit.
          Please contact your tutor or try the next session.
        </p>
        <button onClick={() => navigate('/my-sessions')}>Back to My Sessions</button>
      </div>
    );
  }

  if (!tutor) {
    return (
      <div className="session-loading">
        <h2><Hourglass size={22} color={IC.amber} className="ic-inline" /> Loading session...</h2>
        <button onClick={() => navigate('/tutors')}>Back to Tutors</button>
      </div>
    );
  }
  if (showWaitingScreen && userRole === 'student' && sessionMode !== 'classroom') {
    return (
      <WaitingForTutor
        onLeave={handleLeaveWaitingRoom}
        tutorName={tutor?.name}
        sessionTopic={tutor?.topic || tutor?.subjects?.[0] || 'Tutoring Session'}
      />
    );
  }

  const inkColorNow = isTutor ? selectedColor : myInkColor;
  const showSenderNames = sessionMode === 'classroom' || participants.length > 2;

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

      {/* TUTOR: HAND-RAISE POPUP */}
      {isTutor && handRaiseToasts.length > 0 && (
        <div className="hand-modal-stack" role="alert" aria-live="assertive">
          {handRaiseToasts.map(t => {
            const dismiss = () => setHandRaiseToasts(prev => prev.filter(x => x.id !== t.id));
            return (
              <div key={t.id} className="hand-modal">
                <div className="hand-modal-icon"><Hand size={26} color="#fff" /></div>
                <div className="hand-modal-text">
                  <strong>{t.name}</strong>
                  <span>raised a hand</span>
                </div>
                <div className="hand-modal-actions">
                  {!allowedIds.includes(t.userId) && (
                    <button className="hand-modal-btn allow" onClick={() => { togglePermission(t.userId); dismiss(); }}>
                      <Pencil size={13} /> Allow drawing
                    </button>
                  )}
                  {/* ✅ CLASSROOM: allow speaking too */}
                  {sessionMode === 'classroom' && (
                    <button
                      className="hand-modal-btn allow"
                      onClick={() => { setStudentSpeaking(t.userId, true); dismiss(); }}
                    >
                      <Mic size={13} /> Allow speaking
                    </button>
                  )}
                  <button className="hand-modal-btn" onClick={dismiss}>Dismiss</button>
                </div>
                <button className="hand-modal-x" aria-label="Dismiss" onClick={dismiss}><X size={14} /></button>
              </div>
            );
          })}
        </div>
      )}

      {/* STUDENT: PERMISSION CHANGE MODAL */}
      {!isTutor && permissionModal && (
        <div className="permission-modal-backdrop" onClick={() => setPermissionModal(null)}>
          <div className={`permission-modal ${permissionModal.type}`} onClick={e => e.stopPropagation()}>
            <div className="permission-icon">
              {permissionModal.type === 'granted'
                ? <ShieldCheck size={32} color={IC.green} />
                : <ShieldOff size={32} color={IC.red} />}
            </div>
            <h3>
              {permissionModal.type === 'granted' ? 'You can draw now!' : 'Write access removed'}
            </h3>
            <p>
              {permissionModal.type === 'granted'
                ? 'Your tutor gave you permission to write on the whiteboard. Try drawing something!'
                : 'Your tutor set you to view-only. You can still watch and use chat.'}
            </p>
            <button className="permission-ok-btn" onClick={() => setPermissionModal(null)}>
              Got it
            </button>
          </div>
        </div>
      )}

      {/* LEAVE CONFIRMATION MODAL */}
      {showLeaveConfirm && (
        <div className="leave-confirm-backdrop" onClick={() => setShowLeaveConfirm(false)}>
          <div className="leave-confirm-modal" onClick={e => e.stopPropagation()}>
            <div className="leave-confirm-icon">
              <LogOut size={28} color={IC.red} />
            </div>
            <h3>Leave session?</h3>
            <p>
              {isTutor
                ? 'Ending the session will disconnect all students. Are you sure?'
                : 'You will leave the whiteboard and chat. You can rejoin later.'}
            </p>
            <div className="leave-confirm-actions">
              <button className="btn-cancel" onClick={() => setShowLeaveConfirm(false)}>
                Stay
              </button>
              <button className="btn-confirm-leave" onClick={() => { setShowLeaveConfirm(false); endSession(); }}>
                Leave
              </button>
            </div>
          </div>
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
              <span className="session-participants">
                <Users size={14} color={IC.blue} /> {participants.length}
                {/* ✅ CLASSROOM: show cap */}
                {sessionMode === 'classroom' && ` / ${CLASSROOM_MAX_TOTAL}`}
              </span>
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
          <button className="btn-end" onClick={() => setShowLeaveConfirm(true)} disabled={sessionEnded}>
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

          <div className="whiteboard-area" style={{ height: '100%' }}>
            <div className="whiteboard-header">
              <h4>
                <Pencil size={15} color={IC.violet} className="ic-inline" /> Interactive Whiteboard{' '}
                {!isTutorUser && (canDraw
                  ? <span style={{ fontSize: '11px', color: IC.green }}>(You can draw)</span>
                  : <span style={{ fontSize: '11px', color: IC.red }}>(View Only)</span>)}
              </h4>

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
                {canDraw && (
                  <>
                    {renderTool('pen', Pencil, IC.violet, 'Pen')}
                    {renderTool('highlighter', Highlighter, IC.amber, 'Highlighter')}
                    {isTutorUser && renderTool('eraser', Eraser, IC.pink, 'Eraser')}
                    {renderTool('line', Minus, IC.cyan, 'Line')}
                    {renderTool('arrow', ArrowUpRight, IC.blue, 'Arrow')}
                    {renderTool('rect', Square, IC.green, 'Rectangle')}
                    {renderTool('ellipse', Circle, IC.green, 'Ellipse')}
                    {renderTool('text', Type, IC.amber, 'Text')}
                    {renderTool('laser', Crosshair, IC.red, 'Laser pointer')}
                    {isTutorUser && (
                      <input type="color" value={selectedColor} onChange={(e) => setSelectedColor(e.target.value)} className="color-picker" title="Color" />
                    )}
                    <select value={strokeWidth} onChange={(e) => setStrokeWidth(Number(e.target.value))} className="stroke-select">
                      <option value={2}>Thin</option><option value={4}>Medium</option><option value={6}>Thick</option>
                    </select>
                    {isTutorUser && !sharedDoc && (
                      <select value={boardBg} onChange={(e) => changeBackground(e.target.value)} className="stroke-select" title="Board background">
                        <option value="plain">Plain</option>
                        <option value="grid">Graph paper</option>
                        <option value="lined">Lined paper</option>
                      </select>
                    )}
                    <button className="tool-btn" onClick={undo} title="Undo"><Undo2 size={16} color={IC.blue} /></button>
                    <button className="tool-btn" onClick={redo} title="Redo"><Redo2 size={16} color={IC.cyan} /></button>
                    <button className="tool-btn clear" onClick={clearWhiteboard} title={isTutorUser ? 'Clear this page' : 'Clear my writing'}><Trash2 size={16} color={IC.red} /></button>
                  </>
                )}
                <button className="tool-btn" onClick={exportPng} title="Save this page as an image">
                  <Download size={16} color={IC.cyan} />
                </button>
                <button className="tool-btn" onClick={() => setIsFullscreen(!isFullscreen)} title="Toggle Fullscreen">
                  {isFullscreen ? <Minimize2 size={16} color={IC.green} /> : <Maximize2 size={16} color={IC.green} />}
                </button>
              </div>
            </div>

            {shareError && <div className="slide-error" role="alert">{shareError}</div>}

            <div ref={wrapperRef} className={`whiteboard-wrapper ${sharedDoc ? 'has-doc' : ''}`}>
              <div
                className={`slide-stage ${stage.fit ? 'fit' : ''}`}
                style={{ width: stage.w, height: stage.h, ...(sharedDoc ? {} : bgCss(boardBg, stagePxW)) }}
              >
                {sharedDoc && sharedDoc.kind !== 'image' && <canvas ref={pdfCanvasRef} className="pdf-canvas" />}
                {sharedDoc?.kind === 'image' && (
                  <img
                    ref={shareImgRef}
                    key={sharedDoc.url}
                    src={sharedDoc.url}
                    alt={sharedDoc.name || 'Shared image'}
                    crossOrigin="anonymous"
                    className="pdf-canvas shared-image"
                    draggable={false}
                    onLoad={(e) => {
                      const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
                      if (w && h) setPageAspect(w / h);
                      setPdfLoading(false);
                    }}
                    onError={() => {
                      setPdfLoading(false);
                      setShareError('Could not load that image.');
                    }}
                  />
                )}
                <canvas
                  ref={canvasRef}
                  className="draw-canvas"
                  onPointerDown={startDrawing}
                  onPointerMove={draw}
                  onPointerUp={stopDrawing}
                  onPointerCancel={stopDrawing}
                  onPointerLeave={handlePointerLeave}
                  style={{ cursor: canDraw ? (currentTool === 'text' ? 'text' : 'crosshair') : 'default', background: 'transparent' }}
                />

                {Object.entries(lasers).map(([id, l]) => (
                  <div
                    key={id}
                    className="laser-dot"
                    style={{
                      left: `${l.x * 100}%`,
                      top: `${l.y * 100}%`,
                      background: l.color,
                      boxShadow: `0 0 12px 4px ${l.color}`
                    }}
                  >
                    {l.name && <span className="laser-name" style={{ background: l.color }}>{l.name}</span>}
                  </div>
                ))}

                {textDraft && canDraw && (
                  <input
                    ref={textInputRef}
                    className="board-text-input"
                    value={textDraft.value}
                    placeholder="Type here"
                    onChange={(e) => setTextDraft({ ...textDraftRef.current, value: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') { e.preventDefault(); commitText(); }
                      if (e.key === 'Escape') { e.preventDefault(); setTextDraft(null); }
                    }}
                    onBlur={() => {
                      const d = textDraftRef.current;
                      if (!d) return;
                      if (Date.now() - d.t0 < 250) { textInputRef.current?.focus(); return; }
                      commitText();
                    }}
                    style={{
                      left: `${textDraft.p.x * 100}%`,
                      top: `${textDraft.p.y * 100}%`,
                      color: inkColorNow,
                      fontSize: `${(12 + strokeWidth * 4) * (stagePxW / STROKE_BASE_WIDTH)}px`
                    }}
                  />
                )}
              </div>

              {sharedDoc && pdfLoading && (
                <div className="slide-loading">Loading slides…</div>
              )}

              {sharedDoc && sharedDoc.kind !== 'image' && (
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
            <button className="dock-btn leave-btn" onClick={() => setShowLeaveConfirm(true)} disabled={sessionEnded} title="Leave Session">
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
                participants.map(p => {
                  const isStudentRow = p.role !== 'tutor';
                  const mayDraw = allowedIds.includes(p.userId);
                  return (
                    <div key={p.userId} className="participant-item">
                      <span className="status-dot online"></span>
                      <span>{p.name || (p.userId ? p.userId.slice(0, 8) : 'User')}</span>
                      {isStudentRow && (
                        <span
                          className="color-dot"
                          title="Ink colour"
                          style={{ background: getAuthorColor(p.userId) }}
                        ></span>
                      )}
                      <span className="role-badge">{p.role === 'tutor' ? 'Tutor' : 'Student'}</span>
                      {isTutorUser && isStudentRow && p.userId !== userId && (
                        <>
                          <button
                            type="button"
                            className={`perm-btn ${mayDraw ? 'on' : ''}`}
                            onClick={() => togglePermission(p.userId)}
                            title={mayDraw ? 'Drawing allowed. Click to make view only' : 'View only. Click to allow drawing'}
                            aria-pressed={mayDraw}
                          >
                            {mayDraw ? <Pencil size={13} color={IC.green} /> : <Eye size={13} color={IC.slate} />}
                          </button>
                          {/* ✅ CLASSROOM: mic toggle */}
                          {sessionMode === 'classroom' && (
                            <button
                              type="button"
                              className={`perm-btn ${p.audioEnabled ? 'on' : ''}`}
                              onClick={() => setStudentSpeaking(p.userId, !p.audioEnabled)}
                              title={p.audioEnabled ? 'Mic on. Click to mute' : 'Muted. Click to allow speaking'}
                              aria-pressed={p.audioEnabled}
                            >
                              {p.audioEnabled
                                ? <Mic size={13} color={IC.green} />
                                : <MicOff size={13} color={IC.red} />}
                            </button>
                          )}
                        </>
                      )}
                      {!p.audioEnabled && <MicOff size={14} color={IC.red} />}
                    </div>
                  );
                })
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

                  if (msg.type === 'file') {
                    const f = parseFileMsg(msg);
                    if (!f) return null;
                    const FileIcon = f.kind === 'image' ? ImageIcon : FileText;
                    const canShow = isTutor && (f.kind === 'pdf' || f.kind === 'image');
                    return (
                      <div key={msg.id} className={`msg-wrapper ${isMe ? 'outgoing' : 'incoming'}`}>
                        {/* ✅ CLASSROOM: always show names in classroom */}
                        {!isMe && showSenderNames && (
                          <div className="sender-name">
                            <span className="color-dot" style={{ background: getSenderColor(msg.sender_name) }}></span>
                            {msg.sender_name}
                          </div>
                        )}
                        <div className="file-card">
                          {f.kind === 'image' && (
                            <a href={f.url} target="_blank" rel="noopener noreferrer">
                              <img className="file-card-thumb" src={f.url} alt={f.name} loading="lazy" />
                            </a>
                          )}
                          <div className="file-card-row">
                            <FileIcon size={18} color={IC.blue} />
                            <div className="file-card-info">
                              <span className="file-card-name" title={f.name}>{f.name}</span>
                              <span className="file-card-size">{formatBytes(f.size)}</span>
                            </div>
                          </div>
                          <div className="file-card-actions">
                            <a className="file-card-btn" href={f.url} target="_blank" rel="noopener noreferrer">
                              <ExternalLink size={13} /> Open
                            </a>
                            {canShow && (
                              <button
                                type="button"
                                className="file-card-btn primary"
                                onClick={() => shareFileOnScreen(f)}
                                disabled={sharingUrl === f.url}
                              >
                                {sharingUrl === f.url
                                  ? <Loader2 size={13} className="spin" />
                                  : <Presentation size={13} />} Share on screen
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="time">
                          {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={msg.id} className={`msg-wrapper ${isMe ? 'outgoing' : 'incoming'}`}>
                      {/* ✅ CLASSROOM: always show names in classroom */}
                      {!isMe && showSenderNames && (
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

              {chatError && <div className="chat-error">{chatError}</div>}
              {chatUploading && (
                <div className="chat-uploading"><Loader2 size={13} className="spin ic-inline" /> Uploading file…</div>
              )}

              <form onSubmit={sendMessage} className="chat-input-area">
                <button type="button" className="emoji-btn chat-icon-btn" onClick={() => setShowEmojiPicker(!showEmojiPicker)} title="Emoji" aria-label="Emoji">
                  <Smile size={26} color={IC.amber} />
                </button>
                <input
                  ref={chatFileInputRef}
                  type="file"
                  accept={ACCEPT_CHAT_FILES}
                  onChange={handleChatFilePicked}
                  style={{ display: 'none' }}
                />
                <button
                  type="button"
                  className="emoji-btn chat-icon-btn"
                  onClick={() => chatFileInputRef.current?.click()}
                  disabled={chatUploading}
                  title={`Send a file (PDF, image, Word, PowerPoint, Excel, up to ${MAX_CHAT_FILE_MB} MB)`}
                  aria-label="Attach a file"
                >
                  <Paperclip size={26} color={IC.cyan} />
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
