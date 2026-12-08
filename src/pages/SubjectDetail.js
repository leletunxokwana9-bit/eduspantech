
// src/pages/SubjectDetail.js
import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useHomeData } from '../hooks/useHomeData';
import { authService } from '../services/authService';
import { useSound } from '../context/SoundContext';
import './SubjectDetail.css';

import { API_BASE_URL } from '../services/api';

const slugify = (s) =>
  String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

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
  // The home data may not contain every subject (e.g. grade-specific ones),
  // so when the slug isn't found there we fetch the full subjects list.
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

  // ===== SUBJECT-SPECIFIC PAST PAPERS =====
  const [pastPapers, setPastPapers] = useState([]);
  const [papersLoading, setPapersLoading] = useState(false);
  const [papersError, setPapersError] = useState(null);
  const [papersReload, setPapersReload] = useState(0);
  const [papersYear, setPapersYear] = useState('all');
  const [papersMonth, setPapersMonth] = useState('all');
  const [papersSession, setPapersSession] = useState('all');
  const [papersType, setPapersType] = useState('all');

  // ===== SOUND HOOK =====
  const {
    playClick,
    playTabSwitch,
    playPageTransition,
    playEnrollSuccess,
    playEnrollFail,
    playAlreadyEnrolled,
    playEnrollComplete,
    playSubscriptionCreated,
    playSuccess,
    playNotification
  } = useSound();

  // Make sure subjects is always an array
  const homeSubjects = Array.isArray(data?.subjects) ? data.subjects : [];

  // The real slug always wins. Name matching is only a fallback for old links.
  // (Matching by name alone made "Physical Science Grade 8" and "Physical Science
  // Grade 10" collide, and hid subjects whose slug includes grade or language.)
  const findBySlug = (list) => list.find((item) => item?.slug && item.slug === subjectName);
  const findByName = (list) =>
    list.find((item) => item?.name && (slugify(item.name) === subjectName || item.name === subjectName));

  const subject =
    findBySlug(homeSubjects) ||
    findBySlug(fetchedSubjects) ||
    findByName(homeSubjects) ||
    findByName(fetchedSubjects);

  // ===== HELPER: Get subscription from JWT token =====
  const getSubscriptionFromToken = () => {
    const token = localStorage.getItem('accessToken');
    if (!token) return null;

    try {
      const tokenParts = token.split('.');
      if (tokenParts.length === 3) {
        const payload = JSON.parse(atob(tokenParts[1]));
        console.log('📦 Token payload:', payload);

        return {
          tier: payload.subscriptionTier || payload.tier || null,
          status: payload.subscriptionStatus || 'active',
          subscriptionTier: payload.subscriptionTier || payload.tier || null,
          subscriptionStatus: payload.subscriptionStatus || 'active'
        };
      }
    } catch (error) {
      console.error('Error decoding token:', error);
    }
    return null;
  };

  // Check authentication status on mount
  useEffect(() => {
    const checkAuth = async () => {
      setIsCheckingAuth(true);

      const isAuthenticated = authService.isAuthenticated();

      if (isAuthenticated) {
        try {
          // Get subscription from token first
          const tokenSubscription = getSubscriptionFromToken();
          if (tokenSubscription) {
            console.log('✅ Subscription from token:', tokenSubscription);
            setSubscription(tokenSubscription);
          }

          const userData = await authService.getCurrentUserWithSubscription();
          if (userData) {
            setUser(userData);

            // If userData has subscription, use it
            if (userData.subscription) {
              setSubscription(userData.subscription);
            }
          } else {
            const fallbackUser = await authService.getCurrentUser();
            if (fallbackUser) {
              setUser(fallbackUser);
            }
          }
        } catch (error) {
          console.error('Failed to get user:', error);
          authService.logout();
        }
      }

      setIsCheckingAuth(false);
    };

    checkAuth();
  }, []);

  // ===== LOOK UP THE SUBJECT IF THE HOME DATA DOESN'T HAVE IT =====
  useEffect(() => {
    if (homeLoading) return undefined;

    if (subject) {
      setLookedUpFor(subjectName);
      return undefined;
    }

    let cancelled = false;
    (async () => {
      try {
        const token = localStorage.getItem('accessToken');
        const res = await fetch(`${API_BASE_URL}/content/subjects`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        const json = await res.json();
        if (!cancelled && json.success && Array.isArray(json.subjects)) {
          setFetchedSubjects(json.subjects);
        }
      } catch (err) {
        console.error('Failed to look up subject:', err);
      } finally {
        if (!cancelled) setLookedUpFor(subjectName);
      }
    })();

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homeLoading, subjectName, homeSubjects.length, subject?.id]);

  // ===== FETCH CONTENT TREE =====
  useEffect(() => {
    if (!subject?.id) return undefined;

    let cancelled = false;
    (async () => {
      try {
        setContentLoading(true);
        setContentError(null);

        const token = localStorage.getItem('accessToken');
        const res = await fetch(`${API_BASE_URL}/content/subjects/${subject.id}/full`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;

        if (!res.ok || json.success === false) {
          setContentError(json.error || json.message || `Could not load the content (error ${res.status}).`);
          setContentTree({ topics: [], subjectResources: [] });
          return;
        }
        const src = json.data || json;
        setContentTree({
          topics: src.topics || [],
          subjectResources: src.subjectResources || src.subject_resources || []
        });
      } catch (err) {
        console.error('Failed to fetch content tree:', err);
        if (!cancelled) setContentError("We couldn't reach the server. Please check your connection.");
      } finally {
        if (!cancelled) setContentLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [subject?.id, contentReload]);

  // ===== FETCH PAPERS FOR THIS SUBJECT ONLY =====
  // API contract: GET /content/subjects/:subjectId/papers
  // Expected response: { success: true, papers: [...] } (or data.papers).
  // Each record uses the existing subjects-page fields: year, month, session,
  // paper_number, paper_url, memo_url, is_mock and title.
  useEffect(() => {
    if (!subject?.id) return undefined;

    let cancelled = false;
    (async () => {
      try {
        setPapersLoading(true);
        setPapersError(null);
        const token = localStorage.getItem('accessToken');
        const response = await fetch(`${API_BASE_URL}/content/subjects/${subject.id}/papers`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        const json = await response.json().catch(() => ({}));
        if (cancelled) return;
        if (!response.ok || json.success === false) {
          throw new Error(json.error || json.message || `Could not load papers (error ${response.status}).`);
        }
        const payload = json.data || json;
        const rows = Array.isArray(payload) ? payload : (payload.papers || json.papers || []);
        setPastPapers(Array.isArray(rows) ? rows : []);
      } catch (error) {
        if (!cancelled) {
          setPastPapers([]);
          setPapersError(error.message || 'We could not load past papers.');
        }
      } finally {
        if (!cancelled) setPapersLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [subject?.id, papersReload]);

  // If subject not found (after we have really looked for it), redirect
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
    const regions = {
      'Algebra': 'Global',
      'Geometry': 'Global',
      'Calculus': 'Global',
      'Statistics': 'Global',
      'Trigonometry': 'Global',
      'Matrices': 'Global',
      'Functions': 'Global',
      'Financial Mathematics': 'South Africa',
      'Differential Equations': 'Global',
      'Linear Algebra': 'Global'
    };
    return regions[subject?.name] || 'Global';
  };

  const getAWSRegion = () => {
    const regions = {
      'South Africa': 'af-south-1',
      'USA': 'us-east-1',
      'UK': 'eu-west-1',
      'Australia': 'ap-southeast-2',
      'Singapore': 'ap-southeast-1',
      'Japan': 'ap-northeast-1',
      'Brazil': 'sa-east-1'
    };
    return regions[getRegion()] || 'us-east-1';
  };

  // ===== HANDLE LOGIN REDIRECT =====
  const handleLoginRedirect = () => {
    playClick();
    navigate('/login', { state: { from: `/subjects/${subjectName}` } });
  };

  // ===== LOGIN PROMPT MODAL =====
  const LoginPrompt = () => (
    <div className="login-prompt-overlay" onClick={() => setShowLoginPrompt(false)}>
      <div className="login-prompt-modal" onClick={(e) => e.stopPropagation()}>
        <button className="login-prompt-close" onClick={() => setShowLoginPrompt(false)}>×</button>
        <div className="login-prompt-icon">🔒</div>
        <h3>Login Required</h3>
        <p>Please log in to enroll in <strong>{selectedSubject?.name || subject?.name}</strong>.</p>
        <div className="login-prompt-actions">
          <button className="login-prompt-btn" onClick={handleLoginRedirect}>
            Login Now →
          </button>
          <button className="login-prompt-cancel" onClick={() => setShowLoginPrompt(false)}>
            Cancel
          </button>
        </div>
        <p className="login-prompt-register">
          Don't have an account? <span onClick={() => navigate('/register')}>Register here</span>
        </p>
      </div>
    </div>
  );

  // ===== ENROLLMENT FUNCTION =====
  const handleEnroll = async () => {
    console.log('🚀 ENROLLMENT STARTED');
    playClick();

    // Check authentication first
    if (!authService.isAuthenticated()) {
      setSelectedSubject(subject);
      setShowLoginPrompt(true);
      playNotification();
      return;
    }

    if (isCheckingAuth) {
      return;
    }

    setIsEnrolling(true);
    setEnrollmentStatus(null);

    try {
      const subjectId = subject.id;
      console.log('📚 Subject ID:', subjectId);

      // Get token
      const token = localStorage.getItem('accessToken');
      if (!token) {
        console.log('❌ No token found');
        playEnrollFail();
        setEnrollmentStatus({
          type: 'error',
          message: 'Please login again to enroll.',
          action: 'login'
        });
        setIsEnrolling(false);
        return;
      }

      // ===== FIX: Get subscription from JWT token =====
      const subscriptionFromToken = getSubscriptionFromToken();
      console.log('📊 Subscription from token:', subscriptionFromToken);

      // Check if user has a subscription tier in the token
      if (!subscriptionFromToken || !subscriptionFromToken.tier) {
        console.log('❌ No subscription tier found in token');
        playEnrollFail();
        setEnrollmentStatus({
          type: 'error',
          message: 'You need an active subscription to enroll. Please subscribe first.',
          action: 'upgrade'
        });
        setIsEnrolling(false);
        return;
      }

      console.log('✅ User has subscription tier:', subscriptionFromToken.tier);

      // Silver tier warning
      const tier = subscriptionFromToken.tier;
      if (tier === 'TIER_SILVER' || tier === 'Silver' || tier === 'Tier_Silver') {
        playNotification();
        setEnrollmentStatus({
          type: 'warning',
          message: 'Silver tier provides archive access only. Upgrade to Gold for live sessions.',
          action: 'upgrade'
        });
      }

      // ===== SEND ENROLLMENT REQUEST =====
      console.log('📤 Sending enrollment request...');
      const enrollmentResponse = await fetch(`${API_BASE_URL}/content/subjects/${subjectId}/enroll`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });

      console.log('📡 Enrollment response status:', enrollmentResponse.status);

      if (enrollmentResponse.ok) {
        // ===== SUCCESS SOUNDS =====
        playEnrollSuccess();
        setTimeout(() => playEnrollComplete(), 300);
        setTimeout(() => playSubscriptionCreated(), 600);

        setEnrollmentStatus({
          type: 'success',
          message: `✅ Successfully enrolled in ${subject.name}! You now have access to all materials.`,
          action: 'dashboard'
        });

        setTimeout(() => {
          playSuccess();
          navigate('/dashboard');
        }, 2000);
      } else if (enrollmentResponse.status === 400) {
        const errorData = await enrollmentResponse.json();
        console.log('📄 Error data:', errorData);

        if (errorData.error && errorData.error.toLowerCase().includes('already enrolled')) {
          // ===== ALREADY ENROLLED SOUND =====
          playAlreadyEnrolled();
          setEnrollmentStatus({
            type: 'info',
            message: `ℹ️ You are already enrolled in ${subject.name}. You can access all materials from your dashboard.`,
            action: 'dashboard'
          });
        } else {
          playEnrollFail();
          setEnrollmentStatus({
            type: 'error',
            message: errorData.error || 'Failed to enroll. Please try again.',
            action: 'retry'
          });
        }
      } else if (enrollmentResponse.status === 401) {
        playEnrollFail();
        setEnrollmentStatus({
          type: 'error',
          message: 'Session expired. Please login again.',
          action: 'login'
        });
      } else {
        const errorData = await enrollmentResponse.json();
        console.log('❌ Error response:', errorData);
        playEnrollFail();
        setEnrollmentStatus({
          type: 'error',
          message: errorData.error || 'Failed to enroll. Please try again.',
          action: 'retry'
        });
      }
    } catch (error) {
      console.error('❌ Enrollment error:', error);
      playEnrollFail();
      setEnrollmentStatus({
        type: 'error',
        message: 'An error occurred during enrollment. Please try again.',
        action: 'retry'
      });
    } finally {
      setIsEnrolling(false);
    }
  };

  // ===== HANDLE ENROLLMENT ACTION WITH SOUNDS =====
  const handleEnrollmentAction = () => {
    if (!enrollmentStatus) return;

    playClick();

    switch (enrollmentStatus.action) {
      case 'upgrade':
        playPageTransition();
        navigate('/pricing');
        break;
      case 'login':
        playPageTransition();
        navigate('/login', { state: { redirect: `/subjects/${subjectName}` } });
        break;
      case 'schedule':
        playTabSwitch();
        setActiveTab('schedule');
        setEnrollmentStatus(null);
        break;
      case 'dashboard':
        playPageTransition();
        navigate('/dashboard');
        break;
      case 'subjects':
        playPageTransition();
        navigate('/subjects');
        break;
      case 'prereqs':
        setEnrollmentStatus(null);
        break;
      case 'retry':
        setEnrollmentStatus(null);
        handleEnroll();
        break;
      default:
        setEnrollmentStatus(null);
    }
  };

  // ============================================
  // RESOURCE HANDLING
  // ============================================
  const getResourceIcon = (type) => ({
    video: '🎬',
    pdf: '📄',
    practice: '✏️',
    guide: '📖',
    quiz: '📝',
    link: '🔗'
  }[type] || '📎');

  const handleResourceClick = (resource) => {
    console.log('📄 Resource clicked:', resource);
    playClick();
    setActiveResource(resource);
  };

  const toggleTopic = (topicId) => {
    playClick();
    setExpandedTopics(prev => ({
      ...prev,
      [topicId]: prev[topicId] === false ? true : false
    }));
  };

  const renderResourceViewer = (r) => {
    if (r.type === 'video' && r.youtube_id) {
      return (
        <div className="sd-viewer-embed">
          <iframe
            src={`https://www.youtube.com/embed/${r.youtube_id}`}
            title={r.name}
            frameBorder="0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      );
    }
    if (r.type === 'pdf') {
      return (
        <div className="sd-viewer-embed">
          <iframe src={r.url} title={r.name} />
          <a href={r.url} target="_blank" rel="noopener noreferrer" className="sd-open-link">
            📄 Open in new tab
          </a>
        </div>
      );
    }
    return (
      <a href={r.url} target="_blank" rel="noopener noreferrer" className="sd-open-link">
        🔗 Open Resource
      </a>
    );
  };

  // ===== HANDLE TAB SWITCH WITH SOUNDS =====
  const handleTabSwitch = (tabId) => {
    if (activeTab !== tabId) {
      playTabSwitch();
      setActiveTab(tabId);
    }
  };

  const tabs = [
    { id: 'overview', label: '📋 Overview' },
    { id: 'topics', label: '📚 Topics & Content' },
    { id: 'schedule', label: '🕐 Schedule' },
    { id: 'papers', label: '📄 Past Papers' }
  ];

  if (homeLoading || isCheckingAuth || !subjectLookupDone) {
    return (
      <div className="subject-detail-container loading">
        <div className="loading-spinner"></div>
        <p>{isCheckingAuth ? 'Checking your account...' : 'Loading subject details...'}</p>
      </div>
    );
  }

  if (homeError) {
    return (
      <div className="subject-detail-container error">
        <div className="error-icon">⚠️</div>
        <h2>Error loading subject</h2>
        <p>{homeError}</p>
        <button className="retry-button" onClick={() => window.location.reload()}>
          Try Again
        </button>
      </div>
    );
  }

  if (!subject) {
    return (
      <div className="subject-detail-container error">
        <div className="error-icon">🔍</div>
        <h2>Subject Not Found</h2>
        <p>The subject you're looking for doesn't exist.</p>
        <button className="retry-button" onClick={() => navigate('/subjects')}>
          Back to Subjects
        </button>
      </div>
    );
  }

  const resourceCount = contentTree.topics.reduce((total, topic) =>
    total + (topic.resources?.length || 0) +
    (topic.subtopics?.reduce((subTotal, sub) => subTotal + (sub.resources?.length || 0), 0) || 0), 0
  ) + contentTree.subjectResources.length;

  const topicCount = contentTree.topics.length;

  const paperYears = [...new Set(pastPapers.map((p) => p.year).filter(Boolean))]
    .sort((a, b) => Number(b) - Number(a));
  const paperMonths = [...new Set(pastPapers.map((p) => p.month).filter((m) => m !== null && m !== undefined && m !== ''))];
  const paperSessions = [...new Set(pastPapers.map((p) => p.session).filter(Boolean))];
  const paperTypes = [...new Set(pastPapers.map((p) => p.paper_type || p.type || (p.is_mock ? 'Mock' : 'Exam')).filter(Boolean))];
  const filteredSubjectPapers = pastPapers.filter((paper) => {
    if (papersYear !== 'all' && String(paper.year) !== String(papersYear)) return false;
    if (papersMonth !== 'all' && String(paper.month) !== String(papersMonth)) return false;
    if (papersSession !== 'all' && String(paper.session) !== String(papersSession)) return false;
    const type = paper.paper_type || paper.type || (paper.is_mock ? 'Mock' : 'Exam');
    if (papersType !== 'all' && String(type) !== String(papersType)) return false;
    return true;
  }).sort((a, b) => Number(b.year || 0) - Number(a.year || 0));

  const monthLabel = (month) => {
    const numeric = Number(month);
    if (numeric >= 1 && numeric <= 12) return new Date(2000, numeric - 1, 1).toLocaleString('en', { month: 'long' });
    return String(month);
  };

  const openPaperDocument = (paper, kind) => {
    const url = kind === 'memo' ? paper.memo_url : paper.paper_url;
    if (!url) return;
    handleResourceClick({
      id: `${paper.id || paper.year || 'paper'}-${kind}`,
      type: 'pdf',
      name: `${paper.title || subject.name} · ${paper.year || ''} ${paper.session || ''} ${kind === 'memo' ? 'Memo' : 'Question Paper'}`.trim(),
      description: [paper.year, paper.month ? monthLabel(paper.month) : null, paper.session, paper.paper_number].filter(Boolean).join(' · '),
      url
    });
  };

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
            <button
              type="button"
              className="sd-enrol-button"
              onClick={handleEnroll}
              disabled={isEnrolling}
            >
              {isEnrolling ? 'Enrolling…' : 'Enrol in subject'}
              <span aria-hidden="true">→</span>
            </button>
            <button
              type="button"
              className="sd-back-button"
              onClick={() => { playClick(); navigate('/subjects'); }}
            >
              Browse subjects
            </button>
          </div>
          <div className="sd-hero-mark" aria-hidden="true">{subject.icon || '✦'}</div>
        </section>

        {enrollmentStatus && (
          <div className={`enrollment-status ${enrollmentStatus.type}`} role="status">
            <p>{enrollmentStatus.message}</p>
            {(enrollmentStatus.action === 'upgrade' || enrollmentStatus.action === 'login' ||
              enrollmentStatus.action === 'schedule' || enrollmentStatus.action === 'dashboard' ||
              enrollmentStatus.action === 'subjects' || enrollmentStatus.action === 'retry') && (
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
              <div><strong>{getCohortTier()}</strong><span>Learning tier</span></div>
            </article>
            <article className="sd-stat-card">
              <span className="sd-stat-icon">04</span>
              <div><strong>{getRegion()}</strong><span>Learning region</span></div>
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
                  <button
                    type="button"
                    key={tab.id}
                    className={activeTab === tab.id ? 'active' : ''}
                    onClick={() => handleTabSwitch(tab.id)}
                  >
                    {tab.id === 'overview' ? 'Overview' : tab.id === 'topics' ? 'Curriculum & resources' : tab.id === 'schedule' ? 'Schedule' : 'Past Papers'}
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
                      <button type="button" className="sd-inline-action" onClick={() => setContentReload((n) => n + 1)}>
                        Try again
                      </button>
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
                        const topicResCount = (topic.resources?.length || 0) +
                          (topic.subtopics?.reduce((total, sub) => total + (sub.resources?.length || 0), 0) || 0);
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

              {activeTab === 'schedule' && (
                <div className="sd-schedule-panel">
                  <span className="sd-panel-index">03 / YOUR SESSIONS</span>
                  <h3>Learning schedule</h3>
                  <div className="sd-empty-content">
                    <div className="sd-empty-symbol">◷</div>
                    <h4>Your subject sessions belong here</h4>
                    <p>Session times should be shown from your actual bookings. Visit your dashboard to view and manage scheduled tutoring sessions.</p>
                    <button type="button" className="sd-inline-action" onClick={() => navigate('/dashboard')}>Open learner dashboard →</button>
                  </div>
                </div>
              )}

              {activeTab === 'papers' && (
                <div className="sd-papers-panel">
                  <div className="sd-panel-heading">
                    <div><span className="sd-panel-index">04 / EXAM PRACTICE</span><h3>Past Papers & Memos</h3></div>
                    <span>{papersLoading ? 'Loading…' : `${filteredSubjectPapers.length} items`}</span>
                  </div>
                  <p className="sd-papers-intro">Browse examination papers and marking guidelines for {subject.name}. Open either document in the same professional viewer used for curriculum resources.</p>

                  <div className="sd-papers-filters">
                    <label><span>Year</span><select value={papersYear} onChange={(e) => setPapersYear(e.target.value)}><option value="all">All years</option>{paperYears.map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
                    <label><span>Month</span><select value={papersMonth} onChange={(e) => setPapersMonth(e.target.value)}><option value="all">All months</option>{paperMonths.map((month) => <option key={month} value={month}>{monthLabel(month)}</option>)}</select></label>
                    <label><span>Session</span><select value={papersSession} onChange={(e) => setPapersSession(e.target.value)}><option value="all">All sessions</option>{paperSessions.map((session) => <option key={session} value={session}>{session}</option>)}</select></label>
                    <label><span>Paper type</span><select value={papersType} onChange={(e) => setPapersType(e.target.value)}><option value="all">All types</option>{paperTypes.map((type) => <option key={type} value={type}>{type}</option>)}</select></label>
                    <button type="button" className="sd-papers-clear" onClick={() => { setPapersYear('all'); setPapersMonth('all'); setPapersSession('all'); setPapersType('all'); }}>Clear filters</button>
                  </div>

                  {papersLoading ? (
                    <div className="sd-content-loading"><div className="loading-spinner" /><p>Loading past papers and memos…</p></div>
                  ) : papersError ? (
                    <div className="sd-empty-content"><div className="sd-empty-symbol">⚠</div><h4>We couldn't load past papers</h4><p>{papersError}</p><button type="button" className="sd-inline-action" onClick={() => setPapersReload((n) => n + 1)}>Try again</button></div>
                  ) : filteredSubjectPapers.length === 0 ? (
                    <div className="sd-empty-content"><div className="sd-empty-symbol">▤</div><h4>No papers match these filters</h4><p>Try another year, month or session, or check back when more papers are published.</p><button type="button" className="sd-inline-action" onClick={() => { setPapersYear('all'); setPapersMonth('all'); setPapersSession('all'); setPapersType('all'); }}>Clear filters</button></div>
                  ) : (
                    <div className="sd-papers-list">
                      {filteredSubjectPapers.map((paper) => (
                        <article className="sd-paper-record" key={paper.id || `${paper.year}-${paper.month}-${paper.session}-${paper.paper_number}`}>
                          <div className="sd-paper-record-meta">
                            <span className="sd-res-icon">📄</span>
                            <div className="sd-res-body"><strong className="sd-res-name">{paper.title || `${subject.name} ${paper.year || ''} ${paper.paper_number || ''}`}</strong><span className="sd-res-desc">{[paper.year, paper.month ? monthLabel(paper.month) : null, paper.session, paper.paper_number, paper.paper_type || (paper.is_mock ? 'Mock' : null)].filter(Boolean).join(' · ')}</span></div>
                          </div>
                          <div className="sd-paper-record-actions">
                            {paper.paper_url && <button type="button" className="sd-resource-card sd-paper-open" onClick={() => openPaperDocument(paper, 'paper')}><span className="sd-res-icon">📄</span><span className="sd-res-body"><strong className="sd-res-name">Question paper</strong><span className="sd-res-desc">Open document viewer</span></span><span className="sd-resource-arrow">↗</span></button>}
                            {paper.memo_url && <button type="button" className="sd-resource-card sd-paper-open" onClick={() => openPaperDocument(paper, 'memo')}><span className="sd-res-icon">✓</span><span className="sd-res-body"><strong className="sd-res-name">Memo / marking guideline</strong><span className="sd-res-desc">Open document viewer</span></span><span className="sd-resource-arrow">↗</span></button>}
                            {!paper.paper_url && !paper.memo_url && <span className="sd-res-desc">Documents are not available yet.</span>}
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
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
