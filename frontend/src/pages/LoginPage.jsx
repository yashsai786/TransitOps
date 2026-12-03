import { useState, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Mail, Lock, Eye, EyeOff, AlertCircle, Loader2, ArrowRight } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.js';
import { AuthLayout } from '../layouts/AuthLayout.jsx';
import { getAuthorizedLandingPath, hasPermission } from '../utils/permissions.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const mapAuthErrorMessage = (error) => {
  if (!error) {
    return null;
  }

  if (error.code === 'SESSION_RESTORE_UNAVAILABLE') {
    return null;
  }

  if (error.code === 'SESSION_EXPIRED' || error.code === 'TOKEN_EXPIRED' || error.code === 'TOKEN_REVOKED' || error.code === 'TOKEN_INVALIDATED') {
    return 'Your session has expired or been signed out. Please sign in again.';
  }

  if (error.code === 'RATE_LIMIT_EXCEEDED' || error.status === 429) {
    return error.message || 'Too many failed login attempts. Please wait before trying again.';
  }

  if (error.isNetworkError || error.status === 0 || error.status >= 500) {
    return 'Authentication service is currently unavailable. Please try again shortly.';
  }

  if (error.code === 'ACCOUNT_DEACTIVATED' || error.status === 403) {
    return 'Your account has been deactivated. Please contact your fleet administrator.';
  }

  if (error.code === 'INVALID_CREDENTIALS' || error.status === 401) {
    return 'Invalid email address or password. Please verify your credentials and try again.';
  }

  if (error.code === 'VALIDATION_ERROR' || error.status === 400) {
    return 'Please provide a valid email address and password.';
  }

  return 'Unable to sign in right now. Please try again.';
};

export const LoginPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, isLoading, error, clearError } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isSubmittingRef = useRef(false);

  const validateForm = () => {
    const errors = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      errors.email = 'Email address is required.';
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }

    if (!password) {
      errors.password = 'Password is required.';
    } else if (password.length < 6) {
      errors.password = 'Password must be at least 6 characters long.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleEmailChange = (event) => {
    setEmail(event.target.value);
    if (fieldErrors.email) {
      setFieldErrors((prev) => ({ ...prev, email: undefined }));
    }
    if (submitError || error) {
      setSubmitError(null);
      clearError();
    }
  };

  const handlePasswordChange = (event) => {
    setPassword(event.target.value);
    if (fieldErrors.password) {
      setFieldErrors((prev) => ({ ...prev, password: undefined }));
    }
    if (submitError || error) {
      setSubmitError(null);
      clearError();
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSubmittingRef.current || isLoading) {
      return;
    }

    setSubmitError(null);
    clearError();

    if (!validateForm()) {
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);

    try {
      const authResult = await login({
        email: email.trim(),
        password
      });
      const fromLocation = location.state?.from;
      const requestedPath =
        fromLocation?.pathname &&
        fromLocation.pathname !== '/login' &&
        fromLocation.pathname !== '/register' &&
        fromLocation.pathname !== '/access-denied'
          ? `${fromLocation.pathname}${fromLocation.search || ''}${fromLocation.hash || ''}`
          : null;
      const fallbackPath = getAuthorizedLandingPath(authResult?.permissions);
      const targetPath =
        requestedPath && (requestedPath !== '/' || hasPermission(authResult?.permissions, 'dashboard:read'))
          ? requestedPath
          : fallbackPath;
      navigate(targetPath, { replace: true });
    } catch (err) {
      setSubmitError(mapAuthErrorMessage(err));
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const displayError = submitError || mapAuthErrorMessage(error);
  const isBusy = isLoading || isSubmitting;

  return (
    <AuthLayout
      title="Sign in to your account"
      subtitle="Enter your work credentials to access fleet operations and dispatch controls."
      footer={
        <p className="text-xs text-slate-400">
          Don&apos;t have an operations account?{' '}
          <Link
            to="/register"
            className="font-medium text-sky-400 hover:text-sky-300 transition-colors focus:outline-none focus:underline"
          >
            Create an account
          </Link>
        </p>
      }
    >
      {displayError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs leading-relaxed"
        >
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{displayError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        {/* Email Field */}
        <div className="space-y-1.5">
          <label
            htmlFor="email"
            className="block text-xs font-medium text-slate-300"
          >
            Email address
          </label>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-500">
              <Mail className="w-4 h-4" />
            </div>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              disabled={isBusy}
              value={email}
              onChange={handleEmailChange}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? 'email-error' : undefined}
              placeholder="name@company.com"
              className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-950/80 border text-sm text-white placeholder-slate-500 transition-colors focus:outline-none focus:ring-2 disabled:opacity-60 disabled:cursor-not-allowed ${
                fieldErrors.email
                  ? 'border-rose-500/60 focus:border-rose-500 focus:ring-rose-500/25'
                  : 'border-slate-800 focus:border-sky-500 focus:ring-sky-500/25'
              }`}
            />
          </div>
          {fieldErrors.email && (
            <p id="email-error" role="alert" className="text-xs text-rose-400">
              {fieldErrors.email}
            </p>
          )}
        </div>

        {/* Password Field */}
        <div className="space-y-1.5">
          <label
            htmlFor="password"
            className="block text-xs font-medium text-slate-300"
          >
            Password
          </label>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-500">
              <Lock className="w-4 h-4" />
            </div>
            <input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              disabled={isBusy}
              value={password}
              onChange={handlePasswordChange}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={fieldErrors.password ? 'password-error' : undefined}
              placeholder="Enter your password"
              className={`w-full pl-10 pr-11 py-2.5 rounded-xl bg-slate-950/80 border text-sm text-white placeholder-slate-500 transition-colors focus:outline-none focus:ring-2 disabled:opacity-60 disabled:cursor-not-allowed ${
                fieldErrors.password
                  ? 'border-rose-500/60 focus:border-rose-500 focus:ring-rose-500/25'
                  : 'border-slate-800 focus:border-sky-500 focus:ring-sky-500/25'
              }`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              disabled={isBusy}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-200 focus:outline-none focus:text-sky-400 disabled:opacity-50"
            >
              {showPassword ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>
          {fieldErrors.password && (
            <p id="password-error" role="alert" className="text-xs text-rose-400">
              {fieldErrors.password}
            </p>
          )}
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={isBusy}
          className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-semibold bg-sky-600 hover:bg-sky-500 active:bg-sky-700 text-white shadow-md shadow-sky-600/20 transition-colors focus:outline-none focus:ring-2 focus:ring-sky-500 focus:ring-offset-2 focus:ring-offset-slate-900 disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {isBusy ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Signing in...</span>
            </>
          ) : (
            <>
              <span>Sign In</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </form>
    </AuthLayout>
  );
};
