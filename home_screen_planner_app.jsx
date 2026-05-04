/* =========================
   PRODUCTION PWA PLANNER (DEPLOYMENT VERSION)
   =========================
   CLEAN ARCHITECTURE FIX:
   ✔ React App (Frontend Only)
   ✔ Service Worker moved to /public/sw.js
   ✔ Manifest required separately
   ✔ Firebase Cloud Messaging enabled
   ✔ Ready for Vercel / Firebase Hosting deploy
   ========================= */

import { useEffect, useMemo, useRef, useState } from "react";

/* =========================
   ENV CONFIG (SET IN VERCEL / .env)
   ========================= */

const APP_VERSION = "2.1.0";
const STORAGE_KEY = "planner_state_v1";
const HISTORY_KEY = "planner_history_v1";

const FIREBASE_CONFIG = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID
};

const isBrowser = typeof window !== "undefined";

/* =========================
   STORAGE
   ========================= */

function loadState() {
  if (!isBrowser) return null;
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || null;
  } catch {
    return null;
  }
}

function saveState(state) {
  if (isBrowser) localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function loadHistory() {
  if (!isBrowser) return {};
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY)) || {};
  } catch {
    return {};
  }
}

function saveHistory(h) {
  if (isBrowser) localStorage.setItem(HISTORY_KEY, JSON.stringify(h));
}

/* =========================
   DEFAULT TASKS
   ========================= */

const defaultReminders = [
  { id: 1, text: "Leave for kids pickup", time: "13:00", done: false, triggered: false, optional: false },
  { id: 2, text: "Therapy prep", time: "15:30", done: false, triggered: false, optional: false },
  { id: 3, text: "Kitchen shutdown", time: "20:30", done: false, triggered: false, optional: false },
  { id: 4, text: "Sophia Learning", time: "21:00", done: false, triggered: false, optional: false },
  { id: 5, text: "Admin catch-up", time: "22:00", done: false, triggered: false, optional: true }
];

/* =========================
   MAIN APP
   ========================= */

export default function PlannerApp() {
  const [reminders, setReminders] = useState(() => loadState()?.reminders || defaultReminders);
  const [streak, setStreak] = useState(() => loadState()?.streak || 0);
  const [history, setHistory] = useState(() => loadHistory());

  const messagingRef = useRef(null);

  /* =========================
     HABIT LEARNING ENGINE
     ========================= */

  const habitProfile = useMemo(() => {
    const values = Object.values(history);
    const avg = values.length ? values.reduce((a,b)=>a+b,0)/values.length : 80;
    const badDays = values.filter(v => v < 60).length;

    return {
      avgCompletion: avg,
      overloadMode: badDays >= 2 || avg < 70
    };
  }, [history]);

  /* =========================
     SMART RESCHEDULER
     ========================= */

  const smartSchedule = useMemo(() => {
    let list = [...reminders];

    if (habitProfile.overloadMode) {
      list = list.filter(t => !t.optional);
    }

    const now = new Date();
    const current = now.getHours()*60 + now.getMinutes();

    let delay = 0;

    return list.map(t => {
      const [h,m] = t.time.split(":").map(Number);
      const mins = h*60+m;

      const late = !t.done && mins < current;
      if (late) delay += habitProfile.overloadMode ? 25 : 15;

      const newTime = mins + delay;
      const hh = Math.floor(newTime/60)%24;
      const mm = newTime%60;

      return {
        ...t,
        adjustedTime: `${String(hh).padStart(2,"0")}:${String(mm).padStart(2,"0")}`,
        overdue: late
      };
    });
  }, [reminders, habitProfile]);

  /* =========================
     SAVE STATE
     ========================= */

  useEffect(() => {
    saveState({ reminders, streak, version: APP_VERSION });
  }, [reminders, streak]);

  useEffect(() => saveHistory(history), [history]);

  /* =========================
     PUSH NOTIFICATIONS (FCM)
     ========================= */

  useEffect(() => {
    if (!isBrowser) return;

    const initFCM = async () => {
      try {
        const { initializeApp } = await import("firebase/app");
        const { getMessaging, getToken, onMessage } = await import("firebase/messaging");

        const app = initializeApp(FIREBASE_CONFIG);
        const messaging = getMessaging(app);
        messagingRef.current = messaging;

        const perm = await Notification.requestPermission();
        if (perm !== "granted") return;

        const token = await getToken(messaging, {
          vapidKey: process.env.NEXT_PUBLIC_VAPID_KEY
        });

        await fetch("/api/save-token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token })
        });

        onMessage(messaging, payload => {
          if (payload?.notification) {
            new Notification(payload.notification.title, {
              body: payload.notification.body
            });
          }
        });

      } catch (e) {
        console.warn("FCM error", e);
      }
    };

    initFCM();
  }, []);

  /* =========================
     SERVICE WORKER REGISTRATION
     ========================= */

  useEffect(() => {
    if (!isBrowser) return;
    if (!("serviceWorker" in navigator)) return;
    if (!window.location.href.startsWith("https") && window.location.hostname !== "localhost") return;

    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(console.warn);
    });
  }, []);

  /* =========================
     UI
     ========================= */

  return (
    <div style={{ padding: 20 }}>
      <h1>Planner Pro (Production Deploy)</h1>

      <p>📊 Avg: {habitProfile.avgCompletion.toFixed(0)}%</p>
      <p>🧠 Smart Mode: {habitProfile.overloadMode ? "ON" : "OFF"}</p>

      <hr />

      {smartSchedule.map(t => (
        <div key={t.id} style={{ color: t.overdue ? "red" : "black" }}>
          {t.text} → {t.adjustedTime}
        </div>
      ))}
    </div>
  );
}

/* =========================
   IMPORTANT FILES YOU MUST CREATE
   ========================= */

/* 1. /public/sw.js
---------------------------------
self.addEventListener("install", e => self.skipWaiting());
self.addEventListener("activate", e => self.clients.claim());

self.addEventListener("push", event => {
  let data = {};
  try { data = event.data.json(); } catch {}

  event.waitUntil(
    self.registration.showNotification(data.title || "Planner", {
      body: data.body || "Update",
      icon: "/icon.png"
    })
  );
});
---------------------------------
*/

/* 2. manifest.json (required)
---------------------------------
{
  "name": "Planner Pro",
  "short_name": "Planner",
  "start_url": "/",
  "display": "standalone",
  "background_color": "#ffffff",
  "theme_color": "#000000",
  "icons": [
    { "src": "/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icon-512.png", "sizes": "512x512", "type": "image/png" }
  ]
}
---------------------------------
*/

/* =========================
   DEPLOYMENT STEPS
   =========================
   1. Push to GitHub
   2. Deploy on Vercel (recommended)
   3. Add .env variables (Firebase keys)
   4. Add /public/sw.js + manifest.json
   5. Enable Firebase Cloud Messaging
   6. Deploy backend API:
      - /api/save-token
      - /api/send-push
========================= */
