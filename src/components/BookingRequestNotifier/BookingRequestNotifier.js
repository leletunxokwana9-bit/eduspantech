// src/components/BookingRequestNotifier/BookingRequestNotifier.js
// Mount ONCE, globally (inside <Router>, outside <Routes>). Renders nothing for non-tutors.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  BellRing,
  CalendarClock,
  Timer,
  BookOpen,
  MessageSquareText,
  Check,
  X,
  Eye,
  Loader2,
  UserRound,
  Inbox
} from 'lucide-react';
import notificationService from '../../services/notificationService';
import { authService } from '../../services/authService';
import './BookingRequestNotifier.css';

const POLL_MS = 12000;
const TUTOR_DASHBOARD_PATH = '/tutor-dashboard'; // change if your route differs

const isTutorUser = (user) =>
  !!user && (user.role === 'tutor' || user.is_tutor === true || user.isTutor === true);

const parseMeta = (n) => {
  let meta = n?.metadata;
  if (typeof meta === 'string') {
    try {
      meta = JSON.parse(meta);
    } catch {
      meta = {};
    }
  }
  return meta || {};
};

const formatWhen = (value) => {
  if (!value) return 'Time not specified';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit'
  }).format(d);
};

const formatDuration = (mins) => {
  const m = Number(mins) || 60;
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
};

const timeAgo = (value) => {
  const diff = Math.max(0, Date.now() - new Date(value).getTime());
  const min = Math.round(diff / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
};

// Short two-tone chime. Silently does nothing if the browser blocks audio.
const playChime = () => {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    [880, 1175].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.15, now + i * 0.16 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.16 + 0.25);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.16);
      osc.stop(now + i * 0.16 + 0.3);
    });
    setTimeout(() => ctx.close && ctx.close(), 900);
  } catch {
    /* ignore */
  }
};

const BookingRequestNotifier = () => {
  const navigate = useNavigate();
  const [user, setUser] = useState(() => authService.getCurrentUser());
  const [items, setItems] = useState([]); // all unread booking requests
  const [popupId, setPopupId] = useState(null); // notification currently in popup
  const [panelOpen, setPanelOpen] = useState(false);
  const [busy, setBusy] = useState(null); // 'accept' | 'decline' | null
  const [error, setError] = useState('');

  const announced = useRef(new Set()); // ids already popped up (don't pop again)
  const firstLoad = useRef(true);
  const acceptRef = useRef(null);
  const bellRef = useRef(null);

  const isTutor = isTutorUser(user);

  // Follow login / logout / token refresh
  useEffect(() => {
    const sync = () => setUser(authService.getCurrentUser());
    window.addEventListener('auth:login', sync);
    window.addEventListener('auth:logout', sync);
    window.addEventListener('auth:refreshed', sync);
    return () => {
      window.removeEventListener('auth:login', sync);
      window.removeEventListener('auth:logout', sync);
      window.removeEventListener('auth:refreshed', sync);
    };
  }, []);

  // Reset when the account changes
  useEffect(() => {
    announced.current = new Set();
    firstLoad.current = true;
    setItems([]);
    setPopupId(null);
    setPanelOpen(false);
  }, [user?.id]);

  const poll = useCallback(async () => {
    const res = await notificationService.fetchBookingRequests();
    if (!res.ok) return;
    const list = res.data?.notifications || [];
    setItems(list);

    const fresh = list.filter((n) => !announced.current.has(n.id));
    if (fresh.length) {
      fresh.forEach((n) => announced.current.add(n.id));
      // Missed requests (from when the tutor was offline) pop up too, oldest first.
      setPopupId((current) => current ?? fresh[fresh.length - 1].id);
      if (!firstLoad.current) {
        playChime();
        if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
      }
    }
    firstLoad.current = false;
  }, []);

  // Polling: pauses while the tab is hidden, refreshes instantly when it returns
  useEffect(() => {
    if (!isTutor) return undefined;
    let timer = null;

    const start = () => {
      stop();
      timer = setInterval(poll, POLL_MS);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    const onVisibility = () => {
      if (document.hidden) {
        stop();
      } else {
        poll();
        start();
      }
    };

    poll();
    start();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', poll);
    window.addEventListener('focus', poll);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', poll);
      window.removeEventListener('focus', poll);
    };
  }, [isTutor, poll]);

  // Show the count in the browser tab, so it is visible even in another tab
  useEffect(() => {
    if (!isTutor) return undefined;
    const base = document.title.replace(/^\(\d+\)\s*/, '');
    document.title = items.length ? `(${items.length}) ${base}` : base;
    return () => {
      document.title = base;
    };
  }, [items.length, isTutor]);

  const current = useMemo(() => items.find((n) => n.id === popupId) || null, [items, popupId]);

  // If the current popup vanished (handled elsewhere), move to the next waiting one
  useEffect(() => {
    if (popupId && !current) setPopupId(null);
  }, [popupId, current]);

  // Focus + scroll lock + Escape while the popup is open
  useEffect(() => {
    if (!current) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const t = setTimeout(() => acceptRef.current && acceptRef.current.focus(), 50);
    const onKey = (e) => {
      if (e.key === 'Escape') later();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id]);

  // Close the panel on outside click
  useEffect(() => {
    if (!panelOpen) return undefined;
    const onDown = (e) => {
      if (bellRef.current && !bellRef.current.contains(e.target)) setPanelOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
    };
  }, [panelOpen]);

  const nextWaiting = (excludeId) => {
    const waiting = items.filter((n) => n.id !== excludeId && !announced.current.has(n.id));
    return waiting.length ? waiting[waiting.length - 1].id : null;
  };

  // "Later": hide the popup, request stays unread in the bell
  function later() {
    if (!current) return;
    setError('');
    setPopupId(nextWaiting(current.id));
  }

  const removeItem = (id) => setItems((prev) => prev.filter((n) => n.id !== id));

  const handleDecision = async (kind) => {
    if (!current || busy) return;
    const meta = parseMeta(current);
    if (!meta.session_id) {
      setError('This request has no session attached.');
      return;
    }
    setBusy(kind);
    setError('');

    const res =
      kind === 'accept'
        ? await notificationService.acceptSession(meta.session_id)
        : await notificationService.declineSession(meta.session_id);

    if (!res.ok) {
      setBusy(null);
      setError(
        res.networkError
          ? 'No connection. Check your internet and try again.'
          : res.data?.error || res.data?.message || 'Something went wrong. Please try again.'
      );
      return;
    }

    await notificationService.markRead(current.id);
    const doneId = current.id;
    removeItem(doneId);
    setBusy(null);
    setPopupId(nextWaiting(doneId));
    window.dispatchEvent(new CustomEvent('sessions:changed', { detail: { id: meta.session_id } }));
  };

  const handleView = async () => {
    if (!current) return;
    notificationService.markRead(current.id);
    removeItem(current.id);
    setPopupId(nextWaiting(current.id));
    navigate(TUTOR_DASHBOARD_PATH);
  };

  const openFromPanel = (n) => {
    announced.current.add(n.id);
    setPanelOpen(false);
    setError('');
    setPopupId(n.id);
  };

  if (!isTutor) return null;

  const meta = current ? parseMeta(current) : {};
  const count = items.length;

  return (
    <div className="brn-root">
      {/* ---- Bell ---- */}
      <div className="brn-bell-wrap" ref={bellRef}>
        <button
          type="button"
          className={`brn-bell ${count ? 'has-unread' : ''}`}
          onClick={() => setPanelOpen((o) => !o)}
          aria-label={count ? `${count} new booking requests` : 'Booking requests'}
          aria-expanded={panelOpen}
        >
          {count ? <BellRing className="brn-bell-icon" /> : <Bell className="brn-bell-icon" />}
          {count > 0 && <span className="brn-badge">{count > 9 ? '9+' : count}</span>}
        </button>

        {panelOpen && (
          <div className="brn-panel" role="dialog" aria-label="Booking requests">
            <div className="brn-panel-head">
              <span>Booking requests</span>
              <button
                type="button"
                className="brn-icon-btn"
                onClick={() => setPanelOpen(false)}
                aria-label="Close"
              >
                <X className="brn-icon-md" />
              </button>
            </div>

            {count === 0 ? (
              <div className="brn-empty">
                <Inbox className="brn-empty-icon" />
                <p>No pending requests</p>
              </div>
            ) : (
              <ul className="brn-list">
                {items.map((n) => {
                  const m = parseMeta(n);
                  return (
                    <li key={n.id}>
                      <button type="button" className="brn-row" onClick={() => openFromPanel(n)}>
                        <span className="brn-avatar brn-avatar-sm">
                          {m.student_avatar ? (
                            <img src={m.student_avatar} alt="" />
                          ) : (
                            <UserRound className="brn-icon-md" />
                          )}
                        </span>
                        <span className="brn-row-text">
                          <strong>{m.student_name || 'A student'}</strong>
                          <span>
                            {formatWhen(m.date)} · {formatDuration(m.duration)}
                          </span>
                        </span>
                        <span className="brn-row-ago">{timeAgo(n.created_at)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* ---- Interruptive popup ---- */}
      {current && (
        <div className="brn-overlay" onClick={later}>
          <div
            className="brn-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="brn-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="brn-handle" aria-hidden="true" />

            <div className="brn-header">
              <span className="brn-avatar">
                {meta.student_avatar ? (
                  <img src={meta.student_avatar} alt="" />
                ) : (
                  <UserRound className="brn-icon-lg" />
                )}
              </span>
              <div className="brn-header-text">
                <span className="brn-eyebrow">
                  <BellRing className="brn-icon-sm" /> New booking request
                </span>
                <h2 id="brn-title">{meta.student_name || 'A student'}</h2>
              </div>
              <button type="button" className="brn-icon-btn" onClick={later} aria-label="Decide later">
                <X className="brn-icon-md" />
              </button>
            </div>

            <ul className="brn-details">
              <li>
                <CalendarClock className="brn-detail-icon brn-c-blue" />
                <div>
                  <span className="brn-label">When</span>
                  <span className="brn-value">{formatWhen(meta.date)}</span>
                </div>
              </li>
              <li>
                <Timer className="brn-detail-icon brn-c-amber" />
                <div>
                  <span className="brn-label">Duration</span>
                  <span className="brn-value">{formatDuration(meta.duration)}</span>
                </div>
              </li>
              <li>
                <BookOpen className="brn-detail-icon brn-c-green" />
                <div>
                  <span className="brn-label">Topic</span>
                  <span className="brn-value">{meta.topic || 'Not specified'}</span>
                </div>
              </li>
              {meta.notes ? (
                <li>
                  <MessageSquareText className="brn-detail-icon brn-c-purple" />
                  <div>
                    <span className="brn-label">Note from student</span>
                    <span className="brn-value brn-note">{meta.notes}</span>
                  </div>
                </li>
              ) : null}
            </ul>

            {count > 1 && <div className="brn-queue">{count - 1} more waiting</div>}
            {error && (
              <div className="brn-error" role="alert">
                {error}
              </div>
            )}

            <div className="brn-actions">
              <button
                type="button"
                ref={acceptRef}
                className="brn-btn brn-btn-accept"
                onClick={() => handleDecision('accept')}
                disabled={!!busy}
              >
                {busy === 'accept' ? (
                  <Loader2 className="brn-icon-md brn-spin" />
                ) : (
                  <Check className="brn-icon-md" />
                )}
                Accept
              </button>
              <button
                type="button"
                className="brn-btn brn-btn-decline"
                onClick={() => handleDecision('decline')}
                disabled={!!busy}
              >
                {busy === 'decline' ? (
                  <Loader2 className="brn-icon-md brn-spin" />
                ) : (
                  <X className="brn-icon-md" />
                )}
                Decline
              </button>
              <button
                type="button"
                className="brn-btn brn-btn-view"
                onClick={handleView}
                disabled={!!busy}
              >
                <Eye className="brn-icon-md" />
                View
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BookingRequestNotifier;
