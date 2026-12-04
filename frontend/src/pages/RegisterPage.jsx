import { useState, useRef, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { User, Mail, Lock, Eye, EyeOff, AlertCircle, CheckCircle2, Loader2, ArrowRight } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.js';
import { AuthLayout } from '../layouts/AuthLayout.jsx';
import { getAuthorizedLandingPath } from '../utils/permissions.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const mapRegisterErrorMessage = (error) => {
  if (!error) {
    return null;
  }

  if (error.isNetworkError || error.status === 0 || error.status >= 500) {
    return 'Registration service is currently unavailable. Please try again shortly.';
  }

  if (error.code === 'EMAIL_ALREADY_EXISTS' || error.status === 409) {
    return 'An account with this email address already exists. Please sign in or use a different email.';
  }

  if (error.code === 'RATE_LIMIT_EXCEEDED' || error.status === 429) {
    return error.message || 'Too many registration attempts. Please wait before trying again.';
  }

  if (error.code === 'VALIDATION_ERROR' || error.status === 400) {
    return 'Please verify your details and ensure all fields meet the requirements.';
  }

  return 'Unable to create your account right now. Please try again.';
};

export const RegisterPage = () => {
  const navigate = useNavigate();
  const { register, isLoading, error, clearError } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isSubmittingRef = useRef(false);
  const redirectTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  const clearFeedback = () => {
    if (submitError || error) {
      setSubmitError(null);
      clearError();
    }
  };

  const validateForm = () => {
    const errors = {};
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName) {
      errors.name = 'Full name is required.';
    } else if (trimmedName.length > 100) {
      errors.name = 'Full name cannot exceed 100 characters.';
    }

    if (!trimmedEmail) {
      errors.email = 'Email address is required.';
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }

    if (!password) {
      errors.password = 'Password is required.';
    } else if (password.length < 8) {
      errors.password = 'Password must be at least 8 characters long.';
    }

    if (!confirmPassword) {
      errors.confirmPassword = 'Please confirm your password.';
    } else if (confirmPassword !== password) {
      errors.confirmPassword = 'Passwords do not match.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleNameChange = (event) => {
    setName(event.target.value);
    if (fieldErrors.name) {
      setFieldErrors((prev) => ({ ...prev, name: undefined }));
    }
    clearFeedback();
  };

  const handleEmailChange = (event) => {
    setEmail(event.target.value);
    if (fieldErrors.email) {
      setFieldErrors((prev) => ({ ...prev, email: undefined }));
    }
    clearFeedback();
  };

  const handlePasswordChange = (event) => {
    const nextPassword = event.target.value;
    setPassword(nextPassword);
    setFieldErrors((prev) => ({
      ...prev,
      password: undefined,
      confirmPassword:
        prev.confirmPassword && confirmPassword === nextPassword
          ? undefined
          : prev.confirmPassword
    }));
    clearFeedback();
  };

  const handleConfirmPasswordChange = (event) => {
    setConfirmPassword(event.target.value);
    if (fieldErrors.confirmPassword) {
      setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
    }
    clearFeedback();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSubmittingRef.current || isLoading || successMessage) {
      return;
    }

    setSubmitError(null);
    setSuccessMessage(null);
    clearError();

    if (!validateForm()) {
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);

    try {
      const authResult = await register({
        name: name.trim(),
        email: email.trim(),
        password
      });

      const targetPath = getAuthorizedLandingPath(authResult?.permissions);
      setSuccessMessage('Account created successfully. Redirecting to operations dashboard...');
      redirectTimerRef.current = setTimeout(() => {
        navigate(targetPath, { replace: true });
      }, 600);
    } catch (err) {
      setSubmitError(mapRegisterErrorMessage(err));
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const displayError = submitError || mapRegisterErrorMessage(error);
  const isBusy = isLoading || isSubmitting || Boolean(successMessage);

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Register as a fleet dispatcher to coordinate routes, vehicles, and active trips."
      footer={
        <p className="text-xs text-slate-400">
          Already have an account?{' '}
          <Link
            to="/login"
            className="font-medium text-sky-400 hover:text-sky-300 transition-colors focus:outline-none focus:underline"
          >
            Sign in
          </Link>
        </p>
      }
    >
      {successMessage && (
        <div
          role="status"
          className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 text-xs leading-relaxed"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>{successMessage}</span>
        </div>
      )}

      {displayError && !successMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs leading-relaxed"
        >
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{displayError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {/* Full Name Field */}
        <div className="space-y-1.5">
          <label
            htmlFor="name"
            className="block text-xs font-medium text-slate-300"
          >
            Full name
          </label>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-500">
              <User className="w-4 h-4" />
            </div>
            <input
              id="name"
              name="name"
              type="text"
              autoComplete="name"
              required
              disabled={isBusy}
              value={name}
              onChange={handleNameChange}
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? 'name-error' : undefined}
              placeholder="Enter your full name"
              className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-950/80 border text-sm text-white placeholder-slate-500 transition-colors focus:outline-none focus:ring-2 disabled:opacity-60 disabled:cursor-not-allowed ${
                fieldErrors.name
                  ? 'border-rose-500/60 focus:border-rose-500 focus:ring-rose-500/25'
                  : 'border-slate-800 focus:border-sky-500 focus:ring-sky-500/25'
              }`}
            />
          </div>
          {fieldErrors.name && (
            <p id="name-error" role="alert" className="text-xs text-rose-400">
              {fieldErrors.name}
            </p>
          )}
        </div>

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
              autoComplete="new-password"
              required
              disabled={isBusy}
              value={password}
              onChange={handlePasswordChange}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={fieldErrors.password ? 'password-error' : 'password-hint'}
              placeholder="Minimum 8 characters"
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
          {fieldErrors.password ? (
            <p id="password-error" role="alert" className="text-xs text-rose-400">
              {fieldErrors.password}
            </p>
          ) : (
            <p id="password-hint" className="text-[11px] text-slate-500">
              Must be at least 8 characters long.
            </p>
          )}
        </div>

        {/* Confirm Password Field */}
        <div className="space-y-1.5">
          <label
            htmlFor="confirmPassword"
            className="block text-xs font-medium text-slate-300"
          >
            Confirm password
          </label>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-500">
              <Lock className="w-4 h-4" />
            </div>
            <input
              id="confirmPassword"
              name="confirmPassword"
              type={showConfirmPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              disabled={isBusy}
              value={confirmPassword}
              onChange={handleConfirmPasswordChange}
              aria-invalid={Boolean(fieldErrors.confirmPassword)}
              aria-describedby={fieldErrors.confirmPassword ? 'confirm-password-error' : undefined}
              placeholder="Re-enter your password"
              className={`w-full pl-10 pr-11 py-2.5 rounded-xl bg-slate-950/80 border text-sm text-white placeholder-slate-500 transition-colors focus:outline-none focus:ring-2 disabled:opacity-60 disabled:cursor-not-allowed ${
                fieldErrors.confirmPassword
                  ? 'border-rose-500/60 focus:border-rose-500 focus:ring-rose-500/25'
                  : 'border-slate-800 focus:border-sky-500 focus:ring-sky-500/25'
              }`}
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              disabled={isBusy}
              aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
              aria-pressed={showConfirmPassword}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-200 focus:outline-none focus:text-sky-400 disabled:opacity-50"
            >
              {showConfirmPassword ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>
          {fieldErrors.confirmPassword && (
            <p id="confirm-password-error" role="alert" className="text-xs text-rose-400">
              {fieldErrors.confirmPassword}
            </p>
          )}
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={isBusy}
          className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-semibold bg-sky-600 hover:bg-sky-500 active:bg-sky-700 text-white shadow-md shadow-sky-600/20 transition-colors focus:outline-none focus:ring-2 focus:ring-sky-500 focus:ring-offset-2 focus:ring-offset-slate-900 disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {isLoading || isSubmitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Creating account...</span>
            </>
          ) : (
            <>
              <span>Create Account</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </form>
    </AuthLayout>
  );
};
