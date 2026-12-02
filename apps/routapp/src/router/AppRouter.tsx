import { lazy, Suspense, type ReactElement } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { getRedirectTarget, useAuth } from '../auth/AuthContext';
import LoginPage from '../pages/LoginPage';
import { ModuleErrorBoundary, ModuleLoadingFallback } from './ModuleFallback';

const ParadaModule = lazy(() => import('../modules/parada'));
const SistemaModule = lazy(() => import('../modules/sistema'));

function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <ModuleLoadingFallback label="Verificando sesión…" />;
  return <Navigate to={getRedirectTarget(user)} replace />;
}

function PublicLoginRoute() {
  const { user, loading } = useAuth();
  if (loading) return <ModuleLoadingFallback label="Verificando sesión…" />;
  if (user) return <Navigate to={getRedirectTarget(user)} replace />;
  return <LoginPage />;
}

function GuardedParada(): ReactElement {
  const { user, loading } = useAuth();
  if (loading) return <ModuleLoadingFallback label="Cargando RoutApp Parada…" />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.es_parada !== true) return <Navigate to="/sistema" replace />;
  return (
    <ModuleErrorBoundary moduleName="Parada Inteligente">
      <Suspense fallback={<ModuleLoadingFallback label="Abriendo RoutApp Parada…" />}>
        <ParadaModule />
      </Suspense>
    </ModuleErrorBoundary>
  );
}

function GuardedSistema(): ReactElement {
  const { user, loading } = useAuth();
  if (loading) return <ModuleLoadingFallback label="Cargando RoutApp Sistema…" />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.es_parada !== false) return <Navigate to="/parada" replace />;
  return (
    <ModuleErrorBoundary moduleName="Sistema">
      <Suspense fallback={<ModuleLoadingFallback label="Abriendo RoutApp Sistema…" />}>
        <SistemaModule />
      </Suspense>
    </ModuleErrorBoundary>
  );
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/login" element={<PublicLoginRoute />} />
        <Route path="/parada/*" element={<GuardedParada />} />
        <Route path="/sistema/*" element={<GuardedSistema />} />
        <Route path="*" element={<RootRedirect />} />
      </Routes>
    </BrowserRouter>
  );
}
