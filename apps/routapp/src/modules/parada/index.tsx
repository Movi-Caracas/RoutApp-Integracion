import { useEffect, type JSX } from 'react';
import { Route, Routes } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { initAutoTracking } from './lib/analytics';
import { MotionRoot } from './components/Motion';
import ParadaApp from './App';
import { Admin } from './admin/Admin';
import './admin/admin.css';

export default function ParadaModule(): JSX.Element {
  const { user, logout } = useAuth();

  useEffect(() => {
    document.title = 'RoutApp Parada';
    initAutoTracking();
  }, []);

  return (
    <div className="routapp-parada min-h-screen w-full" data-surface="parada">
      <MotionRoot>
        <Routes>
          <Route path="admin" element={<Admin />} />
          <Route
            path="*"
            element={<ParadaApp unifiedUser={user} onUnifiedLogout={logout} />}
          />
        </Routes>
      </MotionRoot>
    </div>
  );
}
