import { useEffect, useRef, useState } from "react";
import type { Draft, Year } from "./PlanForm";
import type { Slot } from "./Schedule";

type WeekValues = {
  schedule: Slot[];
  monday: string;
  holidays: Slot[];
  annualGrades: number[];
  noTeachingGrades: number[];
  notesByGrade: Record<string, string>;
};
export type Flush = () => Promise<boolean>;

function payload(values: WeekValues) {
  const data = new FormData();
  data.set("monday", values.monday);
  for (const key of [
    "schedule",
    "holidays",
    "annualGrades",
    "noTeachingGrades",
    "notesByGrade",
  ] as const)
    data.set(key, JSON.stringify(values[key]));
  return data;
}

export function useWeekSave<T extends WeekValues>({
  enabled,
  values,
  dirty,
  valid,
  current,
  submit,
  accept,
  flushRef,
}: {
  enabled: boolean;
  values: T;
  dirty: boolean;
  valid: boolean;
  current: () => T;
  submit: (body: FormData) => Promise<Year | Draft>;
  accept: (values: T, result: Draft) => void;
  flushRef?: React.RefObject<Flush | null>;
}) {
  const pending = useRef<Promise<boolean> | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState("");
  const [stamp, setStamp] = useState("");
  const [restoring, setRestoring] = useState(false);

  function send(reset = false): Promise<boolean> {
    if (pending.current) return pending.current;
    const snapshot = current();
    const body = payload(snapshot);
    if (reset) body.set("reset", "true");
    setFailure("");
    setSaving(true);
    setRestoring(reset);
    const task = submit(body)
      .then((result) => {
        // A slow response must never replace newer edits in the textarea.
        if (current() !== snapshot && !reset) return false;
        accept(snapshot, result as Draft);
        setStamp(new Date().toLocaleTimeString("vi-VN"));
        return true;
      })
      .catch((error: Error) => {
        if (current() === snapshot) setFailure(error.message);
        return false;
      })
      .finally(() => {
        pending.current = null;
        setSaving(false);
        setRestoring(false);
      });
    pending.current = task;
    return task;
  }
  const flush: Flush = async () => {
    if (!dirty && !pending.current) return true;
    if (!valid) return false;
    return pending.current ?? send();
  };
  useEffect(() => {
    setFailure("");
  }, [values]);
  useEffect(() => {
    if (!flushRef) return;
    flushRef.current = flush;
    return () => {
      flushRef.current = null;
    };
  });
  useEffect(() => {
    if (!enabled || !dirty || !valid || saving || failure) return;
    const timer = setTimeout(() => void send(), 850);
    return () => clearTimeout(timer);
  }, [enabled, dirty, valid, values, saving, failure]);
  useEffect(() => {
    if (!enabled || !dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [enabled, dirty]);
  return {
    saving,
    restoring,
    failure,
    stamp,
    retry: () => send(),
    restore: () => send(true),
  };
}
