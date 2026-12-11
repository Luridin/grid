"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, X } from "lucide-react";
import { AnimatedGridLogo } from "@/components/GridLogo";
import {
  AccountNavIcon,
  CircleNavIcon,
  FeedNavIcon,
  TimelineNavIcon,
  TodayNavIcon,
} from "@/components/NavIcons";
import { GRID_SPRING } from "@/components/UserIdentity";
import {
  completeGuidedTour,
  getServerTourSnapshot,
  getTourSnapshot,
  GUIDED_TOUR_STEPS,
  setTourStep,
  subscribeTour,
  type TourStepId,
} from "@/lib/guided-tour";
import { playHabitPop } from "@/lib/sound";

const DOCK_POINTER_LEFT: Record<string, string> = {
  "/": "10%",
  "/circle": "30%",
  "/today": "50%",
  "/timeline": "70%",
  "/account": "90%",
};

function StepIcon({ id }: { id: TourStepId }) {
  if (id === "welcome") {
    return <AnimatedGridLogo size={42} className="text-white" />;
  }

  const icon =
    id === "feed" ? (
      <FeedNavIcon active className="w-5 h-5" />
    ) : id === "circle" ? (
      <CircleNavIcon active className="w-5 h-5" />
    ) : id === "today" ? (
      <TodayNavIcon active className="w-5 h-5" />
    ) : id === "timeline" ? (
      <TimelineNavIcon active className="w-5 h-5" />
    ) : (
      <AccountNavIcon active className="w-5 h-5" />
    );

  return (
    <div className="w-10 h-10 rounded-2xl bg-grid-blue/20 border border-grid-blue/45 text-[#60a5fa] flex items-center justify-center shadow-[0_0_20px_rgba(59,130,246,0.28)]">
      {icon}
    </div>
  );
}

export function GuidedTour() {
  const router = useRouter();
  const pathname = usePathname();
  const { active, stepIndex } = useSyncExternalStore(
    subscribeTour,
    getTourSnapshot,
    getServerTourSnapshot
  );

  const step = GUIDED_TOUR_STEPS[stepIndex] ?? GUIDED_TOUR_STEPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === GUIDED_TOUR_STEPS.length - 1;
  const progressPct = ((stepIndex + 1) / GUIDED_TOUR_STEPS.length) * 100;

  // Navigate live to the real tab being introduced
  useEffect(() => {
    if (!active || !step.route) return;
    const isAlreadyThere =
      step.route === "/"
        ? pathname === "/"
        : pathname.startsWith(step.route);
    if (!isAlreadyThere) {
      router.push(step.route);
    }
  }, [active, step.route, pathname, router]);

  function handleNext() {
    playHabitPop();
    if (isLast) {
      completeGuidedTour();
      return;
    }
    setTourStep(stepIndex + 1);
  }

  function handlePrev() {
    if (isFirst) return;
    playHabitPop();
    setTourStep(stepIndex - 1);
  }

  function handleSkip() {
    completeGuidedTour();
  }

  const pointerLeft = step.dockHref
    ? DOCK_POINTER_LEFT[step.dockHref]
    : undefined;

  return (
    <AnimatePresence>
      {active && (
        <motion.div
          key="guided-tour-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          role="dialog"
          aria-modal="true"
          aria-label="Grid guided tour"
          className="fixed inset-0 z-50 flex justify-center pointer-events-auto"
        >
          {/* Dimmed backdrop above content (bottom dock lifts above when spotlighted) */}
          <div className="w-full max-w-[430px] relative flex flex-col justify-end bg-black/55 backdrop-blur-[2px] px-4 pb-[92px]">
            <motion.div
              key={step.id}
              initial={{ opacity: 0, y: 18, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
              transition={GRID_SPRING}
              className="relative rounded-3xl bg-obsidian text-white bg-dot-grid-dark border border-white/15 p-5 shadow-[0_24px_60px_rgba(0,0,0,0.55)] space-y-4"
            >
              {/* Top progress bar + skip */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex-1 h-1 rounded-full bg-white/10 overflow-hidden">
                  <motion.div
                    initial={false}
                    animate={{ width: `${progressPct}%` }}
                    transition={GRID_SPRING}
                    className="h-full rounded-full bg-grid-blue"
                  />
                </div>
                <span className="font-mono text-[10px] text-white/55 tabular-nums shrink-0">
                  {stepIndex + 1} / {GUIDED_TOUR_STEPS.length}
                </span>
                <button
                  type="button"
                  onClick={handleSkip}
                  aria-label="Skip guided tour"
                  className="p-1 -mr-1 text-white/50 hover:text-white rounded-lg transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Icon + Title + Copy */}
              <div className="flex items-start gap-3.5">
                <div className="shrink-0 pt-0.5">
                  <StepIcon id={step.id} />
                </div>
                <div className="min-w-0 space-y-1">
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#60a5fa]">
                    {step.eyebrow}
                  </p>
                  <h2 className="text-base font-bold tracking-[-0.02em] leading-snug">
                    {step.title}
                  </h2>
                  <p className="text-xs text-white/70 leading-relaxed">
                    {step.body}
                  </p>
                </div>
              </div>

              {/* Crisp bullet takeaways */}
              <ul className="space-y-1.5 pt-1 border-t border-white/10">
                {step.highlights.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-2 text-xs text-white/85 leading-snug"
                  >
                    <span className="w-4 h-4 rounded-full bg-grid-blue/25 text-[#60a5fa] flex items-center justify-center shrink-0 mt-0.5">
                      <Check className="w-2.5 h-2.5 stroke-[2.5]" />
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              {/* Step dots + Navigation controls */}
              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-1.5">
                  {!isFirst ? (
                    <button
                      type="button"
                      onClick={handlePrev}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-white/70 hover:text-white px-2.5 py-2 rounded-xl bg-white/8 border border-white/10 active:scale-95 transition"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Back
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSkip}
                      className="text-xs font-medium text-white/50 hover:text-white px-2 py-2 transition"
                    >
                      Skip tour
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleNext}
                  className="duo-btn-blue px-4 py-2 text-xs inline-flex items-center gap-1.5"
                >
                  {isLast ? "Start using Grid" : "Next"}
                  {!isLast && <ArrowRight className="w-3.5 h-3.5" />}
                </button>
              </div>

              {/* Crisp cobalt downward pointer aligned over the spotlighted dock tab */}
              {pointerLeft && (
                <motion.span
                  aria-hidden="true"
                  layout
                  transition={GRID_SPRING}
                  style={{ left: pointerLeft }}
                  className="absolute -bottom-2 -translate-x-1/2 w-4 h-4 rotate-45 bg-obsidian border-r border-b border-white/15"
                />
              )}
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
