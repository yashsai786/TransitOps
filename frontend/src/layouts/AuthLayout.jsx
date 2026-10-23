import { Link } from 'react-router-dom';
import { Truck } from 'lucide-react';

export const AuthLayout = ({ title, subtitle, children, footer }) => {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between px-4 py-8 sm:px-6 lg:px-8 antialiased selection:bg-sky-500 selection:text-white">
      <div className="flex-1 flex flex-col items-center justify-center w-full">
        <div className="w-full max-w-md space-y-6">
          {/* Brand Header */}
          <header className="flex flex-col items-center text-center space-y-3">
            <Link to="/" className="inline-flex items-center gap-3 group focus:outline-none">
              <div className="w-11 h-11 rounded-xl bg-sky-600 flex items-center justify-center text-white shadow-lg shadow-sky-600/20 group-hover:bg-sky-500 transition-colors">
                <Truck className="w-6 h-6" />
              </div>
              <div className="text-left">
                <span className="block text-xl font-bold text-white tracking-tight leading-none">
                  TransitOps
                </span>
                <span className="block text-xs text-slate-400 font-medium mt-1">
                  Smart Transport Operations Platform
                </span>
              </div>
            </Link>
          </header>

          {/* Focused Auth Card */}
          <main className="rounded-2xl bg-slate-900/90 border border-slate-800 shadow-2xl p-6 sm:p-8 space-y-6">
            <div className="space-y-1.5">
              <h1 className="text-xl font-semibold text-white tracking-tight">
                {title}
              </h1>
              {subtitle && (
                <p className="text-xs text-slate-400">
                  {subtitle}
                </p>
              )}
            </div>

            {children}

            {footer && (
              <div className="pt-4 border-t border-slate-800/80 text-center">
                {footer}
              </div>
            )}
          </main>
        </div>
      </div>

      {/* Minimal Footer */}
      <footer className="mt-8 text-center text-[11px] text-slate-500">
        &copy; {new Date().getFullYear()} TransitOps. All rights reserved.
      </footer>
    </div>
  );
};
