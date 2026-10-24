import { ShieldAlert, X } from 'lucide-react';
import { Navbar } from '../components/Navbar.jsx';
import { Footer } from '../components/Footer.jsx';
import { useAuth } from '../hooks/useAuth.js';

export const MainLayout = ({ children }) => {
  const { permissionError, clearPermissionError } = useAuth();

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100 antialiased selection:bg-brand-500 selection:text-white">
      {/* Top Navigation Bar with No Sidebar */}
      <Navbar />

      {/* Main Content Area */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {permissionError && (
          <div
            role="alert"
            className="mb-6 flex items-center justify-between gap-3 p-4 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-200 text-xs"
          >
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{permissionError}</span>
            </div>
            <button
              type="button"
              onClick={clearPermissionError}
              aria-label="Dismiss permission message"
              className="p-1 rounded hover:bg-amber-500/20 text-amber-300 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {children}
      </main>

      {/* Semantic Footer */}
      <Footer />
    </div>
  );
};
