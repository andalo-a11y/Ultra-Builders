"use client";
import { createContext, useCallback, useContext, useRef, useState } from "react";

interface T { msg: string; undo?: () => void; action?: () => void; actionLabel?: string }
const Ctx = createContext<{ show: (msg: string, undo?: () => void, action?: () => void, actionLabel?: string) => void }>({ show: () => {} });

// Small message at the bottom of the screen. Changes offer "Undo" instead of asking "Are you sure?".
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [t, setT] = useState<T | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((msg: string, undo?: () => void, action?: () => void, actionLabel?: string) => {
    if (timer.current) clearTimeout(timer.current);
    setT({ msg, undo, action, actionLabel });
    timer.current = setTimeout(() => setT(null), 5000);
  }, []);
  return (
    <Ctx.Provider value={{ show }}>
      {children}
      {t && (
        <div className="toast" role="status">
          {t.msg}
          {t.undo && <button onClick={() => { t.undo!(); setT(null); }}>Undo</button>}
          {t.action && <button onClick={() => { t.action!(); setT(null); }}>{t.actionLabel ?? "Open"}</button>}
        </div>
      )}
    </Ctx.Provider>
  );
}
export const useToast = () => useContext(Ctx);
