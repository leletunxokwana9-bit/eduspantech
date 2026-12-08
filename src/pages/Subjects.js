
// src/pages/Subjects.js
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSubjectsPage } from '../hooks/useSubjectsPage';
import './Subjects.css';

const SORT_MODES = ['popular', 'name', 'newest'];

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const CANONICAL_GRADES = {
  'grade-8-9': { key: 'grade8-9', label: 'Grade 8 – 9', tier: '8-9' },
  'grade-10-11': { key: 'grade10-11', label: 'Grade 10 – 11', tier: '10-11' },
  'grade-12': { key: 'grade12', label: 'Grade 12', tier: '12' },
  'grade8-9': { key: 'grade8-9', label: 'Grade 8 – 9', tier: '8-9' },
  'grade10-11': { key: 'grade10-11', label: 'Grade 10 – 11', tier: '10-11' },
  'grade12': { key: 'grade12', label: 'Grade 12', tier: '12' },
  tertiary: { key: 'tertiary', label: 'Tertiary (Years 1 – 2)', tier: 'tertiary' },
};

const TIER_TO_KEY = {
  '8-9': 'grade8-9',
  '10-11': 'grade10-11',
  '12': 'grade12',
  tertiary: 'tertiary',
};

const canonicalGrade = (raw) => {
  if (!raw) return null;
  const clean = String(raw).trim().toLowerCase();
  return CANONICAL_GRADES[clean] || null;
};

const parseLevel = (raw) => {
  if (!raw) return null;
  const k = String(raw).trim().toLowerCase();

  if (k.includes('tertiary')) {
    const m = k.match(/(\d+)/);
    return { tertiary: true, year: m ? parseInt(m[1], 10) : null, grades: [] };
  }

  const nums = (k.match(/\d+/g) || [])
    .map((n) => parseInt(n, 10))
    .filter((n) => n >= 1 && n <= 12);

  if (nums.length === 0) return null;

  if (nums.length >= 2 && nums[1] > nums[0]) {
    const range = [];
    for (let n = nums[0]; n <= nums[1]; n++) range.push(n);
    return { tertiary: false, year: null, grades: range };
  }

  return { tertiary: false, year: null, grades: [nums[0]] };
};

// A subject with no readable grade is kept (shown everywhere), as before.
const levelsOverlap = (a, b) => {
  if (!a || !b) return true;
  if (a.tertiary !== b.tertiary) return false;
  if (a.tertiary) return a.year === null || b.year === null || a.year === b.year;
  return a.grades.some((g) => b.grades.includes(g));
};

const tierOfLevel = (level) => {
  if (!level) return null;
  if (level.tertiary) return 'tertiary';

  const g = level.grades[0];
  if (g === 8 || g === 9) return '8-9';
  if (g === 10 || g === 11) return '10-11';
  if (g === 12) return '12';
  return null;
};

const levelLabel = (raw) => {
  const l = parseLevel(raw);
  if (!l) return null;

  if (l.tertiary) return l.year ? `Tertiary – Year ${l.year}` : 'Tertiary';
  if (l.grades.length === 1) return `Grade ${l.grades[0]}`;

  return `Grade ${l.grades[0]} – ${l.grades[l.grades.length - 1]}`;
};

const monogram = (name) => {
  if (!name) return '?';

  const cleaned = String(name).replace(/[^A-Za-z0-9 ]/g, '').trim();
  if (!cleaned) return '?';

  const parts = cleaned.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();

  return (parts[0][0] + parts[1][0]).toUpperCase();
};

const formatYearRange = (min, max) => {
  if (!min && !max) return null;
  if (min && max && min !== max) return `${min}–${max}`;
  return String(min || max);
};

const buildSearchIndex = (subject, categories, grades) => {
  const cat = categories.find(
    (c) => c.key === subject.category_key || c.id === subject.category_id
  );
  const grade = grades.find((g) => g.key === subject.grade_key);

  return [
    subject.name || '',
    subject.description || '',
    subject.long_description || '',
    cat?.name || '',
    grade?.label || '',
    subject.code || '',
  ]
    .join(' ')
    .toLowerCase();
};

const getSubjectStats = (subject) => {
  const stats = subject.stats || {};

  return {
    topicsCovered:
      typeof stats.topicsCovered === 'number'
        ? stats.topicsCovered
        : typeof subject.topics_count === 'number'
          ? subject.topics_count
          : null,
    topicsTotal:
      typeof stats.topicsTotal === 'number' ? stats.topicsTotal : null,
    lessonCount:
      typeof stats.lessonCount === 'number'
        ? stats.lessonCount
        : typeof subject.lessons_count === 'number'
          ? subject.lessons_count
          : null,
    paperCount:
      typeof stats.paperCount === 'number'
        ? stats.paperCount
        : typeof subject.past_papers_count === 'number'
          ? subject.past_papers_count
          : null,
    mockCount:
      typeof stats.mockCount === 'number'
        ? stats.mockCount
        : typeof subject.mocks_count === 'number'
          ? subject.mocks_count
          : null,
  };
};

const SubjectIcon = ({ subject, className = '' }) => {
  const icon = subject.icon || subject.emoji || '';

  return (
    <span
      className={`subjects-page-icon ${className}`}
      style={{ '--subject-color': subject.color || '#7c3aed' }}
      aria-hidden="true"
    >
      {icon || monogram(subject.name)}
    </span>
  );
};

const EmptyState = ({ title, hint, action, onAction }) => (
  <div className="subjects-empty-block">
    <div className="subjects-empty-icon" aria-hidden="true">
      <span>⌕</span>
    </div>
    <h3 className="subjects-empty-title">{title}</h3>
    <p className="subjects-empty-hint">{hint}</p>
    {action && onAction && (
      <button type="button" className="subjects-retry-btn" onClick={onAction}>
        {action}
      </button>
    )}
  </div>
);

const Subjects = () => {
  const {
    data,
    loading,
    error,
    access,
    selectedGrade,
    setSelectedGrade,
    selectedCategory,
    setSelectedCategory,
    search,
    setSearch,
    sortBy,
    setSortBy,
    papersSubject,
    setPapersSubject,
    papersYear,
    setPapersYear,
    papersSession,
    setPapersSession,
    jumpBackIn,
    text,
    retry,
  } = useSubjectsPage();

  const [viewMode, setViewMode] = useState(() => {
    try {
      return localStorage.getItem('eduspantech-subjects-view') || 'list';
    } catch {
      return 'list';
    }
  });

  const [expandedSubjects, setExpandedSubjects] = useState(() => new Set());
  const [otherLevelOpen, setOtherLevelOpen] = useState(false);
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  const [showAllCategories, setShowAllCategories] = useState(false);

  const subjectsRef = useRef(null);
  const papersRef = useRef(null);

  const allSubjects = data?.subjects || [];
  const categories = data?.categories || [];
  const grades = data?.grades || [];
  const papers = data?.papers || [];

  const effectiveTier = useMemo(() => {
    const grade = canonicalGrade(selectedGrade);
    return grade?.tier || access?.tier || '8-9';
  }, [selectedGrade, access?.tier]);

  const canSwitchLevel = Boolean(access?.canSwitchLevel || access?.crossLevel);

  const selectedLevel = useMemo(
    () => parseLevel(selectedGrade || effectiveTier),
    [selectedGrade, effectiveTier]
  );

  const visibleSubjects = useMemo(() => {
    return allSubjects.filter((subject) => {
      const subjectLevel = parseLevel(
        subject.grade_label ||
          subject.grade_name ||
          subject.grade ||
          subject.level ||
          ''
      );

      if (!levelsOverlap(subjectLevel, selectedLevel)) return false;

      if (selectedCategory) {
        const matchesCategory =
          subject.category_key === selectedCategory ||
          String(subject.category_id) === String(selectedCategory);

        if (!matchesCategory) return false;
      }

      return true;
    });
  }, [allSubjects, selectedLevel, selectedCategory]);

  const subjectSearchIndex = useMemo(() => {
    return new Map(
      visibleSubjects.map((subject) => [
        subject.id,
        buildSearchIndex(subject, categories, grades),
      ])
    );
  }, [visibleSubjects, categories, grades]);

  const filteredSubjects = useMemo(() => {
    const query = search.trim().toLowerCase();

    let result = visibleSubjects.filter((subject) => {
      if (!query) return true;
      return (subjectSearchIndex.get(subject.id) || '').includes(query);
    });

    if (sortBy === 'name') {
      result = [...result].sort((a, b) =>
        String(a.name || '').localeCompare(String(b.name || ''))
      );
    } else if (sortBy === 'newest') {
      result = [...result].sort((a, b) => {
        const aDate = new Date(a.created_at || 0).getTime();
        const bDate = new Date(b.created_at || 0).getTime();
        return bDate - aDate;
      });
    } else {
      result = [...result].sort((a, b) => {
        const aPopularity = Number(a.popularity || a.views || 0);
        const bPopularity = Number(b.popularity || b.views || 0);
        return bPopularity - aPopularity;
      });
    }

    return result;
  }, [visibleSubjects, search, sortBy, subjectSearchIndex]);

  const visibleCategories = useMemo(() => {
    const counts = new Map();

    visibleSubjects.forEach((subject) => {
      const key = subject.category_key || String(subject.category_id || '');
      counts.set(key, (counts.get(key) || 0) + 1);
    });

    return categories
      .map((category) => ({
        ...category,
        count: counts.get(category.key || String(category.id)) || 0,
      }))
      .filter((category) => category.count > 0);
  }, [categories, visibleSubjects]);

  const categoryList = showAllCategories
    ? visibleCategories
    : visibleCategories.slice(0, 5);

  const filteredPapers = useMemo(() => {
    return papers.filter((paper) => {
      const subjectMatches =
        papersSubject === 'all' ||
        String(paper.subject_id) === String(papersSubject);

      const yearMatches =
        papersYear === 'all' || String(paper.year) === String(papersYear);

      const sessionMatches =
        papersSession === 'all' || paper.session === papersSession;

      return subjectMatches && yearMatches && sessionMatches;
    });
  }, [papers, papersSubject, papersYear, papersSession]);

  const papersYears = useMemo(
    () =>
      [...new Set(papers.map((paper) => paper.year).filter(Boolean))].sort(
        (a, b) => Number(b) - Number(a)
      ),
    [papers]
  );

  const papersSessions = useMemo(
    () =>
      [...new Set(papers.map((paper) => paper.session).filter(Boolean))].sort(),
    [papers]
  );

  const papersBySubject = useMemo(() => {
    return filteredPapers.reduce((groups, paper) => {
      const key = String(paper.subject_id);
      if (!groups[key]) groups[key] = [];
      groups[key].push(paper);
      return groups;
    }, {});
  }, [filteredPapers]);

  useEffect(() => {
    try {
      localStorage.setItem('eduspantech-subjects-view', viewMode);
    } catch {
      // Storage may be disabled. The selected view still works for this visit.
    }
  }, [viewMode]);

  useEffect(() => {
    setExpandedSubjects(new Set());
  }, [selectedGrade, selectedCategory, search]);

  const toggleExpanded = (subjectId) => {
    setExpandedSubjects((current) => {
      const next = new Set(current);

      if (next.has(subjectId)) {
        next.delete(subjectId);
      } else {
        next.add(subjectId);
      }

      return next;
    });
  };

  const expandAll = () => {
    setExpandedSubjects(new Set(filteredSubjects.map((subject) => subject.id)));
  };

  const collapseAll = () => setExpandedSubjects(new Set());

  const clearFilters = () => {
    setSearch('');
    setSelectedCategory(null);
    setSortBy('popular');
  };

  const jumpToPapers = () => {
    papersRef.current?.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  const jumpToSubjects = () => {
    subjectsRef.current?.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  const getCategoryName = (subject) => {
    const category = categories.find(
      (item) =>
        item.key === subject.category_key ||
        String(item.id) === String(subject.category_id)
    );

    return category?.name || '';
  };

  const getGradeName = (subject) => {
    return (
      subject.grade_label ||
      subject.grade_name ||
      subject.grade ||
      subject.level ||
      ''
    );
  };

  const getPaperRange = (subject) => {
    const subjectPapers = papers.filter(
      (paper) => String(paper.subject_id) === String(subject.id)
    );

    if (subjectPapers.length === 0) return null;

    const years = subjectPapers
      .map((paper) => Number(paper.year))
      .filter(Boolean);

    if (years.length === 0) return null;

    return formatYearRange(Math.min(...years), Math.max(...years));
  };

  const getSubjectDescription = (subject) =>
    subject.description || subject.long_description || '';

  const getSubjectStatsForCard = (subject) => getSubjectStats(subject);

  const getSubjectContentAvailable = (subject) => {
    const stats = getSubjectStatsForCard(subject);

    return (
      (stats.lessonCount || 0) > 0 ||
      (stats.topicsCovered || 0) > 0 ||
      (stats.paperCount || 0) > 0 ||
      (stats.mockCount || 0) > 0
    );
  };

  const renderSubjectStats = (subject, compact = false) => {
    const stats = getSubjectStatsForCard(subject);
    const paperRange = getPaperRange(subject);

    return (
      <dl
        className={`subjects-page-stats ${
          compact ? 'subjects-page-stats-compact' : ''
        }`}
      >
        {typeof stats.topicsCovered === 'number' && (
          <div>
            <dt>{text('stat_topics') || 'Topics'}</dt>
            <dd>
              {stats.topicsCovered}
              {stats.topicsTotal ? ` of ${stats.topicsTotal}` : ''}
            </dd>
          </div>
        )}

        {typeof stats.lessonCount === 'number' && (
          <div>
            <dt>{text('stat_lessons') || 'Lessons'}</dt>
            <dd>{stats.lessonCount}</dd>
          </div>
        )}

        {typeof stats.paperCount === 'number' && (
          <div>
            <dt>{text('stat_past_papers') || 'Past papers'}</dt>
            <dd>
              {stats.paperCount}
              {paperRange && (
                <span className="subjects-page-range"> ({paperRange})</span>
              )}
            </dd>
          </div>
        )}

        {typeof stats.mockCount === 'number' && (
          <div>
            <dt>{text('stat_mocks') || 'Mocks'}</dt>
            <dd>{stats.mockCount}</dd>
          </div>
        )}
      </dl>
    );
  };

  const renderExpandedSubject = (subject) => {
    const description = getSubjectDescription(subject);
    const stats = getSubjectStatsForCard(subject);
    const hasContent = getSubjectContentAvailable(subject);

    return (
      <div className="subjects-expanded-content">
        {description && <p className="subjects-expanded-description">{description}</p>}

        {hasContent ? (
          renderSubjectStats(subject)
        ) : (
          <p className="subjects-page-coming-soon">
            {text('coming_soon_label') || 'Content coming soon'}
          </p>
        )}

        <div className="subjects-page-card-footer">
          <Link
            to={`/subjects/${subject.slug}`}
            className="subjects-view-link"
          >
            {text('view_subject_label') || 'View Subject'} →
          </Link>

          <Link
            to={`/subjects/${subject.slug}/papers`}
            className="subjects-page-arrow-btn"
            aria-label={text('view_papers_label') || 'View past papers'}
          >
            →
          </Link>
        </div>
      </div>
    );
  };

  const renderSubjectRow = (subject) => {
    const isExpanded = expandedSubjects.has(subject.id);
    const stats = getSubjectStatsForCard(subject);
    const grade = getGradeName(subject);
    const description = getSubjectDescription(subject);

    return (
      <article
        key={subject.id}
        className={`subjects-list-item ${
          isExpanded ? 'is-expanded' : ''
        }`}
      >
        <button
          type="button"
          className="subjects-list-trigger"
          aria-expanded={isExpanded}
          aria-controls={`subject-details-${subject.id}`}
          onClick={() => toggleExpanded(subject.id)}
        >
          <SubjectIcon subject={subject} />

          <span className="subjects-list-main">
            <span className="subjects-list-title-line">
              <strong>{subject.name}</strong>
              {grade && <span className="subjects-grade-badge">{grade}</span>}
            </span>

            {description && (
              <span className="subjects-list-description">{description}</span>
            )}
          </span>

          <span className="subjects-list-meta">
            {typeof stats.lessonCount === 'number' && (
              <span>
                <span className="subjects-list-meta-value">
                  {stats.lessonCount}
                </span>
                <span className="subjects-list-meta-label">
                  {stats.lessonCount === 1 ? 'lesson' : 'lessons'}
                </span>
              </span>
            )}

            {typeof stats.topicsCovered === 'number' && (
              <span>
                <span className="subjects-list-meta-value">
                  {stats.topicsCovered}
                </span>
                <span className="subjects-list-meta-label">
                  {stats.topicsCovered === 1 ? 'topic' : 'topics'}
                </span>
              </span>
            )}
          </span>

          <span className="subjects-list-chevron" aria-hidden="true">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </span>
        </button>

        {isExpanded && (
          <div
            id={`subject-details-${subject.id}`}
            className="subjects-list-expanded"
          >
            {renderExpandedSubject(subject)}
          </div>
        )}
      </article>
    );
  };

  const renderSubjectGridCard = (subject) => {
    const stats = getSubjectStatsForCard(subject);
    const description = getSubjectDescription(subject);
    const grade = getGradeName(subject);
    const hasContent = getSubjectContentAvailable(subject);

    return (
      <article key={subject.id} className="subjects-page-card">
        <div className="subjects-page-card-top">
          <SubjectIcon subject={subject} />
          {grade && <span className="subjects-grade-badge">{grade}</span>}
        </div>

        <h3>{subject.name}</h3>

        {description && <p>{description}</p>}

        {hasContent ? (
          renderSubjectStats(subject)
        ) : (
          <p className="subjects-page-coming-soon">
            {text('coming_soon_label') || 'Content coming soon'}
          </p>
        )}

        <div className="subjects-page-card-footer">
          <Link
            to={`/subjects/${subject.slug}`}
            className="subjects-view-link"
          >
            {text('view_subject_label') || 'View Subject'} →
          </Link>

          <Link
            to={`/subjects/${subject.slug}/papers`}
            className="subjects-page-arrow-btn"
            aria-label={text('view_papers_label') || 'View past papers'}
          >
            →
          </Link>
        </div>
      </article>
    );
  };

  if (loading) {
    return (
      <div className="subjects-page">
        <div className="subjects-skeleton subjects-skeleton-hero" />
        <div className="subjects-skeleton subjects-skeleton-filter" />
        <div className="subjects-skeleton subjects-skeleton-card" />
        <div className="subjects-skeleton subjects-skeleton-card" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="subjects-page">
        <div className="subjects-page-error">
          <h2>{text('subjects_error_title') || 'Unable to load subjects'}</h2>
          <p>{error}</p>
          <button
            type="button"
            className="subjects-retry-btn"
            onClick={retry}
          >
            {text('retry_label') || 'Try again'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="subjects-page">
      <section className="subjects-hero">
        <div className="subjects-hero-content">
          <span className="subjects-hero-eyebrow">
            {text('subjects_eyebrow') || 'Explore & Learn'}
          </span>

          <h1 className="subjects-hero-title">
            {text('subjects_title') || 'Subjects'}
          </h1>

          <p className="subjects-hero-subtext">
            {text('subjects_subtitle') ||
              'Discover our wide range of subjects and start your learning journey today.'}
          </p>
        </div>
      </section>

      <section className="subjects-filter-section">
        {selectedGrade && (
          <div className="subjects-viewing-line">
            Viewing subjects for{' '}
            <strong>{canonicalGrade(selectedGrade)?.label || selectedGrade}</strong>
          </div>
        )}

        <div className="subjects-toolbar">
          <label className="subjects-search">
            <span className="subjects-search-icon" aria-hidden="true">
              ⌕
            </span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={text('search_subjects_placeholder') || 'Search for a subject...'}
              aria-label={text('search_subjects_placeholder') || 'Search for a subject'}
            />
            {search && (
              <button
                type="button"
                className="subjects-search-clear"
                onClick={() => setSearch('')}
                aria-label="Clear search"
              >
                ×
              </button>
            )}
          </label>

          <label className="subjects-sort-inline">
            <span>{text('sort_by_label') || 'Sort by'}</span>
            <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
              <option value="popular">{text('sort_popular') || 'Popular'}</option>
              <option value="name">{text('sort_name') || 'Name'}</option>
              <option value="newest">{text('sort_newest') || 'Newest'}</option>
            </select>
          </label>

          <div className="subjects-view-toggle" role="group" aria-label="Subject display">
            <button
              type="button"
              className={viewMode === 'list' ? 'active' : ''}
              onClick={() => setViewMode('list')}
              aria-pressed={viewMode === 'list'}
            >
              <span aria-hidden="true">☷</span>
              {text('view_list') || 'List'}
            </button>
            <button
              type="button"
              className={viewMode === 'grid' ? 'active' : ''}
              onClick={() => setViewMode('grid')}
              aria-pressed={viewMode === 'grid'}
            >
              <span aria-hidden="true">▦</span>
              {text('view_grid') || 'Grid'}
            </button>
          </div>
        </div>

        <div className="subjects-category-row">
          <span className="subjects-section-title">
            {text('category_label') || 'CATEGORY'}
          </span>

          <button
            type="button"
            className={`filter-pill ${!selectedCategory ? 'active' : ''}`}
            onClick={() => setSelectedCategory(null)}
          >
            {text('filter_all') || 'All'}
            <span className="filter-pill-count">{visibleSubjects.length}</span>
          </button>

          {categoryList.map((category) => (
            <button
              key={category.id || category.key}
              type="button"
              className={`filter-pill filter-pill-cat ${
                selectedCategory === (category.key || String(category.id))
                  ? 'active'
                  : ''
              }`}
              onClick={() =>
                setSelectedCategory(category.key || String(category.id))
              }
            >
              {category.icon && <span>{category.icon}</span>}
              {category.name}
              <span className="filter-pill-count">{category.count}</span>
            </button>
          ))}

          {visibleCategories.length > 5 && (
            <button
              type="button"
              className="subjects-category-toggle"
              onClick={() => setShowAllCategories((value) => !value)}
            >
              {showAllCategories ? 'Show less' : 'More categories'}
            </button>
          )}
        </div>

        <div className="subjects-filter-footer">
          <p>
            {text('showing_subjects') || 'Showing'}{' '}
            <strong>{filteredSubjects.length}</strong>{' '}
            {text('subjects_label') || 'subjects'}
          </p>

          {(search || selectedCategory) && (
            <button
              type="button"
              className="subjects-clear-filters-btn"
              onClick={clearFilters}
            >
              {text('clear_filters_label') || 'Clear filters'}
            </button>
          )}
        </div>
      </section>

      <section
        ref={subjectsRef}
        className="subjects-results"
        aria-label="Subjects"
      >
        <div className="subjects-section-header">
          <div>
            <h2>{text('browse_subjects_title') || 'Browse Subjects'}</h2>
            <p>
              {text('browse_subjects_subtitle') ||
                'Choose a subject to explore its lessons, topics and resources.'}
            </p>
          </div>

          {viewMode === 'list' && filteredSubjects.length > 1 && (
            <div className="subjects-expand-controls">
              <button type="button" onClick={expandAll}>
                Expand all
              </button>
              <button type="button" onClick={collapseAll}>
                Collapse all
              </button>
            </div>
          )}
        </div>

        {filteredSubjects.length === 0 ? (
          <EmptyState
            title={text('no_subjects_title') || 'No subjects found'}
            hint={
              text('no_subjects_hint') ||
              'Try changing your search or selecting another category.'
            }
            action={text('clear_filters_label') || 'Clear filters'}
            onAction={clearFilters}
          />
        ) : viewMode === 'list' ? (
          <div className="subjects-list">
            {filteredSubjects.map(renderSubjectRow)}
          </div>
        ) : (
          <div className="subjects-grid">
            {filteredSubjects.map(renderSubjectGridCard)}
          </div>
        )}
      </section>

      <section
        className="subjects-jumpback"
        aria-labelledby="subjects-jumpback-title"
      >
        <div className="subjects-section-header">
          <div>
            <h2 id="subjects-jumpback-title">
              {text('jump_back_in_title') || 'Recently viewed'}
            </h2>

            <p>
              {text('jump_back_in_subtitle') ||
                'Subjects and papers you have opened recently.'}
            </p>
          </div>
        </div>

        {jumpBackIn.length > 0 ? (
          <div className="subjects-jumpback-row">
            {jumpBackIn.map((item) => (
              <Link
                key={`${item.kind}-${item.id}`}
                to={item.href}
                className="subjects-jumpback-card"
              >
                <span className="subjects-jumpback-kind">
                  {item.kind === 'paper'
                    ? text('kind_paper') || 'Paper'
                    : item.kind === 'mock'
                      ? text('kind_mock') || 'Mock'
                      : text('kind_lesson') || 'Lesson'}
                </span>

                <span className="subjects-jumpback-title">{item.title}</span>

                {item.subtitle && (
                  <span className="subjects-jumpback-sub">
                    {item.subtitle}
                  </span>
                )}
              </Link>
            ))}
          </div>
        ) : (
          <EmptyState
            title="Nothing to show."
            hint="Recently opened subjects and papers will appear here."
          />
        )}
      </section>

      <section
        ref={papersRef}
        className="subjects-papers"
        aria-labelledby="subjects-papers-title"
      >
        <div className="subjects-section-header">
          <div>
            <h2 id="subjects-papers-title">
              {text('papers_title') || 'Past Papers & Memos'}
            </h2>

            <p>
              {text('papers_subtitle') ||
                'Practise with real exam papers and check against the memos.'}
            </p>
          </div>
        </div>

        <div className="subjects-papers-filters">
          <label className="subjects-papers-filter">
            <span>{text('papers_filter_subject') || 'Subject'}</span>

            <select
              value={papersSubject}
              onChange={(e) => setPapersSubject(e.target.value)}
            >
              <option value="all">{text('filter_all') || 'All'}</option>

              {visibleSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>

          <label className="subjects-papers-filter">
            <span>{text('papers_filter_year') || 'Year'}</span>

            <select
              value={papersYear}
              onChange={(e) => setPapersYear(e.target.value)}
            >
              <option value="all">{text('filter_all') || 'All'}</option>

              {papersYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>

          <label className="subjects-papers-filter">
            <span>{text('papers_filter_session') || 'Session'}</span>

            <select
              value={papersSession}
              onChange={(e) => setPapersSession(e.target.value)}
            >
              <option value="all">{text('filter_all') || 'All'}</option>

              {papersSessions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        </div>

        {filteredPapers.length === 0 ? (
          <EmptyState
            title={text('papers_empty') || 'No papers yet.'}
            hint="Try a different filter, or check back soon for more."
            action={text('clear_filters_label') || 'Clear filters'}
            onAction={() => {
              setPapersSubject('all');
              setPapersYear('all');
              setPapersSession('all');
            }}
          />
        ) : (
          Object.entries(papersBySubject).map(([subjectId, list]) => {
            const subject = visibleSubjects.find(
              (s) => String(s.id) === String(subjectId)
            );

            if (!subject) return null;

            return (
              <div key={subjectId} className="subjects-papers-group">
                <h3 className="subjects-papers-group-title">
                  {subject.name}
                </h3>

                <ul className="subjects-papers-list">
                  {list.map((p) => (
                    <li key={p.id} className="subjects-paper-row">
                      <span className="subjects-paper-meta">
                        <span className="subjects-paper-year">
                          {p.year || ''}
                        </span>

                        <span className="subjects-paper-session">
                          {p.session || ''}
                        </span>

                        <span className="subjects-paper-number">
                          {p.paper_number ||
                            (p.is_mock ? p.title : '') ||
                            ''}
                        </span>

                        {p.is_mock && (
                          <span className="subjects-paper-tag">
                            {text('tag_mock') || 'Mock'}
                          </span>
                        )}
                      </span>

                      <span className="subjects-paper-links">
                        {p.paper_url && (
                          <a
                            href={p.paper_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="subjects-paper-link"
                          >
                            {text('paper_label') || 'Paper'}
                          </a>
                        )}

                        {p.paper_url && p.memo_url && (
                          <span
                            className="subjects-paper-sep"
                            aria-hidden="true"
                          >
                            |
                          </span>
                        )}

                        {p.memo_url && (
                          <a
                            href={p.memo_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="subjects-paper-link"
                          >
                            {text('memo_label') || 'Memo'}
                          </a>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })
        )}
      </section>

      {canSwitchLevel && (
        <section
          className="subjects-other-levels"
          aria-labelledby="subjects-other-levels-title"
        >
          <button
            type="button"
            className="subjects-other-levels-toggle"
            aria-expanded={otherLevelOpen}
            onClick={() => setOtherLevelOpen((v) => !v)}
          >
            <h2 id="subjects-other-levels-title">
              {text('other_levels_title') || 'Explore other levels'}
            </h2>

            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={otherLevelOpen ? 'rotated' : ''}
              aria-hidden="true"
            >
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>

          {otherLevelOpen &&
            (data?.otherLevels?.length > 0 ? (
              <div className="subjects-other-levels-body">
                {data.otherLevels.map((lvl) => (
                  <button
                    key={lvl.tier}
                    type="button"
                    className={`subjects-other-level-pill ${
                      lvl.tier === effectiveTier ? 'active' : ''
                    }`}
                    onClick={() => {
                      if (!lvl.enabled && !access?.crossLevel) return;

                      setSelectedGrade(TIER_TO_KEY[lvl.tier] || null);
                      setSelectedCategory(null);
                    }}
                  >
                    {lvl.label}

                    {!lvl.enabled && !access?.crossLevel && (
                      <span
                        className="subjects-other-level-lock"
                        aria-hidden="true"
                      >
                        🔒
                      </span>
                    )}
                  </button>
                ))}
              </div>
            ) : (
              <EmptyState
                title="More levels coming soon."
                hint="You'll be able to explore other grades and tertiary subjects here as they're added."
              />
            ))}
        </section>
      )}
    </div>
  );
};

export default Subjects;
