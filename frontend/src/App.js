import React, { useEffect } from "react";
import "./App.css";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Novel3DShowcase, { NovelRoute } from "./components/portfolio/Novel3DShowcase";
import WorkDetail from "./components/portfolio/WorkDetail";
import JournalIndex from "./components/portfolio/JournalIndex";
import JournalArticle from "./components/portfolio/JournalArticle";
import FragmentsIndex from "./components/portfolio/FragmentsIndex";
import Login from "./components/Login";
import ResetPassword from "./components/ResetPassword";
import ProtectedRoute from "./components/ProtectedRoute";
import AdminLayout from "./components/admin/AdminLayout";
import AdminOverview from "./components/admin/AdminOverview";
import AdminSection from "./components/admin/AdminSection";
import { ADMIN_MENU } from "./components/admin/adminMenu";
// Impor terakhir: aksesibilitas prefers-reduced-motion untuk animasi masuk.
import "./components/portfolio/Portfolio.css";

/* Jangan pernah biarkan URL yang tidak dikenal merender halaman kosong —
   pengunjung (dan crawler) menganggap situs rusak. Arahkan ke beranda. */
function NotFoundRedirect() {
  useEffect(() => {
    window.location.replace("/");
  }, []);
  return null;
}

function PortfolioHome() {
  return <Novel3DShowcase />;
}

/* Satu-satunya laman publik: showcase novel yang diterbitkan admin.
   Selain sampul unggulan, grid koleksi, form kontak, dan footer, tidak ada
   bagian portfolio lain yang dirender. */

function AppRouter() {
  return (
    <Routes>
      <Route path="/" element={<PortfolioHome />} />
      <Route path="/portfolio" element={<PortfolioHome />} />

      {/* Alamat langsung satu novel: /novel/:novelId. Showcase yang sama
          dipakai, hanya novel terpilih yang berbeda. */}
      <Route path="/novel/:novelId" element={<NovelRoute />} />

      {/* Satu halaman detail untuk tiap fragment/dokumentasi terbit.
          Kartu di beranda mengarah ke sini lewat /fragments/:contentId. */}
      <Route path="/fragments" element={<FragmentsIndex />} />
      <Route path="/fragments/:contentId" element={<WorkDetail />} />

      {/* Journal punya alamat sendiri agar bisa dibagikan dan di-bookmark. */}
      <Route path="/journal" element={<JournalIndex />} />
      <Route path="/journal/:articleKey" element={<JournalArticle />} />

      <Route path="/login" element={<Login />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route
        path="/admin"
        element={
          <ProtectedRoute>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<AdminOverview />} />
        {ADMIN_MENU.map((item) => (
          <Route key={item.slug} path={item.slug} element={<AdminSection section={item.slug} />} />
        ))}
        {/* Slug admin yang tidak dikenal kembali ke ringkasan, bukan halaman kosong. */}
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
      <Route path="*" element={<NotFoundRedirect />} />
    </Routes>
  );
}

function App() {
  return (
    <div className="App">
      <BrowserRouter>
        <AppRouter />
      </BrowserRouter>
    </div>
  );
}

export default App;
