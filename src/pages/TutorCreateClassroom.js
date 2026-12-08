// src/pages/TutorCreateClassroom.js
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Users, Loader2, CheckCircle } from 'lucide-react';
import { API_BASE_URL } from '../services/api';
import './TutorCreateClassroom.css';

const TutorCreateClassroom = () => {
  const navigate = useNavigate();
  const [subjects, setSubjects] = useState([]);
  const [form, setForm] = useState({
    subject_id: '',
    title: '',
    description: '',
    date: '',
    start_time: '16:00',
    end_time: '17:30',
    capacity: 50,
    price_per_seat: 0
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(null);

  useEffect(() => {
    const token = localStorage.getItem('accessToken');
    fetch(`${API_BASE_URL}/content/subjects`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    })
      .then(r => r.ok ? r.json() : { subjects: [] })
      .then(d => {
        const list = d.subjects || d.data || [];
        setSubjects(list);
        if (list.length > 0 && !form.subject_id) {
          setForm(f => ({ ...f, subject_id: list[0].id }));
        }
      })
      .catch(() => setSubjects([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');

    if (!form.subject_id) return setError('Please choose a subject.');
    if (!form.title.trim()) return setError('Please enter a title.');
    if (!form.date) return setError('Please pick a date.');

    const scheduled_start = new Date(`${form.date}T${form.start_time}:00`).toISOString();
    const scheduled_end = new Date(`${form.date}T${form.end_time}:00`).toISOString();

    if (new Date(scheduled_end) <= new Date(scheduled_start)) {
      return setError('End time must be after start time.');
    }
    if (new Date(scheduled_start) < new Date()) {
      return setError('The start time cannot be in the past.');
    }

    setSaving(true);
    try {
      const res = await fetch(`${API_BASE_URL}/classrooms`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken') || ''}`
        },
        body: JSON.stringify({
          subject_id: form.subject_id,
          title: form.title.trim(),
          description: form.description,
          scheduled_start,
          scheduled_end,
          capacity: Number(form.capacity),
          price_per_seat: Number(form.price_per_seat)
        })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || json.message || `Failed to create classroom (${res.status})`);
      }
      setSuccess(json.session);
    } catch (err) {
      setError(err.message || 'Could not create classroom.');
    } finally {
      setSaving(false);
    }
  };

  if (success) {
    return (
      <div className="tcc-page">
        <div className="tcc-success">
          <CheckCircle size={64} color="#10b981" />
          <h1>Classroom scheduled!</h1>
          <p><strong>{success.title}</strong></p>
          <p>
            {new Date(success.scheduled_start).toLocaleString()} →{' '}
            {new Date(success.scheduled_end).toLocaleTimeString()}
          </p>
          <p>Capacity: {success.capacity} students</p>
          <div className="tcc-success-actions">
            <button className="tcc-btn primary" onClick={() => navigate(`/tutor/classrooms/${success.id}`)}>
              View roster
            </button>
            <button className="tcc-btn" onClick={() => navigate('/tutor/dashboard')}>
              Back to dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="tcc-page">
      <header className="tcc-header">
        <button className="tcc-back" onClick={() => navigate('/tutor/dashboard')}>
          <ArrowLeft size={18} /> Back
        </button>
        <h1><Users size={24} /> Schedule a classroom</h1>
      </header>

      <form className="tcc-form" onSubmit={submit}>
        <label>
          <span>Subject *</span>
          <select
            value={form.subject_id}
            onChange={e => update('subject_id', e.target.value)}
            required
          >
            <option value="">Choose a subject…</option>
            {subjects.map(s => (
              <option key={s.id} value={s.id}>
                {s.icon ? `${s.icon} ` : ''}{s.name}
              </option>
            ))}
          </select>
          {subjects.length === 0 && (
            <small style={{ color: '#f59e0b', marginTop: 4 }}>
              No subjects found. Add subjects in the admin panel first.
            </small>
          )}
        </label>

        <label>
          <span>Title *</span>
          <input
            value={form.title}
            onChange={e => update('title', e.target.value)}
            placeholder="e.g. Grade 10 Physical Science — Term 3 Revision"
            maxLength={120}
            required
          />
        </label>

        <label>
          <span>Description</span>
          <textarea
            value={form.description}
            onChange={e => update('description', e.target.value)}
            rows={3}
            placeholder="What will students learn in this class?"
            maxLength={500}
          />
        </label>

        <div className="tcc-row">
          <label>
            <span>Date *</span>
            <input
              type="date"
              value={form.date}
              onChange={e => update('date', e.target.value)}
              min={new Date().toISOString().split('T')[0]}
              required
            />
          </label>
          <label>
            <span>Start time</span>
            <input
              type="time"
              value={form.start_time}
              onChange={e => update('start_time', e.target.value)}
            />
          </label>
          <label>
            <span>End time</span>
            <input
              type="time"
              value={form.end_time}
              onChange={e => update('end_time', e.target.value)}
            />
          </label>
        </div>

        <div className="tcc-row two-col">
          <label>
            <span>Capacity (max 50)</span>
            <input
              type="number"
              min="1"
              max="50"
              value={form.capacity}
              onChange={e => update('capacity', e.target.value)}
            />
          </label>
          <label>
            <span>Price per seat (ZAR)</span>
            <input
              type="number"
              min="0"
              value={form.price_per_seat}
              onChange={e => update('price_per_seat', e.target.value)}
            />
          </label>
        </div>

        {error && <div className="tcc-error">{error}</div>}

        <div className="tcc-actions">
          <button type="button" className="tcc-btn" onClick={() => navigate('/tutor/dashboard')}>
            Cancel
          </button>
          <button type="submit" className="tcc-btn primary" disabled={saving || subjects.length === 0}>
            {saving ? <><Loader2 size={16} className="tcc-spin" /> Creating…</> : 'Create classroom'}
          </button>
        </div>
      </form>
    </div>
  );
};

export default TutorCreateClassroom;
