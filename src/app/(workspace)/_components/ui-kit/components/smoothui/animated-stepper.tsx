// smoothui.dev/components/animated-stepper — MIT, © 2024 Eduardo Calvo. Source: https://smoothui.dev/r/animated-stepper.json
"use client";

import { cn } from "../../lib/utils";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  type KeyboardEvent,
  type ReactNode,
  useId,
  useRef,
  useState,
} from "react";
import { DURATION_INSTANT, SPRING_SNAPPY } from "../../lib/smoothui-animation";

export interface StepItem {
  content?: ReactNode;
  description?: string;
  icon?: ReactNode;
  label: string;
}

export interface AnimatedStepperProps {
  allowClickNavigation?: boolean;
  className?: string;
  currentStep?: number;
  defaultStep?: number;
  onStepChange?: (step: number) => void;
  steps: StepItem[];
  variant?: "horizontal" | "vertical";
}

function CompletedMark() {
  return (
    <svg
      aria-hidden="true"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      viewBox="0 0 24 24"
    >
      <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function StepMarker({
  complete,
  index,
  reduce,
  selected,
  step,
  vertical,
}: {
  complete: boolean;
  index: number;
  reduce: boolean;
  selected: boolean;
  step: StepItem;
  vertical: boolean;
}) {
  const transition = reduce ? DURATION_INSTANT : SPRING_SNAPPY;
  return (
    <>
      <span
        className={cn(
          "relative grid size-8 shrink-0 place-items-center overflow-hidden rounded-full border border-border bg-card font-medium font-mono text-muted-foreground text-xs",
          selected && "border-brand bg-brand text-on-brand",
          complete && "border-transparent bg-primary text-primary-foreground",
        )}
      >
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span
            animate={{ opacity: 1, scale: 1 }}
            aria-hidden="true"
            className="grid place-items-center"
            exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.95 }}
            initial={reduce ? false : { opacity: 0, scale: 0.95 }}
            key={complete ? "complete" : "label"}
            transition={transition}
          >
            {complete ? <CompletedMark /> : (step.icon ?? index + 1)}
          </motion.span>
        </AnimatePresence>
      </span>
      <span className={cn("min-w-0 max-w-full", !vertical && "text-center")}>
        <span
          className={cn(
            "block truncate font-medium text-xs",
            selected ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {step.label}
        </span>
        {step.description ? (
          <span className="block truncate text-muted-foreground text-xs">
            {step.description}
          </span>
        ) : null}
      </span>
    </>
  );
}

export default function AnimatedStepper({
  steps,
  currentStep,
  defaultStep = 0,
  onStepChange,
  variant = "horizontal",
  allowClickNavigation = false,
  className,
}: AnimatedStepperProps) {
  const reduce = useReducedMotion();
  const id = useId();
  const controls = useRef<(HTMLButtonElement | null)[]>([]);
  const [internalStep, setInternalStep] = useState(defaultStep);
  const inputStep = currentStep ?? internalStep;
  const active = Number.isFinite(inputStep)
    ? Math.max(0, Math.min(steps.length - 1, Math.trunc(inputStep)))
    : 0;
  const vertical = variant === "vertical";
  const transition = reduce ? DURATION_INSTANT : SPRING_SNAPPY;

  const select = (index: number) => {
    if (index !== active) {
      setInternalStep(index);
      onStepChange?.(index);
    }
  };

  const navigate = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    const forward = rtl ? "ArrowLeft" : "ArrowRight";
    const backward = rtl ? "ArrowRight" : "ArrowLeft";
    let next: number;
    switch (event.key) {
      case vertical ? "ArrowDown" : forward:
        next = (index + 1) % steps.length;
        break;
      case vertical ? "ArrowUp" : backward:
        next = (index + steps.length - 1) % steps.length;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = steps.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    controls.current[next]?.focus();
    select(next);
  };

  if (steps.length === 0) {
    return null;
  }

  const stepList = (
    <ol
      aria-label={allowClickNavigation ? undefined : "Progress steps"}
      className={cn(
        "m-0 flex min-w-0 list-none p-0",
        vertical ? "shrink-0 flex-col" : "items-start",
      )}
      role={allowClickNavigation ? "presentation" : undefined}
    >
      {steps.map((step, index) => {
        const selected = index === active;
        const complete = index < active;
        const accessibleName = `Step ${index + 1}: ${step.label}${complete ? ", completed" : ""}`;
        const marker = (
          <StepMarker
            complete={complete}
            index={index}
            reduce={!!reduce}
            selected={selected}
            step={step}
            vertical={vertical}
          />
        );
        const targetClass = cn(
          "relative z-10 flex min-h-11 w-full min-w-0 items-center gap-1.5 rounded-lg px-1 py-1",
          vertical ? "gap-2 text-start" : "flex-col",
        );

        return (
          <li
            className={cn("relative min-w-0", vertical ? "pb-1" : "flex-1")}
            key={step.label}
            role={allowClickNavigation ? "presentation" : undefined}
          >
            {index < steps.length - 1 ? (
              <span
                aria-hidden="true"
                className={cn(
                  "pointer-events-none absolute overflow-hidden bg-border",
                  vertical
                    ? "start-5 top-6 h-full w-px"
                    : "start-1/2 top-5 h-px w-full",
                )}
              >
                <motion.span
                  animate={
                    vertical
                      ? { scaleY: complete ? 1 : 0 }
                      : { scaleX: complete ? 1 : 0 }
                  }
                  className={cn(
                    "block size-full bg-brand",
                    vertical ? "origin-top" : "origin-left rtl:origin-right",
                  )}
                  initial={false}
                  transition={transition}
                />
              </span>
            ) : null}
            {allowClickNavigation ? (
              <button
                aria-controls={`${id}-panel-${index}`}
                aria-label={accessibleName}
                aria-selected={selected}
                className={cn(
                  targetClass,
                  "focus-ring state-transition outline-none hover:bg-primary/45",
                )}
                id={`${id}-tab-${index}`}
                onClick={() => select(index)}
                onKeyDown={(event) => navigate(event, index)}
                ref={(control) => {
                  controls.current[index] = control;
                }}
                role="tab"
                tabIndex={selected ? 0 : -1}
                type="button"
              >
                {marker}
              </button>
            ) : (
              <div
                aria-current={selected ? "step" : undefined}
                className={targetClass}
              >
                {marker}
                {complete ? <span className="sr-only">Completed</span> : null}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );

  return (
    <div
      className={cn(
        "flex w-full min-w-0 gap-4",
        vertical ? "flex-row" : "flex-col",
        className,
      )}
    >
      {allowClickNavigation ? (
        <div
          aria-label="Progress steps"
          aria-orientation={variant}
          role="tablist"
        >
          {stepList}
        </div>
      ) : (
        stepList
      )}
      <div className="min-w-0 flex-1">
        {steps.map((step, index) => (
          <section
            aria-labelledby={
              allowClickNavigation ? `${id}-tab-${index}` : undefined
            }
            hidden={index !== active}
            id={`${id}-panel-${index}`}
            key={step.label}
            role={allowClickNavigation ? "tabpanel" : undefined}
          >
            <motion.div
              animate={
                index === active
                  ? { opacity: 1, y: 0 }
                  : { opacity: 0, y: reduce ? 0 : 6 }
              }
              initial={false}
              transition={transition}
            >
              {step.content}
            </motion.div>
          </section>
        ))}
      </div>
    </div>
  );
}
