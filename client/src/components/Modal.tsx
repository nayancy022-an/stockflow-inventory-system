import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';

type ModalProps = {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  layer?: 'default' | 'top';
  returnFocus?: () => HTMLElement | null;
};

const focusableSelector =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function Modal({
  title,
  subtitle,
  onClose,
  children,
  className = '',
  layer = 'default',
  returnFocus,
}: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useEffect(() => {
    const previousFocus = document.activeElement;
    const dialog = dialogRef.current;
    const firstFocusable = dialog?.querySelector<HTMLElement>(focusableSelector);
    (firstFocusable ?? dialog)?.focus();

    return () => {
      const target = returnFocus?.();
      const focusTarget =
        target?.isConnected
          ? target
          : previousFocus instanceof HTMLElement && previousFocus.isConnected
            ? previousFocus
            : null;
      focusTarget?.focus();
    };
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }

    if (event.key !== 'Tab' || !dialogRef.current) return;
    const focusable = Array.from(
      dialogRef.current.querySelectorAll<HTMLElement>(focusableSelector),
    );
    if (focusable.length === 0) {
      event.preventDefault();
      dialogRef.current.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      className={`fixed inset-0 flex items-center justify-center bg-[#172b20]/55 p-3 sm:p-5 ${
        layer === 'top' ? 'z-[60]' : 'z-50'
      }`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`max-h-[min(90vh,900px)] w-full overflow-y-auto rounded-2xl border border-[#d9ddce] bg-[#f8f6ef] shadow-[0_18px_50px_rgba(20,38,27,0.28),inset_0_1px_1px_white] ${className}`}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-[#e3e0d4] bg-[#f8f6ef] px-4 py-4 sm:px-6">
          <div className="min-w-0">
            {subtitle && (
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#596653]">
                {subtitle}
              </p>
            )}
            <h2
              id={titleId}
              className="mt-0.5 text-lg font-bold text-[#294b38] sm:text-xl"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#dedbcc] bg-[#f1efe5] text-xl leading-none text-[#526254] shadow-[inset_1px_1px_2px_white,0_1px_2px_rgba(38,60,48,0.08)] hover:bg-[#e9e6da]"
          >
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
