import React from 'react';
import { Link } from 'react-router-dom';

const linkStyle = {
  color: '#A5B4FC',
  textDecoration: 'none',
  fontSize: 14,
  fontWeight: 600,
};

const Footer = () => {
  return (
    <footer
      style={{
        padding: '32px 32px 40px',
        background: '#0F172A',
        color: '#94A3B8',
        textAlign: 'center',
        borderTop: '1px solid rgba(255,255,255,.06)',
      }}
    >
      {/* For tutors: recruitment lives here instead of on the Tutors page */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          alignItems: 'center',
          gap: '8px 20px',
          marginBottom: 20,
          paddingBottom: 20,
          borderBottom: '1px solid rgba(255,255,255,.06)',
        }}
      >
        <span style={{ fontSize: 14, color: '#CBD5E1' }}>
          Are you a mathematics tutor?
        </span>
        <Link to="/become-a-tutor" style={linkStyle}>
          Become a Tutor
        </Link>
        <Link to="/tutor/application" style={linkStyle}>
          Track Application
        </Link>
      </div>

      <p style={{ margin: 0 }}>
        © 2026 EduSpantech®. All rights reserved. | Education for the love of my life
      </p>
    </footer>
  );
};

export default Footer;
