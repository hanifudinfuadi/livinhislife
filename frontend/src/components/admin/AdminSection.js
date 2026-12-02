import React from 'react';
import PortfolioManager from './PortfolioManager';
import WritingAssistant from './WritingAssistant';

/* Satu halaman per menu admin. Komponen manager yang sudah ada tetap
   dipakai apa adanya; file ini hanya memberi mereka route sendiri. */
const sections = {
  novel: () => <PortfolioManager channel="novel" />,
  writing: () => <WritingAssistant />,
  contact: () => <PortfolioManager channel="contact" />,
};

const AdminSection = ({ section }) => {
  const render = sections[section];
  if (!render) return null;
  return <div className="admin-section">{render()}</div>;
};

export default AdminSection;
