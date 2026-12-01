// src/services/notificationService.js
import { API_BASE_URL } from './api';
import { authService } from './authService';

// One place for authenticated calls: adds the token and retries once
// after a refresh if the access token has expired.
const request = async (path, options = {}, canRetry = true) => {
  const token = localStorage.getItem('accessToken');
  if (!token) return { ok: false, status: 401, data: null };

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(options.headers || {})
      }
    });

    if (response.status === 401 && canRetry) {
      const refreshed = await authService.refreshToken();
      if (refreshed) return request(path, options, false);
    }

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    return { ok: response.ok, status: response.status, data };
  } catch (error) {
    // Offline or server unreachable: the next poll simply tries again.
    return { ok: false, status: 0, data: null, networkError: true };
  }
};

const notificationService = {
  // Unread "new booking" notifications for the logged-in tutor
  fetchBookingRequests: () =>
    request('/my-notifications?unread=true&type=booking_request&limit=20'),

  markRead: (notificationId) =>
    request(`/my-notifications/${notificationId}/read`, { method: 'PUT' }),

  // Uses the same endpoints TutorDashboard already uses
  acceptSession: (sessionId) =>
    request(`/sessions/${sessionId}/accept`, { method: 'PUT' }),

  declineSession: (sessionId) =>
    request(`/sessions/${sessionId}/cancel`, { method: 'PUT' })
};

export default notificationService;
