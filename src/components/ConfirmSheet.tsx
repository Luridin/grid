"use client";

import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, Loader2, X } from "lucide-react";
import { GRID_SPRING } from "@/components/UserIdentity";
import { triggerHaptic } from "@/lib/sound";

export function ConfirmSheet({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "danger",
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    triggerHaptic([10, 24, 10]);

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) {
        onCancel();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, busy, onCancel]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-sheet-title"
          aria-describedby="confirm-sheet-desc"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) onCancel();
          }}
          className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-[2px] flex items-end justify-center"
        >
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={GRID_SPRING}
            className="w-full max-w-[430px] bg-surface rounded-t-3xl border-t border-border p-5 pb-safe space-y-4 shadow-[0_-18px_44px_rgba(0,0,0,0.28)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                    tone === "danger"
                      ? "bg-red-500/12 text-red-600 dark:text-red-400 border border-red-500/25"
                      : "bg-grid-blue-soft text-grid-blue border border-grid-blue/25"
                  }`}
                >
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="min-w-0 space-y-1">
                  <h2
                    id="confirm-sheet-title"
                    className="text-base font-bold tracking-tight text-foreground"
                  >
                    {title}
                  </h2>
                  <p
                    id="confirm-sheet-desc"
                    className="text-xs text-muted leading-relaxed"
                  >
                    {description}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={onCancel}
                aria-label="Close confirmation"
                className="p-1.5 rounded-full hover:bg-surface-muted text-muted hover:text-foreground disabled:opacity-40 transition shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={onCancel}
                className="duo-btn-outline py-2.5 text-xs disabled:opacity-50"
              >
                {cancelLabel}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onConfirm()}
                className={`${
                  tone === "danger" ? "duo-btn-danger" : "duo-btn-blue"
                } py-2.5 text-xs inline-flex items-center justify-center gap-1.5 disabled:opacity-50`}
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
