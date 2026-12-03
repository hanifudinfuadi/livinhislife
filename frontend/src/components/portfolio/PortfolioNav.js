import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import './PortfolioNav.css';

const PortfolioNav = () => {
  const { pathname } = useLocation();
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState('about');

  // Define navigation links explicitly. Fragments dan Journal punya halaman
  // sendiri; Contact tetap anchor di beranda showcase.
  const navLinks = [
    { text: 'Fragments', to: '/fragments' },
    { text: 'Journal', to: '/journal' },
    { text: 'Contact', to: '/portfolio#contact', section: 'contact' }
  ];

  const isHome = pathname === '/' || pathname === '/portfolio';

  useEffect(() => {
    setIsScrolled(window.scrollY > 50);
    if (!isHome) return undefined;

    // Section aktif di beranda; hanya berjalan ketika section-nya ada.
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 50);
      const marker = window.scrollY + window.innerHeight * 0.36;
      let current = 'about';
      ['about', 'contact'].forEach((id) => {
        const section = document.getElementById(id);
        if (section && section.offsetTop <= marker) current = id;
      });
      setActiveSection(current);
    };

    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [isHome]);

  const isActive = (link) => {
    if (link.section) return isHome && activeSection === link.section;
    return pathname.startsWith(link.to);
  };

  return (
    <nav className={`portfolio-nav ${isScrolled ? 'scrolled' : ''}`}>
      <div className="nav-container">
        {/* Brand Logo */}
        <Link to="/portfolio" className="nav-brand">hanif®</Link>

        {/* Navigation Links */}
        <div className={`nav-links ${mobileMenuOpen ? 'mobile-open' : ''}`}>
          {navLinks.map((link) => (
            <Link
              key={link.text}
              to={link.to}
              className={`nav-link ${isActive(link) ? 'active' : ''}`}
              onClick={() => setMobileMenuOpen(false)}
            >
              {link.text}
            </Link>
          ))}
        </div>

        {/* Mobile Menu Toggle */}
        <button
          className={`nav-mobile-toggle ${mobileMenuOpen ? 'open' : ''}`}
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          aria-label="Toggle menu"
        >
          <span></span>
          <span></span>
          <span></span>
        </button>

      </div>
    </nav>
  );
};

export default PortfolioNav;
