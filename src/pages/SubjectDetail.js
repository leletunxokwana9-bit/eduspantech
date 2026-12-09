// src/pages/SubjectDetail.js
import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useHomeData } from '../hooks/useHomeData';
import { authService } from '../services/authService';
import { useSound } from '../context/SoundContext';
import { Calendar, Clock, Users, CheckCircle, Video } from 'lucide-react';
import './SubjectDetail.css';

import { API_BASE_URL } from '../services/api';

const slugify = (s) =>
  String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const formatYearRange = (min, max) => {
  if (!min && !max) return null;
  if (min && max && min !== max) return `${min}–${max}`;
  return String(min || max);
};

const SubjectDetail = () => {
  const { subjectName } = useParams();
  const navigate = useNavigate();
  const { data, loading: homeLoading, error: homeError } = useHomeData();
  const [activeTab, setActiveTab] = useState('overview');
  const [isEnrolling, setIsEnrolling] = useState(false);
  const [enrollmentStatus, setEnrollmentStatus] = useState(null);
  const [user, setUser] = useState(null);
  const [subscription, setSubscription] = useState(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState(null);

  // ===== SUBJECT LOOKUP STATE =====
  const [fetchedSubjects, setFetchedSubjects] = useState([]);
  const [lookedUpFor, setLookedUpFor] = useState(null);
  const subjectLookupDone = lookedUpFor === subjectName;

  // ===== CONTENT TREE STATE =====
  const [contentTree, setContentTree] = useState({ topics: [], subjectResources: [] });
  const [contentLoading, setContentLoading] = useState(true);
  const [contentError, setContentError] = useState(null);
  const [contentReload, setContentReload] = useState(0);
  const [expandedTopics, setExpandedTopics] = useState({});
  const [activeResource, setActiveResource] = useState(null);

  // ===== PAPERS STATE =====
  const [papers, setPapers] = useState([]);
  const [papersLoading, setPapersLoading] = useState(false);
  const [papersError, setPapersError] = useState(null);
  const [papersReload, setPapersReload] = useState(0);
  const [papersYear, setPapersYear] = useState('all');
  const [papersSession, setPapersSession] = useState('all');

  // ===== CLASSROOMS STATE =====
  const [classrooms, setClassrooms] = useState([]);
  const [classroomsLoading, setClassroomsLoading] = useState(false);
  const [bookingId, setBookingId] = useState(null);
  const [myBookings, setMyBookings] = useState({});

  const { playClick, playTabSwitch, playPageTransition, playEnrollSuccess, playEnrollFail, playAlreadyEnrolled, playEnrollComplete, playSubscriptionCreated, playSuccess, playNotification } = useSound();

  const homeSubjects = Array.isArray(data?.subjects) ? data.subjects : [];

  const findBySlug = (list) => list.find((item) => item?.slug && item.slug === subjectName);
  const findByName = (list) => list.find((item) => item?.name && (slugify(item.name) === subjectName || item.name === subjectName));

  const subject = findBySlug(homeSubjects) || findBySlug(fetchedSubjects) || findByName(homeSubjects) || findByName(fetchedSubjects);

  const getSubscriptionFromToken = () => {
    const token = localStorage.getItem('accessToken');
    if (!token) return null;
    try {
      const tokenParts = token.split('.');
      if (tokenParts.length === 3) {
        const payload = JSON.parse(atob(tokenParts[1]));
        return {
          tier: payload.subscriptionTier || payload.tier || null,
          status: payload.subscriptionStatus || 'active',
          subscriptionTier: payload.subscriptionTier || payload.tier || null,
          subscriptionStatus: payload.subscriptionStatus || 'active'
        };
      }
    } catch (error) {}
    return null;
  };

  useEffect(() => {
    const checkAuth = async () => {
      setIsCheckingAuth(true);
      const isAuthenticated = authService.isAuthenticated();
      if (isAuthenticated) {
        try {
          const tokenSubscription = getSubscriptionFromToken();
          if (tokenSubscription) setSubscription(tokenSubscription);
          const userData = await authService.getCurrentUserWithSubscription();
          if (userData) {
            setUser(userData);
            if (userData.subscription) setSubscription(userData.subscription);
          } else {
            const fallbackUser = await authService.getCurrentUser();
            if (fallbackUser) setUser(fallbackUser);
          }
        } catch (error) { authService.logout(); }
      }
      setIsCheckingAuth(false);
    };
    checkAuth();
  }, []);

  useEffect(() => {
    if (homeLoading) return undefined;
    if (subject) { setLookedUpFor(subjectName); return undefined; }
    let cancelled = false;
    (async () => {
      try {
        const token = localStorage.getItem('accessToken');
        const res = await fetch(`${API_BASE_URL}/content/subjects`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
        const json = await res.json();
        if (!cancelled && json.success && Array.isArray(json.subjects)) setFetchedSubjects(json.subjects);
      } catch (err) {}
      finally { if (!cancelled) setLookedUpFor(subjectName); }
    })();
    return () => { cancelled = true; };
  }, [homeLoading, subjectName, homeSubjects.length, subject?.id]);

  // ===== FETCH CONTENT & PAPERS =====
  useEffect(() => {
    if (!subject?.id) return undefined;
    let cancelled = false;
    (async () => {
      try {
        setContentLoading(true);
        setContentError(null);
        const token = localStorage.getItem('accessToken');
        const res = await fetch(`${API_BASE_URL}/content/subjects/${subject.id}/full`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok || json.success === false) {
          setContentError(json.error || json.message || `Could not load the content (error ${res.status}).`);
          setContentTree({ topics: [], subjectResources: [] });
          return;
        }
        const src = json.data || json;
        setContentTree({ topics: src.topics || [], subjectResources: src.subjectResources || src.subject_resources || [] });
      } catch (err) {
        if (!cancelled) setContentError("We couldn't reach the server. Please check your connection.");
      } finally { if (!cancelled) setContentLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [subject?.id, contentReload]);

  useEffect(() => {
    if (!subject?.id) return undefined;
    const homePapers = Array.isArray(data?.papers) ? data.papers : [];
    const scoped = homePapers.filter((p) => String(p.subject_id) === String(subject.id));
    if (scoped.length > 0) {
      setPapers(scoped);
      setPapersError(null);
      setPapersLoading(false);
      return undefined;
    }
    let cancelled = false;
    (async () => {
      try {
        setPapersLoading(true);
        setPapersError(null);
        const token = localStorage.getItem('accessToken');
        const res = await fetch(`${API_BASE_URL}/content/subjects/${subject.id}/full`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        const src = json.data || json;
        const list = Array.isArray(src.papers) ? src.papers : Array.isArray(src.subjectPapers) ? src.subjectPapers : [];
        setPapers(list.filter((p) => String(p.subject_id) === String(subject.id)));
      } catch (err) {
        if (!cancelled) setPapersError("We couldn't load past papers right now.");
      } finally { if (!cancelled) setPapersLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [subject?.id, data?.papers, papersReload]);

  // ===== FETCH CLASSROOMS =====
  useEffect(() => {
    if (!subject?.id) return undefined;
    let cancelled = false;

    (async () => {
      setClassroomsLoading(true);
      try {
        const res = await fetch(`${API_BASE_URL}/classrooms?subject_id=${subject.id}`);
        const json = await res.json();
        if (!cancelled && json.success) {
          setClassrooms(json.classrooms || []);
        }

        const token = localStorage.getItem('accessToken');
        if (token && !cancelled) {
          const myRes = await fetch(`${API_BASE_URL}/classrooms/mine/list`, {
            headers: { Authorization: `Bearer ${token}` }
          });
          if (myRes.ok) {
            const myData = await myRes.json();
            const bookedMap = {};
            (myData.bookings || []).forEach(b => {
              if (b.sessions?.id) bookedMap[b.sessions.id] = b.status;
            });
            setMyBookings(bookedMap);
          }
        }
      } catch (err) {
        console.error('Failed to load classrooms:', err);
      } finally {
        if (!cancelled) setClassroomsLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [subject?.id]);

  useEffect(() => {
    if (!homeLoading && subjectLookupDone && !subject) {
      playPageTransition();
      navigate('/subjects');
    }
  }, [homeLoading, subjectLookupDone, subject, navigate, playPageTransition]);

  const getCohortTier = () => {
    if (subject?.name === 'Algebra' || subject?.name === 'Geometry') return 'Tier 1';
    if (subject?.name === 'Calculus' || subject?.name === 'Statistics' || subject?.name === 'Trigonometry') return 'Tier 2';
    if (subject?.name === 'Differential Equations' || subject?.name === 'Linear Algebra' || subject?.name === 'Matrices') return 'Tier 3';
    return 'Tier 1';
  };

  const getRegion = () => {
    const regions = { 'Algebra': 'Global', 'Geometry': 'Global', 'Calculus': 'Global', 'Statistics': 'Global', 'Trigonometry': 'Global', 'Matrices': 'Global', 'Functions': 'Global', 'Financial Mathematics': 'South Africa', 'Differential Equations': 'Global', 'Linear Algebra': 'Global' };
    return regions[subject?.name] || 'Global';
  };

  const getAWSRegion = () => {
    const regions = { 'South Africa': 'af-south-1', 'USA': 'us-east-1', 'UK': 'eu-west-1', 'Australia': 'ap-southeast-2', 'Singapore': 'ap-southeast-1', 'Japan': 'ap-northeast-1', 'Brazil': 'sa-east-1' };
    return regions[getRegion()] || 'us-east-1';
  };

  const handleLoginRedirect = () => { playClick(); navigate('/login', { state: { from: `/subjects/${subjectName}` } }); };

  const LoginPrompt = () => (
    <div className="login-prompt-overlay" onClick={() => setShowLoginPrompt(false)}>
      <div className="login-prompt-modal" onClick={(e) => e.stopPropagation()}>
        <button className="login-prompt-close" onClick={() => setShowLoginPrompt(false)}>×</button>
        <div className="login-prompt-icon">🔒</div>
        <h3>Login Required</h3>
        <p>Please log in to enroll in <strong>{selectedSubject?.name || subject?.name}</strong>.</p>
        <div className="login-prompt-actions">
          <button className="login-prompt-btn" onClick={handleLoginRedirect}>Login Now →</button>
          <button className="login-prompt-cancel" onClick={() => setShowLoginPrompt(false)}>Cancel</button>
        </div>
        <p className="login-prompt-register">Don't have an account? <span onClick={() => navigate('/register')}>Register here</span></p>
      </div>
    </div>
  );

  const handleEnroll = async () => {
    playClick();
    if (!authService.isAuthenticated()) { setSelectedSubject(subject); setShowLoginPrompt(true); playNotification(); return; }
    if (isCheckingAuth) return;
    setIsEnrolling(true);
    setEnrollmentStatus(null);
    try {
      const subjectId = subject.id;
      const token = localStorage.getItem('accessToken');
      if (!token) { playEnrollFail(); setEnrollmentStatus({ type: 'error', message: 'Please login again to enroll.', action: 'login' }); setIsEnrolling(false); return; }
      const subscriptionFromToken = getSubscriptionFromToken();
      if (!subscriptionFromToken || !subscriptionFromToken.tier) { playEnrollFail(); setEnrollmentStatus({ type: 'error', message: 'You need an active subscription to enroll. Please subscribe first.', action: 'upgrade' }); setIsEnrolling(false); return; }
      const tier = subscriptionFromToken.tier;
      if (tier === 'TIER_SILVER' || tier === 'Silver' || tier === 'Tier_Silver') {
        playNotification();
        setEnrollmentStatus({ type: 'warning', message: 'Silver tier provides archive access only. Upgrade to Gold for live sessions.', action: 'upgrade' });
      }
      const enrollmentResponse = await fetch(`${API_BASE_URL}/content/subjects/${subjectId}/enroll`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` } });
      if (enrollmentResponse.ok) {
        playEnrollSuccess(); setTimeout(() => playEnrollComplete(), 300); setTimeout(() => playSubscriptionCreated(), 600);
        setEnrollmentStatus({ type: 'success', message: `✅ Successfully enrolled in ${subject.name}! You now have access to all materials.`, action: 'dashboard' });
        setTimeout(() => { playSuccess(); navigate('/dashboard'); }, 2000);
      } else if (enrollmentResponse.status === 400) {
        const errorData = await enrollmentResponse.json();
        if (errorData.error && errorData.error.toLowerCase().includes('already enrolled')) {
          playAlreadyEnrolled(); setEnrollmentStatus({ type: 'info', message: `ℹ️ You are already enrolled in ${subject.name}. You can access all materials from your dashboard.`, action: 'dashboard' });
        } else {
          playEnrollFail(); setEnrollmentStatus({ type: 'error', message: errorData.error || 'Failed to enroll. Please try again.', action: 'retry' });
        }
      } else if (enrollmentResponse.status === 401) {
        playEnrollFail(); setEnrollmentStatus({ type: 'error', message: 'Session expired. Please login again.', action: 'login' });
      } else {
        const errorData = await enrollmentResponse.json();
        playEnrollFail(); setEnrollmentStatus({ type: 'error', message: errorData.error || 'Failed to enroll. Please try again.', action: 'retry' });
      }
    } catch (error) {
      playEnrollFail(); setEnrollmentStatus({ type: 'error', message: 'An error occurred during enrollment. Please try again.', action: 'retry' });
    } finally { setIsEnrolling(false); }
  };

  const handleEnrollmentAction = () => {
    if (!enrollmentStatus) return;
    playClick();
    switch (enrollmentStatus.action) {
      case 'upgrade': playPageTransition(); navigate('/pricing'); break;
      case 'login': playPageTransition(); navigate('/login', { state: { redirect: `/subjects/${subjectName}` } }); break;
      case 'schedule': playTabSwitch(); setActiveTab('schedule'); setEnrollmentStatus(null); break;
      case 'dashboard': playPageTransition(); navigate('/dashboard'); break;
      case 'subjects': playPageTransition(); navigate('/subjects'); break;
      case 'prereqs': setEnrollmentStatus(null); break;
      case 'retry': setEnrollmentStatus(null); handleEnroll(); break;
      default: setEnrollmentStatus(null);
    }
  };

  const getResourceIcon = (type) => ({ video: '🎬', pdf: '📄', practice: '✏️', guide: '📖', quiz: '📝', link: '🔗' }[type] || '📎');
  const handleResourceClick = (resource) => { playClick(); setActiveResource(resource); };
  const toggleTopic = (topicId) => { playClick(); setExpandedTopics(prev => ({ ...prev, [topicId]: prev[topicId] === false ? true : false })); };

  const renderResourceViewer = (r) => {
    if (r.type === 'video' && r.youtube_id) {
      return <div className="sd-viewer-embed"><iframe src={`https://www.youtube.com/embed/${r.youtube_id}`} title={r.name} frameBorder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen /></div>;
    }
    if (r.type === 'pdf') {
      return <div className="sd-viewer-embed"><iframe src={r.url} title={r.name} /><a href={r.url} target="_blank" rel="noopener noreferrer" className="sd-open-link">📄 Open in new tab</a></div>;
    }
    return <a href={r.url} target="_blank" rel="noopener noreferrer" className="sd-open-link">🔗 Open Resource</a>;
  };

  const papersYears = useMemo(() => Array.from(new Set(papers.map((p) => p.year).filter(Boolean))).sort((a, b) => b - a), [papers]);
  const papersSessions = useMemo(() => Array.from(new Set(papers.map((p) => p.session).filter(Boolean))), [papers]);
  const filteredPapers = useMemo(() => papers.filter((p) => {
    if (papersYear !== 'all' && String(p.year) !== String(papersYear)) return false;
    if (papersSession !== 'all' && p.session !== papersSession) return false;
    return true;
  }), [papers, papersYear, papersSession]);

  const papersByYear = useMemo(() => {
    const map = {};
    filteredPapers.forEach((p) => { const key = p.year || 'Undated'; (map[key] = map[key] || []).push(p); });
    Object.values(map).forEach((arr) => arr.sort((a, b) => (b.year || 0) - (a.year || 0)));
    return map;
  }, [filteredPapers]);

  const handleTabSwitch = (tabId) => { if (activeTab !== tabId) { playTabSwitch(); setActiveTab(tabId); } };

  const tabs = [
    { id: 'overview', label: '📋 Overview' },
    { id: 'topics', label: '📚 Topics & Content' },
    { id: 'papers', label: '📝 Past Papers' },
    { id: 'classrooms', label: '🎥 Live Classes' },
    { id: 'schedule', label: '🕐 Schedule' }
  ];

  if (homeLoading || isCheckingAuth || !subjectLookupDone) {
    return <div className="subject-detail-container loading"><div className="loading-spinner"></div><p>{isCheckingAuth ? 'Checking your account...' : 'Loading subject details...'}</p></div>;
  }

  if (homeError) {
    return <div className="subject-detail-container error"><div className="error-icon">⚠️</div><h2>Error loading subject</h2><p>{homeError}</p><button className="retry-button" onClick={() => window.location.reload()}>Try Again</button></div>;
  }

  if (!subject) {
    return <div className="subject-detail-container error"><div className="error-icon">🔍</div><h2>Subject Not Found</h2><p>The subject you're looking for doesn't exist.</p><button className="retry-button" onClick={() => navigate('/subjects')}>Back to Subjects</button></div>;
  }

  const resourceCount = contentTree.topics.reduce((total, topic) => total + (topic.resources?.length || 0) + (topic.subtopics?.reduce((subTotal, sub) => subTotal + (sub.resources?.length || 0), 0) || 0), 0) + contentTree.subjectResources.length;
  const topicCount = contentTree.topics.length;
  const paperRange = formatYearRange(...(() => { const years = papers.map((p) => p.year).filter(Boolean); if (years.length === 0) return [null, null]; return [Math.min(...years), Math.max(...years)]; })());

  return (
    <main className="subject-detail-container sd-redesign">
      {showLoginPrompt && <LoginPrompt />}

      <div className="sd-page-shell">
        <div className="sd-breadcrumbs">
          <button type="button" onClick={() => navigate('/subjects')}>Subjects</button>
          <span>/</span>
          <span>{subject.name}</span>
        </div>

        <section className="sd-hero">
          <div className="sd-hero-copy">
            <div className="sd-eyebrow">YOUR LEARNING SPACE</div>
            <h1>{subject.name}</h1>
            <p>{subject.longDescription || subject.long_description || subject.description || 'Explore the learning materials and curriculum for this subject.'}</p>
            <div className="sd-hero-meta">
              <span>{getCohortTier()}</span>
              <span>{getRegion()}</span>
              <span>{getAWSRegion()}</span>
            </div>
          </div>
          <div className="sd-hero-actions">
            <button type="button" className="sd-enrol-button" onClick={handleEnroll} disabled={isEnrolling}>
              {isEnrolling ? 'Enrolling…' : 'Enrol in subject'} <span aria-hidden="true">→</span>
            </button>
            <button type="button" className="sd-back-button" onClick={() => { playClick(); navigate('/subjects'); }}>Browse subjects</button>
          </div>
          <div className="sd-hero-mark" aria-hidden="true">{subject.icon || '✦'}</div>
        </section>

        {enrollmentStatus && (
          <div className={`enrollment-status ${enrollmentStatus.type}`} role="status">
            <p>{enrollmentStatus.message}</p>
            {(['upgrade','login','schedule','dashboard','subjects','retry'].includes(enrollmentStatus.action)) && (
              <button type="button" className="enrollment-action-btn" onClick={handleEnrollmentAction}>
                {enrollmentStatus.action === 'upgrade' && 'Upgrade plan →'}
                {enrollmentStatus.action === 'login' && 'Log in →'}
                {enrollmentStatus.action === 'schedule' && 'View schedule →'}
                {enrollmentStatus.action === 'dashboard' && 'Go to dashboard →'}
                {enrollmentStatus.action === 'subjects' && 'Browse subjects →'}
                {enrollmentStatus.action === 'retry' && 'Try again →'}
              </button>
            )}
          </div>
        )}

        {user && subscription && (
          <section className="sd-account-strip">
            <div className="sd-account-indicator"><span /> ACCOUNT PLAN</div>
            <strong>{subscription.tier || subscription.subscriptionTier || 'Subscription'}</strong>
            <span>{subscription.status || subscription.subscriptionStatus || 'Active'}</span>
            {(subscription.tier === 'TIER_SILVER' || subscription.tier === 'Silver' || subscription.tier === 'Tier_Silver') && (
              <button type="button" onClick={() => navigate('/pricing')}>Explore live-session plans</button>
            )}
          </section>
        )}

        {!user && !isCheckingAuth && (
          <div className="sd-signin-note">
            <span>Already have an account?</span>
            <button type="button" onClick={() => { playClick(); setShowLoginPrompt(true); }}>Log in to enrol</button>
          </div>
        )}

        <section className="sd-learning-overview">
          <div className="sd-section-heading">
            <div>
              <span className="sd-section-kicker">SUBJECT AT A GLANCE</span>
              <h2>Build your understanding</h2>
              <p>Everything published for this subject, organised in one learning space.</p>
            </div>
            <span className="sd-active-label"><i /> Subject page</span>
          </div>

          <div className="sd-stat-grid">
            <article className="sd-stat-card">
              <span className="sd-stat-icon">01</span>
              <div><strong>{contentLoading ? '—' : topicCount}</strong><span>Learning topics</span></div>
            </article>
            <article className="sd-stat-card">
              <span className="sd-stat-icon">02</span>
              <div><strong>{contentLoading ? '—' : resourceCount}</strong><span>Published resources</span></div>
            </article>
            <article className="sd-stat-card">
              <span className="sd-stat-icon">03</span>
              <div><strong>{papersLoading ? '—' : papers.length}</strong><span>Past papers{paperRange ? ` (${paperRange})` : ''}</span></div>
            </article>
            <article className="sd-stat-card">
              <span className="sd-stat-icon">04</span>
              <div><strong>{classroomsLoading ? '—' : classrooms.length}</strong><span>Live classes</span></div>
            </article>
          </div>
        </section>

        <section className="sd-workspace">
          <div className="sd-workspace-main">
            <div className="sd-tabs-header">
              <div>
                <span className="sd-section-kicker">COURSE WORKSPACE</span>
                <h2>Explore this subject</h2>
              </div>
              <nav className="sd-tabs" aria-label="Subject sections">
                {tabs.map(tab => (
                  <button type="button" key={tab.id} className={activeTab === tab.id ? 'active' : ''} onClick={() => handleTabSwitch(tab.id)}>
                    {tab.label}
                  </button>
                ))}
              </nav>
            </div>

            <div className="sd-tab-panel">
              {activeTab === 'overview' && (
                <div className="sd-overview-panel">
                  <div className="sd-overview-intro">
                    <span className="sd-panel-index">01 / OVERVIEW</span>
                    <h3>{subject.name}</h3>
                    <p>{subject.longDescription || subject.long_description || subject.description || 'Learning information for this subject will appear here as it is published.'}</p>
                  </div>
                  <div className="sd-overview-facts">
                    <div><span>Subject</span><strong>{subject.name}</strong></div>
                    <div><span>Learning tier</span><strong>{getCohortTier()}</strong></div>
                    <div><span>Region</span><strong>{getRegion()}</strong></div>
                    <div><span>Infrastructure region</span><strong>{getAWSRegion()}</strong></div>
                  </div>
                  <div className="sd-overview-callout">
                    <div className="sd-callout-symbol">↗</div>
                    <div><strong>Continue into the curriculum</strong><p>Open the curriculum and resources tab to explore topics, lessons and materials published for this subject.</p></div>
                    <button type="button" onClick={() => handleTabSwitch('topics')}>Explore curriculum</button>
                  </div>
                </div>
              )}

              {activeTab === 'topics' && (
                <div className="sd-curriculum-panel">
                  <div className="sd-panel-heading">
                    <div><span className="sd-panel-index">02 / LEARNING CONTENT</span><h3>Curriculum & resources</h3></div>
                    <span>{contentLoading ? 'Loading…' : contentError ? 'Could not load' : `${topicCount} topics · ${resourceCount} resources`}</span>
                  </div>
                  {contentLoading ? (
                    <div className="sd-content-loading"><div className="loading-spinner" /><p>Loading published learning content…</p></div>
                  ) : contentError ? (
                    <div className="sd-empty-content">
                      <div className="sd-empty-symbol">⚠</div>
                      <h4>We couldn't load the learning content</h4>
                      <p>{contentError}</p>
                      <button type="button" className="sd-inline-action" onClick={() => setContentReload((n) => n + 1)}>Try again</button>
                    </div>
                  ) : (contentTree.topics.length === 0 && contentTree.subjectResources.length === 0) ? (
                    <div className="sd-empty-content">
                      <div className="sd-empty-symbol">＋</div>
                      <h4>Learning content is being prepared</h4>
                      <p>There are no published topics or resources for this subject yet. New material will appear here when it is published.</p>
                    </div>
                  ) : (
                    <div className="sd-topic-tree">
                      {contentTree.subjectResources.length > 0 && (
                        <section className="sd-topic-block sd-general-resources">
                          <div className="sd-topic-block-heading"><div><span>FOUNDATION</span><h4>Subject resources</h4></div><small>{contentTree.subjectResources.length} items</small></div>
                          <div className="sd-resource-list">
                            {contentTree.subjectResources.map(r => (
                              <button type="button" key={r.id} className="sd-resource-card" onClick={() => handleResourceClick(r)}>
                                <span className="sd-res-icon">{getResourceIcon(r.type)}</span>
                                <span className="sd-res-body"><strong className="sd-res-name">{r.name}</strong>{r.description && <span className="sd-res-desc">{r.description}</span>}</span>
                                {r.is_free && <span className="sd-res-free">FREE</span>}
                                <span className="sd-resource-arrow">↗</span>
                              </button>
                            ))}
                          </div>
                        </section>
                      )}

                      {contentTree.topics.map((topic, index) => {
                        const isExpanded = expandedTopics[topic.id] !== false;
                        const topicResCount = (topic.resources?.length || 0) + (topic.subtopics?.reduce((total, sub) => total + (sub.resources?.length || 0), 0) || 0);
                        return (
                          <section key={topic.id} className="sd-topic-block">
                            <button type="button" className="sd-topic-title" onClick={() => toggleTopic(topic.id)} aria-expanded={isExpanded}>
                              <span className="sd-topic-number">{String(index + 1).padStart(2, '0')}</span>
                              <span className="sd-topic-title-copy"><strong>{topic.name}</strong>{topic.description && <small>{topic.description}</small>}</span>
                              <span className="sd-topic-count">{topicResCount} resources</span>
                              <span className={`sd-toggle ${isExpanded ? 'expanded' : ''}`}>⌄</span>
                            </button>
                            {isExpanded && (
                              <div className="sd-topic-content">
                                {topic.resources?.length > 0 && (
                                  <div className="sd-resource-list">
                                    {topic.resources.map(r => (
                                      <button type="button" key={r.id} className="sd-resource-card" onClick={() => handleResourceClick(r)}>
                                        <span className="sd-res-icon">{getResourceIcon(r.type)}</span>
                                        <span className="sd-res-body"><strong className="sd-res-name">{r.name}</strong>{r.description && <span className="sd-res-desc">{r.description}</span>}</span>
                                        {r.is_free && <span className="sd-res-free">FREE</span>}
                                        <span className="sd-resource-arrow">↗</span>
                                      </button>
                                    ))}
                                  </div>
                                )}
                                {topic.subtopics?.map(sub => (
                                  <div key={sub.id} className="sd-subtopic-block">
                                    <div className="sd-subtopic-heading"><strong>{sub.name}</strong>{sub.description && <span>{sub.description}</span>}</div>
                                    {sub.resources?.length > 0 && (
                                      <div className="sd-resource-list">
                                        {sub.resources.map(r => (
                                          <button type="button" key={r.id} className="sd-resource-card" onClick={() => handleResourceClick(r)}>
                                            <span className="sd-res-icon">{getResourceIcon(r.type)}</span>
                                            <span className="sd-res-body"><strong className="sd-res-name">{r.name}</strong>{r.description && <span className="sd-res-desc">{r.description}</span>}</span>
                                            {r.is_free && <span className="sd-res-free">FREE</span>}
                                            <span className="sd-resource-arrow">↗</span>
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </section>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'papers' && (
                <div className="sd-papers-panel">
                  <div className="sd-panel-heading">
                    <div><span className="sd-panel-index">03 / PAST PAPERS</span><h3>Past papers & memos</h3></div>
                    <span>{papersLoading ? 'Loading…' : papersError ? 'Could not load' : `${filteredPapers.length} paper${filteredPapers.length === 1 ? '' : 's'}`}</span>
                  </div>

                  {papers.length > 0 && (
                    <div className="sd-papers-filters">
                      <label className="sd-papers-filter"><span>Year</span><select value={papersYear} onChange={(e) => setPapersYear(e.target.value)}><option value="all">All</option>{papersYears.map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
                      <label className="sd-papers-filter"><span>Session</span><select value={papersSession} onChange={(e) => setPapersSession(e.target.value)}><option value="all">All</option>{papersSessions.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
                    </div>
                  )}

                  {papersLoading ? (
                    <div className="sd-content-loading"><div className="loading-spinner" /><p>Loading past papers…</p></div>
                  ) : papersError ? (
                    <div className="sd-empty-content">
                      <div className="sd-empty-symbol">⚠</div>
                      <h4>We couldn't load past papers</h4>
                      <p>{papersError}</p>
                      <button type="button" className="sd-inline-action" onClick={() => setPapersReload((n) => n + 1)}>Try again</button>
                    </div>
                  ) : papers.length === 0 ? (
                    <div className="sd-empty-content">
                      <div className="sd-empty-symbol">📄</div>
                      <h4>No past papers yet</h4>
                      <p>Past papers and memos for {subject.name} will appear here once they are published.</p>
                    </div>
                  ) : filteredPapers.length === 0 ? (
                    <div className="sd-empty-content">
                      <div className="sd-empty-symbol">🔍</div>
                      <h4>No papers match your filters</h4>
                      <p>Try a different year or session, or clear the filters.</p>
                      <button type="button" className="sd-inline-action" onClick={() => { setPapersYear('all'); setPapersSession('all'); }}>Clear filters</button>
                    </div>
                  ) : (
                    <div className="sd-papers-groups">
                      {Object.entries(papersByYear).sort(([a], [b]) => Number(b) - Number(a)).map(([year, list]) => (
                        <div key={year} className="sd-papers-group">
                          <h4 className="sd-papers-group-title">{year}</h4>
                          <ul className="sd-papers-list">
                            {list.map((p) => (
                              <li key={p.id} className="sd-paper-row">
                                <span className="sd-paper-meta">
                                  <span className="sd-paper-year">{p.year || ''}</span>
                                  <span className="sd-paper-session">{p.session || ''}</span>
                                  <span className="sd-paper-number">{p.paper_number || (p.is_mock ? p.title : '') || ''}</span>
                                  {p.is_mock && <span className="sd-paper-tag">Mock</span>}
                                </span>
                                <span className="sd-paper-links">
                                  {p.paper_url && <a href={p.paper_url} target="_blank" rel="noopener noreferrer" className="sd-paper-link">Paper</a>}
                                  {p.paper_url && p.memo_url && <span className="sd-paper-sep" aria-hidden="true">|</span>}
                                  {p.memo_url && <a href={p.memo_url} target="_blank" rel="noopener noreferrer" className="sd-paper-link">Memo</a>}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'classrooms' && (
                <div className="sd-classrooms-panel">
                  <div className="sd-panel-heading">
                    <div><span className="sd-panel-index">04 / LIVE CLASSES</span><h3>Upcoming classrooms</h3></div>
                    <span>{classroomsLoading ? 'Loading…' : `${classrooms.length} scheduled`}</span>
                  </div>

                  {classroomsLoading ? (
                    <div className="sd-content-loading">
                      <div className="loading-spinner" />
                      <p>Finding live classes…</p>
                    </div>
                  ) : classrooms.length === 0 ? (
                    <div className="sd-empty-content">
                      <div className="sd-empty-symbol">📅</div>
                      <h4>No live classes scheduled</h4>
                      <p>Your tutor hasn't scheduled any live classrooms for this subject yet. Check back soon!</p>
                    </div>
                  ) : (
                    <div className="sd-classrooms-list">
                      {classrooms.map((c) => {
                        const start = new Date(c.scheduled_start);
                        const end = new Date(c.scheduled_end);
                        const isBooked = myBookings[c.id] === 'booked';
                        const isFull = c.seats_left <= 0;

                        return (
                          <div key={c.id} className="sd-classroom-card">
                            <div className="sd-classroom-info">
                              <h4>{c.title}</h4>
                              <div className="sd-classroom-meta">
                                <span><Calendar size={14} /> {start.toLocaleDateString()}</span>
                                <span><Clock size={14} /> {start.toLocaleTimeString()} - {end.toLocaleTimeString()}</span>
                                <span><Users size={14} /> {c.seats_booked} / {c.capacity} booked</span>
                              </div>
                              {c.users?.name && (
                                <p className="sd-classroom-tutor">Tutor: {c.users.name}</p>
                              )}
                            </div>
                            
                            <div className="sd-classroom-action">
                              {isBooked ? (
                                <div className="sd-classroom-joined-actions">
                                  {(() => {
                                    const now = new Date();
                                    const fifteenMinsBefore = new Date(start.getTime() - 15 * 60000);
                                    
                                    const isLive = now >= start && now <= end;
                                    const canJoin = now >= fifteenMinsBefore && now <= end;
                                    const isPast = now > end;

                                    if (isLive || canJoin) {
                                      return (
                                        <button
                                          type="button"
                                          className="sd-classroom-book-btn"
                                          style={{ background: '#10b981', color: '#fff' }}
                                          onClick={() => {
                                            navigate(`/session/${c.id}`, { 
                                              state: { 
                                                sessionMode: 'classroom', 
                                                tutor: c.users,
                                                session: c 
                                              } 
                                            });
                                          }}
                                        >
                                          <Video size={16} style={{ marginRight: '8px' }} /> Join Classroom
                                        </button>
                                      );
                                    }

                                    if (isPast) {
                                      return (
                                        <span className="sd-classroom-booked" style={{ color: '#64748b' }}>
                                          Class Ended
                                        </span>
                                      );
                                    }

                                    return (
                                      <span className="sd-classroom-booked" style={{ color: '#fbbf24' }}>
                                        Starts at {start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                      </span>
                                    );
                                  })()}
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  className="sd-classroom-book-btn"
                                  disabled={isFull || bookingId === c.id}
                                  onClick={async () => {
                                    setBookingId(c.id);
                                    try {
                                      const token = localStorage.getItem('accessToken');
                                      if (!token) {
                                        setSelectedSubject(subject);
                                        setShowLoginPrompt(true);
                                        return;
                                      }
                                      const res = await fetch(`${API_BASE_URL}/classrooms/${c.id}/book`, {
                                        method: 'POST',
                                        headers: { Authorization: `Bearer ${token}` }
                                      });
                                      const json = await res.json();
                                      if (!res.ok || !json.success) throw new Error(json.message || json.error);
                                      setMyBookings(prev => ({ ...prev, [c.id]: 'booked' }));
                                    } catch (err) {
                                      alert(err.message || 'Could not book seat.');
                                    } finally {
                                      setBookingId(null);
                                    }
                                  }}
                                >
                                  {bookingId === c.id ? 'Booking...' : isFull ? 'Class Full' : 'Book Seat'}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'schedule' && (
                <div className="sd-schedule-panel">
                  <span className="sd-panel-index">05 / YOUR SESSIONS</span>
                  <h3>Learning schedule</h3>
                  <div className="sd-empty-content">
                    <div className="sd-empty-symbol">◷</div>
                    <h4>Your subject sessions belong here</h4>
                    <p>Session times should be shown from your actual bookings. Visit your dashboard to view and manage scheduled tutoring sessions.</p>
                    <button type="button" className="sd-inline-action" onClick={() => navigate('/dashboard')}>Open learner dashboard →</button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <aside className="sd-workspace-aside">
            <section className="sd-aside-card sd-about-card">
              <span className="sd-section-kicker">SUBJECT DETAILS</span>
              <h3>Learning profile</h3>
              <div className="sd-aside-detail"><span>Subject tier</span><strong>{getCohortTier()}</strong></div>
              <div className="sd-aside-detail"><span>Region</span><strong>{getRegion()}</strong></div>
              <div className="sd-aside-detail"><span>Cloud hub</span><strong>{getAWSRegion()}</strong></div>
              <div className="sd-aside-detail"><span>Published topics</span><strong>{contentLoading ? '—' : topicCount}</strong></div>
              <div className="sd-aside-detail"><span>Past papers</span><strong>{papersLoading ? '—' : papers.length}</strong></div>
              <div className="sd-aside-detail"><span>Live classes</span><strong>{classroomsLoading ? '—' : classrooms.length}</strong></div>
            </section>
            <section className="sd-aside-card sd-next-card">
              <span className="sd-next-label">READY TO LEARN?</span>
              <h3>Make progress, one topic at a time.</h3>
              <p>Access the published learning material for {subject.name} in your curriculum workspace.</p>
              <button type="button" onClick={() => handleTabSwitch('topics')}>View learning content <span>→</span></button>
            </section>
          </aside>
        </section>
      </div>

      {activeResource && (
        <div className="sd-viewer-overlay" onClick={() => setActiveResource(null)}>
          <div className="sd-viewer" onClick={e => e.stopPropagation()}>
            <button type="button" className="sd-viewer-close" onClick={() => setActiveResource(null)}>✕</button>
            <h2>{getResourceIcon(activeResource.type)} {activeResource.name}</h2>
            {activeResource.description && <p className="sd-viewer-desc">{activeResource.description}</p>}
            {renderResourceViewer(activeResource)}
          </div>
        </div>
      )}
    </main>
  );
};

export default SubjectDetail;
