/*
 * Family Hub offline display. Plain JavaScript so it runs without the app: inside the
 * live display (overlay), as /offline-display.html (service worker fallback after a
 * restart) and in the Android app's built-in page. Shows the last saved snapshot, lets
 * people tick chores, routine steps and list items (queued with unique ids and replayed
 * once when the connection returns) and plays scheduled announcements on time.
 */
(function () {
  "use strict";
  var SNAP = "fh-snapshot", OUTBOX = "fh-outbox", PLAYED = "fh-played-announcements";

  /** Storage: localStorage on the web; the native app's storage in the Android fallback page. */
  function webStore() {
    return {
      get: function (k) { return Promise.resolve(localStorage.getItem(k)); },
      set: function (k, v) { localStorage.setItem(k, v); return Promise.resolve(); },
    };
  }
  function nativeStore(plugin) {
    return {
      get: function (k) { return plugin.storeGet({ key: k }).then(function (r) { return r && r.value != null ? r.value : null; }); },
      set: function (k, v) { return plugin.storeSet({ key: k, value: v }); },
    };
  }
  function parse(s, fallback) { try { return s ? JSON.parse(s) : fallback; } catch { return fallback; } }
  function uid() { return (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)); }
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (k === "text") e.textContent = attrs[k]; else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), attrs[k]); else e.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (c) { if (c) e.appendChild(c); });
    return e;
  }
  function localDate(tz, d) { return new Intl.DateTimeFormat("sv-SE", { timeZone: tz }).format(d || new Date()); }

  var CSS = ".fho{position:fixed;inset:0;z-index:80;overflow:auto;background:#f7f3ea;color:#2b2925;font-family:system-ui,sans-serif;padding:24px}" +
    ".fho h1{font-size:28px;margin:0}.fho h2{font-size:15px;text-transform:uppercase;letter-spacing:.06em;color:#6b665d;margin:0 0 8px}" +
    ".fho .bar{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-bottom:16px}.fho .warn{background:#f6e7c8;border-radius:999px;padding:6px 14px;font-weight:600}" +
    ".fho .grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(300px,1fr))}.fho section{background:#fffdf8;border-radius:24px;padding:18px;box-shadow:0 1px 3px rgba(0,0,0,.08)}" +
    ".fho ul{list-style:none;margin:0;padding:0}.fho li{padding:8px 0;border-bottom:1px solid #eee6d8;display:flex;gap:10px;align-items:center}.fho li:last-child{border-bottom:0}" +
    ".fho button{min-height:44px;border-radius:999px;border:1px solid #d8cfbf;background:#fff;padding:0 16px;font-weight:600;font-size:15px}.fho button.done{background:#3e6b46;color:#fff;border-color:#3e6b46}" +
    ".fho .muted{color:#6b665d;font-size:14px}.fho .clock{font-size:40px;font-weight:600}.fho .ann{position:fixed;left:50%;top:24px;transform:translateX(-50%);background:#fff;border:2px solid #5f7254;border-radius:24px;padding:20px 28px;font-size:28px;max-width:90vw;z-index:81}";

  function mount(container, opts) {
    opts = opts || {};
    var plugin = opts.plugin || null;
    var store = plugin ? nativeStore(plugin) : webStore();
    var root = el("div", { class: "fho", role: "region", "aria-label": "Offline display", "data-testid": "offline-display" });
    root.appendChild(el("style", { text: CSS }));
    var body = el("div");
    root.appendChild(body);
    container.appendChild(root);
    var snap = null, outbox = [], played = {};
    var timers = [];

    function save() { return Promise.all([store.set(OUTBOX, JSON.stringify(outbox)), store.set(SNAP, JSON.stringify(snap)), store.set(PLAYED, JSON.stringify(played))]); }
    function queue(action) { action.id = uid(); outbox.push(action); return save().then(render); }

    function speak(a) {
      if (plugin) return plugin.speak({ text: a.text, voice: a.voice, rate: a.rate || 1, chime: a.chime !== false, volume: a.volume == null ? null : a.volume }).catch(function () {});
      if (!("speechSynthesis" in window)) return Promise.resolve();
      var u = new SpeechSynthesisUtterance(a.text); u.rate = a.rate || 1;
      speechSynthesis.speak(u);
      return Promise.resolve();
    }
    function tickAnnouncements() {
      if (!snap) return;
      var now = Date.now();
      (snap.announcements || []).forEach(function (a) {
        if (played[a.id] || Date.parse(a.at) > now || Date.parse(a.expiresAt) < now) return;
        played[a.id] = new Date().toISOString();
        save();
        var banner = el("div", { class: "ann", role: "status", text: a.text });
        root.appendChild(banner);
        speak(a).then(function () { setTimeout(function () { banner.remove(); }, 4000); });
      });
    }

    function render() {
      body.textContent = "";
      if (!snap) {
        body.appendChild(el("div", { class: "bar" }, [el("h1", { text: "Family Hub" }), el("span", { class: "warn", text: "Offline" })]));
        body.appendChild(el("p", { class: "muted", text: "No saved information yet. This display will reconnect by itself." }));
        return;
      }
      var tz = snap.tz, today = localDate(tz);
      var time = new Intl.DateTimeFormat(undefined, { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date());
      var saved = new Intl.DateTimeFormat(undefined, { timeZone: tz, weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(snap.generatedAt));
      body.appendChild(el("div", { class: "bar" }, [
        el("h1", { text: snap.householdName }), el("span", { class: "clock", text: time }),
        el("span", { class: "warn", text: "Offline — showing information saved " + saved + (outbox.length ? " · " + outbox.length + " change(s) will sync" : "") }),
      ]));
      var grid = el("div", { class: "grid" });
      // Events: today first, then the coming days.
      var evs = (snap.events || []).filter(function (e) { return e.day >= today; });
      grid.appendChild(el("section", {}, [el("h2", { text: "Calendar" }), el("ul", {}, evs.length ? evs.slice(0, 25).map(function (e) {
        var day = e.day === today ? "Today" : new Intl.DateTimeFormat(undefined, { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(new Date(e.day + "T12:00:00Z"));
        return el("li", {}, [el("span", { class: "muted", text: day + " · " + (e.time || "All day") }), el("span", { text: e.title })]);
      }) : [el("li", { class: "muted", text: "Nothing coming up." })])]));
      // Chores: done today is queued.
      var queuedChores = outbox.filter(function (o) { return o.kind === "chore_done"; }).map(function (o) { return o.choreId; });
      var chores = snap.date === today || snap.today === today ? (snap.chores || []) : [];
      grid.appendChild(el("section", {}, [el("h2", { text: "Chores today" }), el("ul", {}, chores.length ? chores.map(function (c) {
        var done = c.done || queuedChores.indexOf(c.id) >= 0;
        var btn = done ? el("button", { class: "done", disabled: "true", text: "Done" }) : el("button", { text: "Done", "aria-label": "Done: " + c.title, onclick: function () {
          if (!c.assigneeId) {
            var who = (snap.people || []);
            var pick = el("div", { role: "group", "aria-label": "Who did it?" }, who.map(function (p) { return el("button", { text: p.name, onclick: function () { queue({ kind: "chore_done", choreId: c.id, memberId: p.id, date: today }); } }); }));
            btn.replaceWith(pick);
          } else queue({ kind: "chore_done", choreId: c.id, memberId: null, date: today });
        } });
        return el("li", {}, [el("span", { text: (c.emoji ? c.emoji + " " : "") + c.title + (c.person ? " · " + c.person : "") }), el("span", { style: "flex:1" }), btn]);
      }) : [el("li", { class: "muted", text: "No chores today." })])]));
      // Routines.
      (snap.today === today ? (snap.routines || []) : []).forEach(function (r) {
        grid.appendChild(el("section", {}, [el("h2", { text: (r.person ? r.person + " · " : "") + r.title }), el("ul", {}, r.steps.map(function (s) {
          var q = outbox.filter(function (o) { return o.kind === "routine_step" && o.stepId === s.id; }).pop();
          var checked = q ? q.checked : s.checked;
          return el("li", {}, [el("button", { class: checked ? "done" : "", "aria-pressed": String(checked), text: (s.emoji ? s.emoji + " " : "") + s.title, onclick: function () { queue({ kind: "routine_step", stepId: s.id, checked: !checked, date: today }); } })]);
        }))]));
      });
      var meals = snap.today === today ? (snap.meals || []) : [];
      if (meals.length) grid.appendChild(el("section", {}, [el("h2", { text: "Meals today" }), el("ul", {}, meals.map(function (m) { return el("li", { text: m.slot + ": " + m.title }); }))]));
      if ((snap.maintenance || []).length) grid.appendChild(el("section", {}, [el("h2", { text: "Around the house" }), el("ul", {}, snap.maintenance.map(function (m) { return el("li", { text: (m.due < today ? "Overdue: " : "Due " + m.due + ": ") + m.title }); }))]));
      if ((snap.reminders || []).length) grid.appendChild(el("section", {}, [el("h2", { text: "Reminders" }), el("ul", {}, snap.reminders.map(function (n) { return el("li", { text: n.title + (n.body ? " — " + n.body : "") }); }))]));
      body.appendChild(grid);
    }

    Promise.all([store.get(SNAP), store.get(OUTBOX), store.get(PLAYED)]).then(function (v) {
      snap = parse(v[0], null); outbox = parse(v[1], []); played = parse(v[2], {});
      if (snap && !snap.today) snap.today = snap.date;
      render(); tickAnnouncements();
    });
    timers.push(setInterval(render, 30000));
    timers.push(setInterval(tickAnnouncements, 10000));
    if (opts.onOnlineCheck) timers.push(setInterval(opts.onOnlineCheck, 20000));
    return { unmount: function () { timers.forEach(clearInterval); root.remove(); } };
  }

  window.FamilyHubOffline = { mount: mount, keys: { SNAP: SNAP, OUTBOX: OUTBOX, PLAYED: PLAYED } };
})();
