// src/pages/TutorClassroomDetail.js
import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Users, Calendar, Clock, Play, XCircle, Loader2 } from 'lucide-react';
import { API_BASE_URL } from '../services/api';
import { authService } from '../services/authService';
import './TutorClassroomDetail.css';

const TutorClassroomDetail = () => {
  const navigate = useNavigate();
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [ending, setEnding] = useState(false);
  const [tutorName, setTutorName] = useState('Tutor');

  useEffect(() => {
    // Get the current tutor's name for the session state
    authService.getCurrentUser().then(u => {
      if (u?.name) setTutorName(u.name);
    });

    const token = localStorage.getItem('accessToken');
    fetch(`${API_BASE_URL}/classrooms/${id}`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(r => r.ok ? r.json() : Promise.reject(new Error('Could not load classroom')))
      .then(j => setData(j))
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  const startSession = () => {
    const s = data?.session;
    if (!s) return;

    // We pass sessionMode: 'classroom' to trigger LiveKit in TutorSession.js
    navigate(`/session/${id}`, {
      state: { 
        tutor: { name: tutorName }, 
        session: s, 
        sessionMode: 'classroom' 
      }
    });
  };

  const cancelClassroom = async () => {
    if (!window.confirm('Cancel this classroom? All booked students will be notified.')) return;
    setEnding(true);
    try {
      const token = localStorage.getItem('accessToken');
      const res = await fetch(`${API_BASE_URL}/classrooms/${id}/cancel`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Cancel failed');
      navigate('/tutor/dashboard');
    } catch (e) {
      setError(e.message);
    } finally {
      setEnding(false);
    }
  };

  if (loading) {
    return (
      <div className="tcd-loading">
        <Loader2 className="tcd-spin" size={32} color="#7c3aed" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="tcd-page">
        <p className="tcd-error">{error}</p>
        <button className="tcd-btn" onClick={() => navigate('/tutor/dashboard')}>
          Back to dashboard
        </button>
      </div>
    );
  }

  const s = data?.session;
  const bookings = data?.bookings || [];
  const seatsLeft = (s?.capacity || 50) - bookings.length;
  const start = s?.scheduled_start ? new Date(s.scheduled_start) : new Date();
  const end = s?.scheduled_end ? new Date(s.scheduled_end) : new Date();

  // Tutor can start 15 minutes before the class
  const canStart = Date.now() >= start.getTime() - 15 * 60 * 1000;

  return (
    <div className="tcd-page">
      <header className="tcd-header">
        <button className="tcd-back" onClick={() => navigate('/tutor/dashboard')}>
          <ArrowLeft size={18} /> Back
        </button>
        <h1>{s?.title || 'Classroom'}</h1>
      </header>

      <div className="tcd-meta">
        <span><Calendar size={16} /> {start.toLocaleDateString()}</span>
        <span><Clock size={16} /> {start.toLocaleTimeString()} → {end.toLocaleTimeString()}</span>
        <span><Users size={16} /> {bookings.length} / {s?.capacity || 50} booked ({seatsLeft} left)</span>
      </div>

      <div className="tcd-actions">
        <button
          className="tcd-btn primary"
          onClick={startSession}
          disabled={!canStart}
          title={canStart ? 'Open the classroom session' : 'Available 15 minutes before the start time'}
        >
          <Play size={16} /> {canStart ? 'Start session' : 'Too early to start'}
        </button>
        <button className="tcd-btn danger" onClick={cancelClassroom} disabled={ending}>
          <XCircle size={16} /> {ending ? 'Cancelling…' : 'Cancel classroom'}
        </button>
      </div>

      <h2 className="tcd-subtitle">Roster ({bookings.length})</h2>

      {bookings.length === 0 ? (
        <p className="tcd-empty">No students have booked yet.</p>
      ) : (
        <table className="tcd-roster">
          <thead>
            <tr>
              <th>#</th>
              <th>Student</th>
              <th>Email</th>
              <th>Booked at</th>
            </tr>
          </thead>
          <tbody>
            {bookings.map((b, i) => (
              <tr key={b.id}>
                <td>{i + 1}</td>
                <td>{b.users?.name || 'Student'}</td>
                <td>{b.users?.email || '—'}</td>
                <td>{new Date(b.booked_at).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};

export default TutorClassroomDetail;
