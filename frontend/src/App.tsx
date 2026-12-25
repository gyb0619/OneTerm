import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './shared/components/AppLayout';
import { ToastHost } from './shared/components/ToastHost';
import { TokenConfirmModal } from './shared/components/TokenConfirmModal';
import { CommandPaletteModal } from './shared/components/CommandPaletteModal';
import { ContextCommandMenu } from './shared/components/ContextCommandMenu';
import AuthPage from './features/auth';

// 路由级代码分割：非登录页按需加载，显著减小首屏 JS 体积
const AdminPage = lazy(() => import('./features/admin'));
const ExtractPage = lazy(() => import('./features/extract'));
const CalendarPage = lazy(() => import('./features/calendar'));
const QaPage = lazy(() => import('./features/qa'));
const VisualizePage = lazy(() => import('./features/visualize'));

const PageFallback: React.FC = () => (
  <div className="py-16 text-center text-sm text-slate-400 animate-pulse">页面加载中…</div>
);

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route path="/login" element={<AuthPage />} />
          <Route element={<AppLayout />}>
            <Route index element={<Navigate to="/calendar" replace />} />
            <Route path="/extract" element={<ExtractPage />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/qa" element={<QaPage />} />
            <Route path="/visualize" element={<VisualizePage />} />
            <Route path="/admin" element={<AdminPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/calendar" replace />} />
        </Routes>
      </Suspense>
      <ToastHost />
      <TokenConfirmModal />
      <CommandPaletteModal />
      <ContextCommandMenu />
    </BrowserRouter>
  );
};

export default App;
