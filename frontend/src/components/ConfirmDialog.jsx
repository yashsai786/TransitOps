import { useEffect, useRef } from 'react';
import { X, AlertTriangle, Trash2, AlertCircle, Loader2, ShieldCheck } from 'lucide-react';

/**
 * Reusable accessible confirmation dialog for destructive or controlled operational actions.
 */
export const ConfirmDialog = ({
  isOpen,
  title,
  description,
  warningNote,
  confirmLabel = 'Confirm',
  confirmVariant = 'danger',
  isLoading = false,
  confirmDisabled = false,
  error = null,
  children = null,
  onConfirm,
  onClose
}) => {
  const cancelButtonRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      requestAnimationFrame(() => {
        cancelButtonRef.current?.focus();
      });
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isLoading) {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isLoading, onClose]);

  if (!isOpen) {
    return null;
  }

  const isDanger = confirmVariant === 'danger';
  const isSuccess = confirmVariant === 'emerald' || confirmVariant === 'success';

  const headerBadgeClasses = isDanger
    ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
    : isSuccess
      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
      : 'bg-amber-500/10 border-amber-500/30 text-amber-400';

  const confirmButtonClasses = isDanger
    ? 'bg-rose-600 hover:bg-rose-500 shadow-rose-600/20'
    : isSuccess
      ? 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-600/20'
      : 'bg-amber-600 hover:bg-amber-500 shadow-amber-600/20';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isLoading) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${headerBadgeClasses}`}
            >
              {isDanger ? (
                <Trash2 className="w-4 h-4" />
              ) : isSuccess ? (
                <ShieldCheck className="w-4 h-4" />
              ) : (
                <AlertTriangle className="w-4 h-4" />
              )}
            </div>
            <h2 id="confirm-dialog-title" className="text-base font-semibold text-white">
              {title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            aria-label="Close dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <p className="text-xs text-slate-300 leading-relaxed">{description}</p>

          {children}

          {warningNote && (
            <div
              className={`p-3.5 rounded-xl border text-xs leading-relaxed ${
                isDanger
                  ? 'bg-rose-500/10 border-rose-500/25 text-rose-200'
                  : isSuccess
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
                    : 'bg-amber-500/10 border-amber-500/25 text-amber-200'
              }`}
            >
              {warningNote}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              ref={cancelButtonRef}
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="px-4 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={onConfirm}
              disabled={isLoading || confirmDisabled}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white shadow-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${confirmButtonClasses}`}
            >
              {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{confirmLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
