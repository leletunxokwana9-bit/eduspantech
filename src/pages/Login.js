import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { authService } from '../services/authService';
import './Login.css';

const API_URL =
  process.env.REACT_APP_API_URL ||
  'https://eduspantech-backend.onrender.com/api';

// ============================================
// SMALL SVG ICONS (replace the old emoji)
// ============================================

const svgProps = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': 'true',
  focusable: 'false'
};

const IconCap = (props) => (
  <svg {...svgProps} {...props}>
    <path d="M3 9l9-5 9 5-9 5-9-5z" />
    <path d="M7 11.5V16c0 1.5 2.2 3 5 3s5-1.5 5-3v-4.5" />
  </svg>
);

const IconTutor = (props) => (
  <svg {...svgProps} {...props}>
    <rect x="3" y="4" width="18" height="12" rx="2" />
    <path d="M8 20h8M12 16v4" />
  </svg>
);

const IconShield = (props) => (
  <svg {...svgProps} {...props}>
    <path d="M12 3l8 3v6c0 4.5-3.3 8-8 9-4.7-1-8-4.5-8-9V6l8-3z" />
  </svg>
);

const IconStar = (props) => (
  <svg {...svgProps} {...props}>
    <path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8L12 3.5z" />
  </svg>
);

const IconBuilding = (props) => (
  <svg {...svgProps} {...props}>
    <path d="M3 21h18M5 21V9l7-5 7 5v12M9 21v-6h6v6" />
  </svg>
);

const IconMail = (props) => (
  <svg {...svgProps} {...props}>
    <rect x="3" y="5" width="18" height="14" rx="2.5" />
    <path d="M3.5 7l8.5 6 8.5-6" />
  </svg>
);

const IconLock = (props) => (
  <svg {...svgProps} {...props}>
    <rect x="4" y="10.5" width="16" height="10" rx="2.5" />
    <path d="M8 10.5V8a4 4 0 018 0v2.5" />
  </svg>
);

const IconEye = (props) => (
  <svg {...svgProps} {...props}>
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

const IconEyeOff = (props) => (
  <svg {...svgProps} {...props}>
    <path d="M3 3l18 18" />
    <path d="M10.6 5.1A10 10 0 0112 5c6.4 0 10 7 10 7a17 17 0 01-3.2 4.1M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7c1.7 0 3.2-.4 4.5-1" />
    <path d="M9.9 9.9a3 3 0 004.2 4.2" />
  </svg>
);

const IconArrow = (props) => (
  <svg {...svgProps} width={16} height={16} strokeWidth={2.2} {...props}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

const IconAlertTriangle = (props) => (
  <svg {...svgProps} {...props}>
    <path d="M12 3l10 18H2L12 3z" />
    <path d="M12 10v5M12 18h.01" />
  </svg>
);

const IconXCircle = (props) => (
  <svg {...svgProps} {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M9 9l6 6M15 9l-6 6" />
  </svg>
);

const IconBan = (props) => (
  <svg {...svgProps} {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M5.6 5.6l12.8 12.8" />
  </svg>
);

const IconPause = (props) => (
  <svg {...svgProps} {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M10 9v6M14 9v6" />
  </svg>
);

const IconKey = (props) => (
  <svg {...svgProps} {...props}>
    <circle cx="8" cy="15" r="4" />
    <path d="M11 12l9-9M16 7l3 3M14 9l2 2" />
  </svg>
);

const IconClose = (props) => (
  <svg {...svgProps} {...props}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

// ============================================
// DEFAULT HERO ILLUSTRATION
// Shown when no active hero image is set by an admin.
// ============================================

const HeroIllustration = () => (
  <svg
    className="hero-student-illustration"
    viewBox="0 0 460 300"
    role="img"
    aria-label="A student studying on a laptop with a tutor on screen"
  >
    <circle cx="240" cy="160" r="136" fill="#e1e8e5" />
    <path d="M40 240c0-40 6-70 18-96" stroke="#b9c9bf" strokeWidth="3" fill="none" strokeLinecap="round" />
    <ellipse cx="52" cy="160" rx="14" ry="8" transform="rotate(-50 52 160)" fill="#c9d6cc" />
    <ellipse cx="66" cy="186" rx="14" ry="8" transform="rotate(40 66 186)" fill="#d9e2d9" />
    <ellipse cx="46" cy="204" rx="14" ry="8" transform="rotate(-40 46 204)" fill="#c9d6cc" />
    <path d="M120 140c-30 10-44 50-40 100h70V140z" fill="#7d97ab" />
    <rect x="248" y="50" width="92" height="76" rx="8" fill="#ffffff" />
    <circle cx="294" cy="84" r="20" fill="#bfe0e6" />
    <circle cx="294" cy="80" r="9" fill="#f0c9a4" />
    <path d="M283 78c0-8 6-12 12-12s11 5 11 12c-3-5-7-6-11-6s-9 1-12 6z" fill="#243049" />
    <path d="M278 102c3-9 10-12 16-12s13 3 16 12z" fill="#243049" />
    <path d="M368 102l22-6-4 30-24 4z" fill="#a9bdd0" />
    <path d="M376 130c6 20 4 60 4 100" stroke="#7d97ab" strokeWidth="3" fill="none" strokeLinecap="round" />
    <ellipse cx="424" cy="180" rx="16" ry="30" fill="#f1d8c4" />
    <ellipse cx="404" cy="200" rx="14" ry="24" transform="rotate(-20 404 200)" fill="#f6e6d8" />
    <path d="M424 150c0-24 8-44 22-60" stroke="#9fb3b0" strokeWidth="3" fill="none" strokeLinecap="round" />
    <path d="M410 226h28l-4 30h-20z" fill="#7d97ab" />
    <path d="M150 222c0-40 14-70 50-76 36-6 60 14 66 46l4 40h-120z" fill="#dbb99b" />
    <circle cx="200" cy="102" r="28" fill="#f0c9a4" />
    <path d="M170 96c-2-26 18-40 36-38 20 2 30 18 26 40-6-14-14-20-26-20-14 0-26 6-36 18z" fill="#1f2a44" />
    <path d="M208 180l-30 30 36 12" stroke="#f0c9a4" strokeWidth="12" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M232 158h108l12 78H220z" fill="#7d97ab" />
    <path d="M242 168h90l8 58h-106z" fill="#8fa8ba" />
    <circle cx="292" cy="196" r="10" fill="none" stroke="#2c3e55" strokeWidth="5" />
    <path d="M206 236h160l10 12H196z" fill="#6a8499" />
    <rect x="96" y="204" width="36" height="46" rx="4" fill="#f1ead8" />
    <path d="M104 204l-4-30M114 204l2-34" stroke="#d8a27a" strokeWidth="4" strokeLinecap="round" />
    <path d="M150 252l70-14 80 6 50-8v26H150z" fill="#f6f1e3" />
    <rect x="330" y="226" width="64" height="12" rx="2" fill="#c9a98a" />
    <rect x="334" y="238" width="64" height="12" rx="2" fill="#2c3e55" />
    <rect x="318" y="252" width="80" height="12" rx="2" fill="#b89a7e" />
    <rect x="104" y="254" width="52" height="30" rx="6" fill="#4e6578" />
    <rect x="110" y="260" width="40" height="3" rx="1.5" fill="#a9bdd0" />
  </svg>
);

const Login = () => {
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [needsVerification, setNeedsVerification] = useState(false);
  const [unverifiedEmail, setUnverifiedEmail] = useState('');
  const [resendSuccess, setResendSuccess] = useState(false);

  const [loginRole, setLoginRole] = useState('student');
  const [roleError, setRoleError] = useState('');
  const [isCheckingSession, setIsCheckingSession] = useState(true);

  const [showBlockedModal, setShowBlockedModal] = useState(false);

  const [rememberMe, setRememberMe] = useState(false);
  const [showSavePrompt, setShowSavePrompt] = useState(false);
  const [pendingUserData, setPendingUserData] = useState(null);

  const [showSavedAccounts, setShowSavedAccounts] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState([]);

  const emailInputRef = useRef(null);
  const passwordInputRef = useRef(null);
  const dropdownRef = useRef(null);

  const [bannedInfo, setBannedInfo] = useState(null);
  const [inactive, setInactive] = useState(false);
  const [lockedInfo, setLockedInfo] = useState(null);
  const [attemptsLeft, setAttemptsLeft] = useState(null);

  const [heroImage, setHeroImage] = useState(null);
  const [heroImageLoading, setHeroImageLoading] = useState(true);

  const [studentCount, setStudentCount] = useState(null);

  // ============================================
  // FORMAT LIVE STUDENT COUNT
  // ============================================

  const formatStudentCount = (count) => {
    if (count === null || count === undefined) {
      return '—';
    }

    const number = Number(count);

    if (!Number.isFinite(number) || number < 0) {
      return '—';
    }

    if (number >= 1000000) {
      return `${(number / 1000000).toFixed(1).replace(/\.0$/, '')}M+`;
    }

    if (number >= 1000) {
      return `${Math.floor(number / 1000)}K+`;
    }

    return number.toLocaleString();
  };

  // ============================================
  // LOAD LIVE STUDENT COUNT
  // ============================================

  useEffect(() => {
    let isMounted = true;

    const loadStudentCount = async () => {
      try {
        const response = await fetch(
          `${API_URL}/stats/student-count`,
          {
            method: 'GET',
            headers: {
              Accept: 'application/json'
            },
            cache: 'no-store'
          }
        );

        if (!response.ok) {
          throw new Error('Unable to load student count');
        }

        const data = await response.json();

        if (
          isMounted &&
          data.success &&
          Number.isFinite(Number(data.totalStudents))
        ) {
          setStudentCount(Number(data.totalStudents));
        }
      } catch (err) {
        console.error('Live student count error:', err);
      }
    };

    loadStudentCount();

    return () => {
      isMounted = false;
    };
  }, []);

  // ============================================
  // LOAD ACTIVE LOGIN HERO IMAGE
  // ============================================

  useEffect(() => {
    let isMounted = true;

    const loadHeroImage = async () => {
      try {
        const response = await fetch(`${API_URL}/login-hero/active`);

        if (!response.ok) {
          throw new Error('Unable to load login hero image');
        }

        const data = await response.json();

        if (isMounted && data.success && data.image?.url) {
          setHeroImage(data.image);
        }
      } catch (err) {
        console.error('Login hero image error:', err);
      } finally {
        if (isMounted) {
          setHeroImageLoading(false);
        }
      }
    };

    loadHeroImage();

    return () => {
      isMounted = false;
    };
  }, []);

  // ============================================
  // ROLE CHECKS
  // ============================================

  const checkIsTutor = (userData) => {
    if (!userData) return false;

    const data = userData.user || userData;

    return (
      data.is_tutor === true ||
      data.is_tutor === 'true' ||
      data.role === 'tutor' ||
      data.role === 'TUTOR' ||
      data.role === 'instructor' ||
      data.userType === 'tutor' ||
      data.type === 'tutor' ||
      (Array.isArray(data.roles) && data.roles.includes('tutor'))
    );
  };

  const checkIsAdmin = (userData) => {
    if (!userData) return false;

    const data = userData.user || userData;

    return (
      data.is_admin === true ||
      data.is_super_admin === true ||
      data.role === 'admin' ||
      data.admin_role != null
    );
  };

  // ============================================
  // LOAD SAVED ACCOUNTS
  // ============================================

  useEffect(() => {
    let isMounted = true;

    const loadAndBackfillAccounts = async () => {
      const saved = localStorage.getItem('eduspantech_saved_accounts');

      if (!saved) return;

      try {
        const accounts = JSON.parse(saved);

        if (!Array.isArray(accounts)) {
          return;
        }

        let hasChanges = false;

        const updatedAccounts = await Promise.all(
          accounts.map(async (account) => {
            if (account.avatar) return account;

            try {
              const response = await fetch(
                `${API_URL}/auth/public-profile?email=${encodeURIComponent(account.email)}`
              );

              if (response.ok) {
                const data = await response.json();

                if (data.user?.avatar) {
                  hasChanges = true;

                  return {
                    ...account,
                    avatar: data.user.avatar
                  };
                }
              }
            } catch (err) {
              console.error('Saved account avatar error:', err);
            }

            return account;
          })
        );

        if (!isMounted) return;

        setSavedAccounts(updatedAccounts);

        if (hasChanges) {
          localStorage.setItem(
            'eduspantech_saved_accounts',
            JSON.stringify(updatedAccounts)
          );
        }
      } catch (err) {
        console.error('Saved accounts error:', err);
      }
    };

    loadAndBackfillAccounts();

    return () => {
      isMounted = false;
    };
  }, []);

  // ============================================
  // CLOSE SAVED ACCOUNTS DROPDOWN
  // ============================================

  useEffect(() => {
    const handleClickOutside = (event) => {
      const clickedDropdown =
        dropdownRef.current?.contains(event.target);

      const clickedEmail =
        emailInputRef.current?.contains(event.target);

      if (!clickedDropdown && !clickedEmail) {
        setShowSavedAccounts(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // ============================================
  // CHECK EXISTING SESSION
  // ============================================

  useEffect(() => {
    let isMounted = true;

    const checkExistingSession = async () => {
      setIsCheckingSession(true);

      const token = localStorage.getItem('accessToken');

      if (!token) {
        if (isMounted) setIsCheckingSession(false);
        return;
      }

      try {
        const user = await authService.getCurrentUser();

        if (!isMounted) return;

        if (user && user.name) {
          const isTutor = checkIsTutor(user);
          const isAdmin = checkIsAdmin(user);

          if (isAdmin) {
            localStorage.removeItem('accessToken');
            localStorage.removeItem('refreshToken');
            localStorage.removeItem('user');
            localStorage.removeItem('userRole');

            setIsCheckingSession(false);
            return;
          }

          const confirmSwitch = window.confirm(
            `You are currently logged in as "${user.name}".\n\nDo you want to switch accounts?`
          );

          if (confirmSwitch) {
            localStorage.removeItem('accessToken');
            localStorage.removeItem('refreshToken');
            localStorage.removeItem('user');
            localStorage.removeItem('userRole');

            setIsCheckingSession(false);
          } else {
            navigate(isTutor ? '/tutor/dashboard' : '/dashboard');
          }
        } else {
          localStorage.removeItem('accessToken');
          localStorage.removeItem('refreshToken');
          localStorage.removeItem('user');
          localStorage.removeItem('userRole');

          setIsCheckingSession(false);
        }
      } catch (err) {
        localStorage.removeItem('accessToken');
        localStorage.removeItem('refreshToken');
        localStorage.removeItem('user');
        localStorage.removeItem('userRole');

        if (isMounted) {
          setIsCheckingSession(false);
        }
      }
    };

    checkExistingSession();

    return () => {
      isMounted = false;
    };
  }, [navigate]);

  // ============================================
  // COMPLETE LOGIN
  // ============================================

  const completeLogin = (userData, isTutor) => {
    localStorage.setItem('userRole', isTutor ? 'tutor' : 'student');

    const hasSeenTour = localStorage.getItem('hasSeenTour');

    if (!hasSeenTour && !isTutor) {
      localStorage.setItem('triggerTour', 'true');
    }

    navigate(isTutor ? '/tutor/dashboard' : '/dashboard');
  };

  // ============================================
  // SAVE ACCOUNT
  // ============================================

  const saveAccountForAutofill = (emailToSave, nameToSave, avatarUrl) => {
    const newAccount = {
      email: emailToSave,
      name: nameToSave || 'Student',
      avatar: avatarUrl || null
    };

    const existing = savedAccounts.filter(
      account => account.email !== emailToSave
    );

    const updated = [newAccount, ...existing].slice(0, 5);

    setSavedAccounts(updated);

    localStorage.setItem(
      'eduspantech_saved_accounts',
      JSON.stringify(updated)
    );
  };

  const handleSavePassword = () => {
    localStorage.setItem('saved_email', email);

    setShowSavePrompt(false);

    if (pendingUserData) {
      saveAccountForAutofill(
        email,
        pendingUserData.userData?.name ||
          pendingUserData.userData?.user?.name,
        pendingUserData.userData?.avatar ||
          pendingUserData.userData?.user?.avatar
      );

      completeLogin(
        pendingUserData.userData,
        pendingUserData.isTutor
      );

      setPendingUserData(null);
    }
  };

  const handleNeverSave = () => {
    localStorage.removeItem('saved_email');

    setShowSavePrompt(false);

    if (pendingUserData) {
      completeLogin(
        pendingUserData.userData,
        pendingUserData.isTutor
      );

      setPendingUserData(null);
    }
  };

  const handleSelectAccount = (account) => {
    setEmail(account.email);
    setShowSavedAccounts(false);

    requestAnimationFrame(() => {
      passwordInputRef.current?.focus();
    });
  };

  // ============================================
  // LOGIN SUBMISSION
  // ============================================

  const handleSubmit = async (e) => {
    e.preventDefault();

    setLoading(true);
    setError('');
    setNeedsVerification(false);
    setRoleError('');
    setBannedInfo(null);
    setInactive(false);
    setLockedInfo(null);
    setAttemptsLeft(null);
    setShowBlockedModal(false);
    setShowSavedAccounts(false);

    try {
      const response = await authService.login(email, password);

      if (!response || !response.success) {
        if (response?.banned) {
          setBannedInfo({
            message: response.error || 'Your account has been suspended.',
            bannedUntil: response.bannedUntil
          });
          return;
        }

        if (response?.inactive) {
          setInactive(true);
          return;
        }

        if (response?.retryAfter) {
          setLockedInfo({
            retryAfter: response.retryAfter,
            message: response.error || 'Too many failed attempts.'
          });
          return;
        }

        if (response?.needsVerification) {
          setNeedsVerification(true);
          setUnverifiedEmail(email);
          setError('Please verify your email before logging in.');
          return;
        }

        if (response?.notStudent) {
          setError('Invalid Credentials');
          setAttemptsLeft(2);
          return;
        }

        if (typeof response?.attemptsLeft === 'number') {
          setAttemptsLeft(response.attemptsLeft);

          setError(
            response.error ||
            `Invalid email or password. ${response.attemptsLeft} attempts remaining.`
          );
          return;
        }

        setError(response?.error || 'Login failed. Please try again.');
        return;
      }

      const userData = response.user;

      if (checkIsAdmin(userData)) {
        setShowBlockedModal(true);

        localStorage.removeItem('accessToken');
        localStorage.removeItem('refreshToken');
        localStorage.removeItem('user');
        localStorage.removeItem('userRole');

        return;
      }

      const isTutor = checkIsTutor(userData);

      if (loginRole === 'student' && isTutor) {
        setRoleError(
          'This is a TUTOR account. Please select "Tutor" to login.'
        );

        localStorage.removeItem('accessToken');
        localStorage.removeItem('refreshToken');
        localStorage.removeItem('user');
        localStorage.removeItem('userRole');

        return;
      }

      if (loginRole === 'tutor' && !isTutor) {
        setRoleError(
          'This is a STUDENT account. Please select "Student" to login.'
        );

        localStorage.removeItem('accessToken');
        localStorage.removeItem('refreshToken');
        localStorage.removeItem('user');
        localStorage.removeItem('userRole');

        return;
      }

      if (rememberMe) {
        setPendingUserData({ userData, isTutor });
        setShowSavePrompt(true);
        return;
      }

      completeLogin(userData, isTutor);

    } catch (err) {
      console.error('Login error:', err);

      const msg = err.message || '';

      if (msg.toLowerCase().includes('suspend')) {
        setBannedInfo({ message: msg });
      } else if (msg.toLowerCase().includes('inactive')) {
        setInactive(true);
      } else if (msg.toLowerCase().includes('verify')) {
        setNeedsVerification(true);
        setUnverifiedEmail(email);
        setError('Please verify your email before logging in.');
      } else {
        setError(msg || 'Invalid email or password. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  // ============================================
  // RESEND VERIFICATION
  // ============================================

  const handleResendVerification = async () => {
    try {
      setLoading(true);

      const response = await authService.resendVerification(unverifiedEmail);

      if (response.success) {
        setResendSuccess(true);

        setTimeout(() => {
          setResendSuccess(false);
        }, 5000);
      } else {
        alert(
          response.error ||
          'Failed to resend verification email. Please try again.'
        );
      }
    } catch (err) {
      alert(
        err.message ||
        'Failed to resend verification email. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  // ============================================
  // ROLE CHANGE
  // ============================================

  const handleRoleChange = (role) => {
    setLoginRole(role);
    setRoleError('');
    setError('');
    setBannedInfo(null);
    setInactive(false);
    setLockedInfo(null);
    setShowBlockedModal(false);
  };

  // ============================================
  // SESSION LOADING SCREEN
  // ============================================

  if (isCheckingSession) {
    return (
      <div className="login-wrapper">
        <div className="login-container login-container-loading">
          <section className="login-right">
            <div className="login-card login-card-center">
              <div className="loading-spinner" />
              <p>Checking your session...</p>
            </div>
          </section>
        </div>
      </div>
    );
  }

  const fieldsLocked =
    loading || !!bannedInfo || inactive || !!lockedInfo;

  // ============================================
  // LOGIN PAGE
  // ============================================

  return (
    <div className="login-wrapper">

      <div className="login-container login-container-new">

        {/* ============ HERO (left) ============ */}
        <section className="login-left">

          <div className="login-brand">
            <div className="login-brand-mark">
              <IconCap width={22} height={22} strokeWidth={1.8} />
            </div>

            <div className="login-brand-text">
              <span className="login-brand-name">EduSpantech</span>
              <span className="login-brand-sub">Global Education Platform</span>
            </div>
          </div>

          <div className="hero-copy">
            <h1 className="brand-headline">
              Learn. Practice.
              <span className="highlight"> Excel.</span>
            </h1>

            <p className="brand-description">
              Get expert online tutoring, revision resources and
              personalised learning — anytime, anywhere.
            </p>
          </div>

          <div className="brand-stats">

            <div className="stat">
              <span className="stat-icon"><IconCap width={20} height={20} /></span>

              <span
                className="stat-number"
                title={
                  studentCount !== null
                    ? `${studentCount.toLocaleString()} registered students`
                    : 'Loading student count'
                }
              >
                {formatStudentCount(studentCount)}
              </span>

              <span className="stat-label">Students</span>
            </div>

            <div className="stat-divider" />

            <div className="stat">
              <span className="stat-icon"><IconStar width={20} height={20} /></span>
              <span className="stat-number">4.9/5</span>
              <span className="stat-label">Satisfaction Rate</span>
            </div>

            <div className="stat-divider" />

            <div className="stat">
              <span className="stat-icon"><IconBuilding width={20} height={20} /></span>
              <span className="stat-number">26</span>
              <span className="stat-label">SA Universities</span>
            </div>

          </div>

          <div className="login-hero-image">

            {!heroImageLoading && heroImage?.url ? (
              <img
                src={heroImage.url}
                alt={heroImage.alt_text || 'EduSpantech student learning'}
                className="hero-student-image"
              />
            ) : (
              <HeroIllustration />
            )}

            <div className="hero-image-overlay" />

          </div>

        </section>

        {/* ============ LOGIN CARD (right) ============ */}
        <section className="login-right">

          <div className="login-card">

            <div className="login-header">
              <h2>Welcome Back</h2>
              <p>Sign in to continue your learning journey</p>
            </div>

            <div className="role-tabs">

              <button
                type="button"
                className={`role-tab ${loginRole === 'student' ? 'active' : ''}`}
                onClick={() => handleRoleChange('student')}
                aria-pressed={loginRole === 'student'}
              >
                <span className="role-icon"><IconCap width={16} height={16} /></span>
                Student
              </button>

              <button
                type="button"
                className={`role-tab ${loginRole === 'tutor' ? 'active' : ''}`}
                onClick={() => handleRoleChange('tutor')}
                aria-pressed={loginRole === 'tutor'}
              >
                <span className="role-icon"><IconTutor width={16} height={16} /></span>
                Tutor
              </button>

              <Link
                to="/parent"
                className="role-tab parent-role-tab"
                onClick={() => {
                  console.log('Navigating to public Parent Home: /parent');
                }}
              >
                <span className="role-icon"><IconShield width={16} height={16} /></span>
                Parent/Guardian
              </Link>

            </div>

            {roleError && (
              <div className="login-role-error" role="alert">
                <span className="notice-icon"><IconAlertTriangle /></span>
                <span>{roleError}</span>
              </div>
            )}

            {bannedInfo && (
              <div className="login-banned-notice" role="alert">
                <div className="banned-icon notice-icon"><IconBan width={20} height={20} /></div>

                <div className="banned-content">
                  <p><strong>Account suspended</strong></p>
                  <p>{bannedInfo.message}</p>

                  <p className="banned-help">
                    If you believe this is a mistake, contact{' '}
                    <a href="mailto:support@eduspantech.com">
                      support@eduspantech.com
                    </a>
                  </p>
                </div>
              </div>
            )}

            {inactive && (
              <div className="login-inactive-notice" role="alert">
                <div className="inactive-icon notice-icon"><IconPause width={20} height={20} /></div>

                <div className="inactive-content">
                  <p><strong>Account inactive</strong></p>

                  <p>
                    Your account has been deactivated.
                    You cannot sign in at this time.
                  </p>

                  <p className="inactive-help">
                    Contact{' '}
                    <a href="mailto:support@eduspantech.com">
                      support@eduspantech.com
                    </a>{' '}
                    for assistance.
                  </p>
                </div>
              </div>
            )}

            {lockedInfo && (
              <div className="login-locked-notice" role="alert">
                <div className="locked-icon notice-icon"><IconLock width={20} height={20} /></div>

                <div className="locked-content">
                  <p><strong>Too many failed attempts</strong></p>

                  <p>
                    {lockedInfo.message} Please wait{' '}
                    <strong>
                      {Math.ceil((lockedInfo.retryAfter || 0) / 60)}
                      {' '}minute(s)
                    </strong>{' '}
                    before trying again.
                  </p>
                </div>
              </div>
            )}

            {needsVerification && (
              <div className="login-verification-notice" role="alert">
                <div className="verification-icon notice-icon"><IconMail width={20} height={20} /></div>

                <div className="verification-content">
                  <p><strong>Verify your email address</strong></p>

                  <p>
                    We sent a verification link to{' '}
                    <strong>{unverifiedEmail}</strong>
                  </p>

                  <div className="verification-actions">
                    <button
                      type="button"
                      onClick={handleResendVerification}
                      disabled={loading}
                      className="resend-btn"
                    >
                      {loading
                        ? 'Sending...'
                        : 'Resend verification email'}
                    </button>

                    {resendSuccess && (
                      <span className="resend-success">
                        Email sent! Check your inbox.
                      </span>
                    )}
                  </div>

                  <p className="verification-help">
                    Check your spam folder if you don't see the email.
                  </p>
                </div>
              </div>
            )}

            {error &&
              !needsVerification &&
              !roleError &&
              !bannedInfo &&
              !inactive &&
              !lockedInfo && (
                <div className="login-error" role="alert">
                  <span className="error-icon notice-icon"><IconXCircle /></span>

                  <span>
                    {error}

                    {attemptsLeft !== null && attemptsLeft > 0 && (
                      <strong className="attempts-left">
                        {' '}({attemptsLeft} attempts left)
                      </strong>
                    )}
                  </span>
                </div>
              )}

            <form onSubmit={handleSubmit} className="login-form">

              <div className="form-group relative">

                <label htmlFor="login-email">Email Address</label>

                <div className="input-field">
                  <span className="field-icon"><IconMail /></span>

                  <input
                    id="login-email"
                    ref={emailInputRef}
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value.trim())}
                    onClick={() => {
                      if (savedAccounts.length > 0) {
                        setShowSavedAccounts(true);
                      }
                    }}
                    onFocus={() => {
                      if (savedAccounts.length > 0) {
                        setShowSavedAccounts(true);
                      }
                    }}
                    placeholder="you@example.com"
                    required
                    autoComplete="username"
                    disabled={fieldsLocked}
                  />
                </div>

                {showSavedAccounts && savedAccounts.length > 0 && (
                  <div
                    className="saved-accounts-dropdown"
                    ref={dropdownRef}
                  >
                    <div className="saved-accounts-header">
                      Saved Accounts
                    </div>

                    {savedAccounts.map((account, idx) => (
                      <div
                        key={account.email || idx}
                        className="saved-account-item"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSelectAccount(account);
                        }}
                      >
                        <div className="account-avatar">
                          {account.avatar ? (
                            <img
                              src={account.avatar}
                              alt={account.name}
                              className="custom-modal-avatar-img"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                              }}
                            />
                          ) : (
                            (account.name || 'U').charAt(0).toUpperCase()
                          )}
                        </div>

                        <div className="account-info">
                          <span className="account-email">
                            {account.email}
                          </span>

                          <span className="account-name">
                            {account.name}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

              </div>

              <div className="form-group">

                <label htmlFor="login-password">Password</label>

                <div className="input-field password-field">

                  <span className="field-icon"><IconLock /></span>

                  <input
                    id="login-password"
                    ref={passwordInputRef}
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    required
                    autoComplete="current-password"
                    disabled={fieldsLocked}
                  />

                  <button
                    type="button"
                    className="toggle-password"
                    onClick={() => setShowPassword(!showPassword)}
                    disabled={fieldsLocked}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <IconEyeOff /> : <IconEye />}
                  </button>

                </div>
              </div>

              <div className="form-options">

                <label className="remember-me" htmlFor="login-remember">
                  <input
                    id="login-remember"
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                  />

                  <span>Remember me</span>
                </label>

                <Link to="/forgot-password" className="forgot-link">
                  Forgot password?
                </Link>

              </div>

              <button
                type="submit"
                disabled={
                  loading ||
                  !!bannedInfo ||
                  inactive ||
                  !!lockedInfo
                }
                className="login-button"
              >
                {loading ? (
                  <>
                    <span className="spinner" />
                    Signing in...
                  </>
                ) : lockedInfo ? (
                  <>
                    <IconLock width={16} height={16} />
                    Temporarily locked
                  </>
                ) : bannedInfo ? (
                  <>
                    <IconBan width={16} height={16} />
                    Account suspended
                  </>
                ) : inactive ? (
                  <>
                    <IconPause width={16} height={16} />
                    Account inactive
                  </>
                ) : (
                  <>
                    Sign In
                    <IconArrow />
                  </>
                )}
              </button>

            </form>

            <div className="login-footer">
              <p>
                Don't have an account?{' '}
                <Link to="/register">Create an account →</Link>
              </p>
            </div>

          </div>

        </section>

      </div>

      {showBlockedModal && (
        <div className="save-password-overlay">
          <div className="save-password-modal" role="dialog" aria-modal="true">
            <div className="modal-status-icon modal-status-icon-danger">
              <IconBan width={26} height={26} />
            </div>

            <h3>Invalid Credentials</h3>

            <p>
              The email or password you entered is incorrect.
              Please try again.
            </p>

            <button
              type="button"
              className="btn-save"
              onClick={() => setShowBlockedModal(false)}
              style={{ width: '100%' }}
            >
              Try Again
            </button>
          </div>
        </div>
      )}

      {showSavePrompt && (
        <div className="save-password-overlay">

          <div className="save-password-modal" role="dialog" aria-modal="true">

            <button
              type="button"
              className="modal-close-btn"
              onClick={handleNeverSave}
              aria-label="Close"
            >
              <IconClose />
            </button>

            <div className="save-password-header">
              <div className="save-password-icons">
                <span className="key-icon"><IconKey width={22} height={22} /></span>
              </div>

              <h3>Save login details?</h3>
            </div>

            <div className="save-password-body">

              <p>
                Save your email to log in faster next time on this device.
              </p>

              <div className="input-row">
                <label>Username</label>

                <div className="input-box">
                  <span>{email}</span>
                </div>
              </div>

            </div>

            <div className="save-password-actions">

              <button
                type="button"
                className="btn-never"
                onClick={handleNeverSave}
              >
                Never
              </button>

              <button
                type="button"
                className="btn-save"
                onClick={handleSavePassword}
              >
                Save
              </button>

            </div>

            <p className="save-password-footer">
              Your email will be saved locally on this device
              for faster login.
            </p>

          </div>

        </div>
      )}

    </div>
  );
};

export default Login;
