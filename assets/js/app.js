/* ============================================================
   Doorbell — App logic
   - World map (Leaflet, OpenStreetMap, no API key)
   - Doors stored in localStorage; merged with seed data
   - Knock / Reply flow with animations
   ============================================================ */

(() => {
  // ---------- State ----------
  const STORAGE_KEY = "doorbell.v1";
  const ME_KEY = "doorbell.me.v1";

  const initialState = () => ({
    doors: [],         // user-placed doors
    knocked: {},       // { doorId: true }  -> doors I knocked
    threads: {},       // { doorId: [{from:"me"|"them", text, ts}] }
    inbox: [],         // {id, doorId, from, text, ts, read}
    counter: { knocks: 0, doors: 0 },
  });

  let state = loadState();
  let me = loadMe();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return initialState();
      return Object.assign(initialState(), JSON.parse(raw));
    } catch { return initialState(); }
  }
  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }
  function loadMe() {
    try {
      const raw = localStorage.getItem(ME_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    // generate stable anonymous id + name
    const adjs = ["静かな","遠い","夜の","旅する","風の","小さな","透明な","海の","星の","夢みる"];
    const nouns = ["旅人","訪問者","声","手紙","灯","足音","記憶","散歩者","少年","少女"];
    const name = adjs[(Math.random()*adjs.length)|0] + nouns[(Math.random()*nouns.length)|0];
    const newMe = { id: "u_"+Math.random().toString(36).slice(2,10), name, createdAt: Date.now() };
    localStorage.setItem(ME_KEY, JSON.stringify(newMe));
    return newMe;
  }

  // Combined doors view (seeds + mine)
  function allDoors() {
    return [...window.SEED_DOORS, ...state.doors];
  }

  // ---------- DOM helpers ----------
  const $ = (s, r=document) => r.querySelector(s);
  const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));

  // ---------- Stats counter ----------
  function animateCounter(el, target, dur=1200) {
    const start = performance.now();
    const from = 0;
    function step(t) {
      const p = Math.min(1, (t - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.floor(from + (target - from) * eased).toLocaleString();
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  function updateHeroStats() {
    const totalDoors = allDoors().length;
    const totalKnocks = allDoors().reduce((s,d)=>s + (d.knocks || 0), 0) + state.counter.knocks;
    const countries = new Set(allDoors().map(d => d.flag || "🌍")).size;
    animateCounter($("#stat-doors"), totalDoors);
    animateCounter($("#stat-knocks"), totalKnocks);
    animateCounter($("#stat-countries"), countries);
  }

  // ---------- Map ----------
  let map, doorLayer, placementMarker, isPlacing = false;

  function initMap() {
    map = L.map("map", {
      center: [25, 15],
      zoom: 2.5,
      minZoom: 2,
      maxZoom: 18,
      zoomControl: true,
      worldCopyJump: true,
      attributionControl: true,
    });

    // Dark CartoDB (free, no key)
    L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_nolabels/{z}/{x}/{y}{r}.png", {
      attribution: '© <a href="https://openstreetmap.org">OSM</a> · © <a href="https://carto.com/attributions">CARTO</a>',
      subdomains: "abcd",
      maxZoom: 19,
    }).addTo(map);
    L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_only_labels/{z}/{x}/{y}{r}.png", {
      subdomains: "abcd",
      maxZoom: 19,
      pane: "shadowPane",
      opacity: .6,
    }).addTo(map);

    doorLayer = L.layerGroup().addTo(map);
    renderDoors();

    // status text
    setTimeout(() => {
      $("#status-text").textContent = `${allDoors().length} doors live worldwide`;
    }, 600);

    // Map click for placement
    map.on("click", (e) => {
      if (!isPlacing) return;
      handlePlacementClick(e.latlng);
    });
  }

  function doorMarkerIcon(door, isMine=false) {
    const color = door.color || "#ffd166";
    const html = `
      <div class="door-marker ${isMine ? 'mine' : ''}" style="--door-color:${color};">
        <div class="door-pulse"></div>
        <svg class="door-svg" viewBox="0 0 32 40" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M4 38 L4 6 Q4 2 8 2 L24 2 Q28 2 28 6 L28 38 Z"
                fill="${color}" stroke="rgba(0,0,0,.35)" stroke-width="1.5"/>
          <path d="M4 38 L4 6 Q4 2 8 2 L24 2 Q28 2 28 6 L28 38 Z"
                fill="url(#g${door.id||'x'})" opacity=".4"/>
          <circle cx="22" cy="22" r="1.5" fill="#1a1208"/>
          <defs>
            <linearGradient id="g${door.id||'x'}" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="rgba(255,255,255,.5)"/>
              <stop offset="100%" stop-color="rgba(0,0,0,.3)"/>
            </linearGradient>
          </defs>
        </svg>
      </div>`;
    return L.divIcon({
      className: "",
      html,
      iconSize: [36, 44],
      iconAnchor: [18, 38],
      popupAnchor: [0, -36],
    });
  }

  function renderDoors() {
    if (!doorLayer) return;
    doorLayer.clearLayers();
    const myIds = new Set(state.doors.map(d => d.id));
    allDoors().forEach(door => {
      const isMine = myIds.has(door.id);
      const marker = L.marker([door.lat, door.lng], {
        icon: doorMarkerIcon(door, isMine),
        riseOnHover: true,
      });
      marker.on("click", () => openKnockModal(door));
      doorLayer.addLayer(marker);
    });
  }

  // ---------- Place a door ----------
  function startPlacement() {
    isPlacing = true;
    $("#placement-hint").classList.add("show");
    document.body.style.cursor = "crosshair";
    // scroll to map
    document.getElementById("app").scrollIntoView({ behavior: "smooth" });
  }
  function stopPlacement() {
    isPlacing = false;
    $("#placement-hint").classList.remove("show");
    document.body.style.cursor = "";
    if (placementMarker) { map.removeLayer(placementMarker); placementMarker = null; }
  }

  let pendingLatLng = null;
  function handlePlacementClick(latlng) {
    pendingLatLng = latlng;
    stopPlacement();
    openPlaceModal(latlng);
  }

  function openPlaceModal(latlng) {
    $("#place-coords").textContent =
      `${latlng.lat.toFixed(2)}°, ${latlng.lng.toFixed(2)}° · ${guessRegion(latlng)}`;
    $("#door-name").value = me.name || "";
    $("#door-message").value = "";
    $("#char-count").textContent = "0 / 200";
    showModal("modal-place");
  }

  function guessRegion({ lat, lng }) {
    // very rough region detection — purely cosmetic
    if (lat > 60) return "Far North 🌌";
    if (lat < -45) return "Antarctic Edge 🐧";
    if (lng > 60 && lng < 150 && lat > 0 && lat < 55) return "Asia 🌏";
    if (lng > -10 && lng < 60 && lat > 30) return "Europe 🌍";
    if (lng > -170 && lng < -50 && lat > 15) return "North America 🌎";
    if (lng > -90 && lng < -30 && lat < 15) return "South America 🌎";
    if (lng > -20 && lng < 55 && lat < 35) return "Africa 🌍";
    if (lng > 110 && lat < -10) return "Oceania 🌏";
    return "Somewhere 🌍";
  }

  function confirmPlace() {
    const name = ($("#door-name").value || "").trim() || me.name;
    const msg = ($("#door-message").value || "").trim();
    if (!msg) {
      flashField($("#door-message"));
      toast("メッセージを書いてみよう", "📝");
      return;
    }
    const color = $(".color.selected")?.dataset.color || "#ffd166";
    const door = {
      id: "d_"+Date.now().toString(36)+Math.random().toString(36).slice(2,5),
      name,
      message: msg,
      color,
      lat: pendingLatLng.lat,
      lng: pendingLatLng.lng,
      place: guessRegion(pendingLatLng),
      flag: "🚪",
      knocks: 0,
      ts: Date.now(),
      ownerId: me.id,
    };
    state.doors.push(door);
    me.name = name;
    saveState();
    localStorage.setItem(ME_KEY, JSON.stringify(me));
    renderDoors();
    closeModal("modal-place");

    // fly to door
    map.flyTo([door.lat, door.lng], 5, { duration: 1.6 });

    // simulate first knock after a delay (delight effect)
    setTimeout(() => simulateIncomingKnock(door), 6000 + Math.random()*8000);

    setTimeout(() => {
      toast("ドアを世界に置きました 🚪", "✨", "success");
    }, 400);

    updateBadges();
    updateHeroStats();
  }

  function flashField(el) {
    el.style.borderColor = "var(--accent-pink)";
    el.focus();
    setTimeout(() => { el.style.borderColor = ""; }, 1200);
  }

  // ---------- Knock flow ----------
  let currentDoor = null;
  function openKnockModal(door) {
    currentDoor = door;
    const panel = $("#door-panel");
    panel.classList.remove("open");
    panel.style.setProperty("--door-color", door.color || "#ffd166");
    $("#knock-overlay").classList.remove("knocking");

    $("#knock-flag").textContent = door.flag || "🌍";
    $("#knock-place").textContent = door.place || "Somewhere";
    $("#knock-time").textContent = relativeTime(door.ts);
    $("#knock-name").textContent = door.name || "Unknown";
    $("#knock-message").textContent = "ドアをノックすると、メッセージが現れます。";

    const alreadyKnocked = !!state.knocked[door.id];
    $("#reply-section").hidden = !alreadyKnocked;
    $("#thread").innerHTML = "";

    if (alreadyKnocked) {
      // reveal immediately for already-knocked doors
      panel.classList.add("open");
      $("#knock-message").textContent = door.message;
      $("#knock-btn").style.display = "none";
      renderThread(door.id);
    } else {
      $("#knock-btn").style.display = "";
    }

    showModal("modal-knock");
  }

  function knockOnDoor() {
    if (!currentDoor) return;
    const panel = $("#door-panel");
    const overlay = $("#knock-overlay");
    overlay.classList.add("knocking");
    playKnockSound();

    setTimeout(() => {
      overlay.classList.remove("knocking");
      panel.classList.add("open");
      $("#knock-message").textContent = currentDoor.message;
      $("#knock-btn").style.display = "none";
      $("#reply-section").hidden = false;

      // mark knocked
      state.knocked[currentDoor.id] = true;
      state.counter.knocks++;
      // increase displayed knocks
      const seedDoor = window.SEED_DOORS.find(d => d.id === currentDoor.id);
      if (seedDoor) seedDoor.knocks = (seedDoor.knocks || 0) + 1;
      const myDoor = state.doors.find(d => d.id === currentDoor.id);
      if (myDoor) myDoor.knocks = (myDoor.knocks || 0) + 1;
      saveState();
      updateHeroStats();
    }, 1100);
  }

  function sendReply() {
    if (!currentDoor) return;
    const text = ($("#reply-text").value || "").trim();
    if (!text) return flashField($("#reply-text"));
    const thread = state.threads[currentDoor.id] || [];
    thread.push({ from: "me", text, ts: Date.now() });
    state.threads[currentDoor.id] = thread;
    saveState();
    $("#reply-text").value = "";
    renderThread(currentDoor.id);
    toast("手紙を送りました 💌", "✉️", "success");

    // simulate a heartfelt reply after a few seconds
    setTimeout(() => simulateReply(currentDoor.id), 5000 + Math.random()*7000);
  }

  function renderThread(doorId) {
    const thread = state.threads[doorId] || [];
    const wrap = $("#thread");
    if (thread.length === 0) { wrap.innerHTML = ""; return; }
    wrap.innerHTML = thread.map(l => `
      <div class="letter ${l.from === 'me' ? 'mine' : ''}">
        <div class="letter-meta">
          <span>${l.from === 'me' ? 'あなた' : (currentDoor?.name || '相手')}</span>
          <span>${relativeTime(l.ts)}</span>
        </div>
        <div>${escapeHtml(l.text)}</div>
      </div>
    `).join("");
  }

  function simulateReply(doorId) {
    const replies = [
      "あなたの手紙、ちゃんと届いた。少し泣いた。",
      "見知らぬ誰かが、こんなに近く感じるのが不思議。",
      "今日があなたの日でありますように。",
      "Thanks. You made my night.",
      "返事をくれてありがとう。私もまた書きます。",
      "世界はまだ捨てたものじゃないって、今思いました。",
    ];
    const text = replies[(Math.random()*replies.length)|0];
    const thread = state.threads[doorId] || [];
    thread.push({ from: "them", text, ts: Date.now() });
    state.threads[doorId] = thread;
    saveState();
    if (currentDoor && currentDoor.id === doorId) renderThread(doorId);
    toast(`${currentDoor?.name || "誰か"}から返事が届きました`, "💌", "knock");
  }

  // Simulate someone knocking on the user's door
  function simulateIncomingKnock(door) {
    const knockMessages = window.SEED_KNOCKS;
    const text = knockMessages[(Math.random()*knockMessages.length)|0];
    const fromNames = ["静かな旅人","Marcel","Emma","遠い声","Aiden","Yuki","Sofia"];
    const fromName = fromNames[(Math.random()*fromNames.length)|0];
    const item = {
      id: "k_"+Date.now().toString(36),
      doorId: door.id,
      from: fromName,
      text,
      ts: Date.now(),
      read: false,
    };
    state.inbox.unshift(item);
    saveState();
    updateBadges();
    toast(`${fromName} があなたのドアをノックしました 🚪`, "🔔", "knock");
  }

  // ---------- Inbox / My doors ----------
  function openInbox() {
    const list = $("#inbox-list");
    if (state.inbox.length === 0) {
      list.innerHTML = `<div class="empty-state">まだ誰もノックしていません。<br>あなたのドアを置いて、待ってみよう。</div>`;
    } else {
      list.innerHTML = state.inbox.map(i => `
        <div class="inbox-item ${i.read ? '' : 'unread'}" data-id="${i.id}">
          <span class="ii-emoji">💌</span>
          <div class="ii-body">
            <div class="ii-title">${escapeHtml(i.from)}</div>
            <div class="ii-msg">${escapeHtml(i.text)}</div>
          </div>
          <span class="ii-time">${relativeTime(i.ts)}</span>
        </div>
      `).join("");
      list.querySelectorAll(".inbox-item").forEach(el => {
        el.addEventListener("click", () => {
          const id = el.dataset.id;
          const item = state.inbox.find(x => x.id === id);
          if (!item) return;
          item.read = true;
          saveState();
          updateBadges();
          // open the corresponding door (if mine)
          const door = state.doors.find(d => d.id === item.doorId);
          if (door) {
            closeModal("modal-inbox");
            openKnockModal(door);
            // pre-fill thread with their message
            const thread = state.threads[door.id] || [];
            if (!thread.some(t => t.text === item.text)) {
              thread.unshift({ from: "them", text: item.text, ts: item.ts });
              state.threads[door.id] = thread;
              saveState();
              renderThread(door.id);
            }
          }
        });
      });
    }
    showModal("modal-inbox");
  }

  function openMyDoors() {
    const list = $("#mydoors-list");
    if (state.doors.length === 0) {
      list.innerHTML = `<div class="empty-state">まだドアを置いていません。<br>地図のどこかに、あなたのドアを置いてみよう。</div>`;
    } else {
      list.innerHTML = state.doors.map(d => `
        <div class="inbox-item" data-id="${d.id}">
          <span class="ii-emoji">🚪</span>
          <div class="ii-body">
            <div class="ii-title">${escapeHtml(d.name)} <span style="color:var(--ink-dim);font-weight:400;">· ${d.knocks || 0} knocks</span></div>
            <div class="ii-msg">${escapeHtml(d.message)}</div>
          </div>
          <span class="ii-time">${relativeTime(d.ts)}</span>
        </div>
      `).join("");
      list.querySelectorAll(".inbox-item").forEach(el => {
        el.addEventListener("click", () => {
          const id = el.dataset.id;
          const door = state.doors.find(d => d.id === id);
          if (!door) return;
          closeModal("modal-mydoors");
          map.flyTo([door.lat, door.lng], 6, { duration: 1.4 });
          setTimeout(() => openKnockModal(door), 1500);
        });
      });
    }
    showModal("modal-mydoors");
  }

  function updateBadges() {
    const inboxCount = state.inbox.filter(i => !i.read).length;
    const myCount = state.doors.length;
    const inboxBadge = $("#inbox-count");
    const myBadge = $("#my-doors-count");
    inboxBadge.textContent = inboxCount;
    myBadge.textContent = myCount;
    inboxBadge.dataset.empty = inboxCount === 0;
    myBadge.dataset.empty = myCount === 0;
  }

  // ---------- Toast ----------
  function toast(text, emoji = "✨", variant = "") {
    const t = document.createElement("div");
    t.className = `toast ${variant}`;
    t.innerHTML = `<span class="toast-emoji">${emoji}</span><span>${escapeHtml(text)}</span>`;
    $("#toast-stack").appendChild(t);
    setTimeout(() => {
      t.style.transition = "opacity .4s, transform .4s";
      t.style.opacity = "0";
      t.style.transform = "translateY(20px)";
      setTimeout(() => t.remove(), 500);
    }, 3500);
  }

  // ---------- Modal ----------
  function showModal(id) {
    const m = document.getElementById(id);
    if (!m) return;
    m.hidden = false;
  }
  function closeModal(id) {
    const m = document.getElementById(id);
    if (!m) return;
    m.hidden = true;
  }
  document.addEventListener("click", (e) => {
    if (e.target.matches("[data-close]")) {
      const m = e.target.closest(".modal-backdrop");
      if (m) m.hidden = true;
    } else if (e.target.classList.contains("modal-backdrop")) {
      e.target.hidden = true;
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      $$(".modal-backdrop").forEach(m => m.hidden = true);
      if (isPlacing) stopPlacement();
    }
  });

  // ---------- Misc ----------
  function relativeTime(ts) {
    const diff = Date.now() - ts;
    const s = Math.floor(diff/1000);
    if (s < 60) return "たった今";
    const m = Math.floor(s/60);
    if (m < 60) return `${m}分前`;
    const h = Math.floor(m/60);
    if (h < 24) return `${h}時間前`;
    const d = Math.floor(h/24);
    if (d < 30) return `${d}日前`;
    const mo = Math.floor(d/30);
    if (mo < 12) return `${mo}ヶ月前`;
    return `${Math.floor(mo/12)}年前`;
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({
      "&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"
    }[c]));
  }
  function playKnockSound() {
    // Use Web Audio for crisp knock sound (no asset needed)
    try {
      const ctx = playKnockSound._ctx ||= new (window.AudioContext || window.webkitAudioContext)();
      const knock = (delay) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.connect(g); g.connect(ctx.destination);
        o.type = "sine";
        const t = ctx.currentTime + delay;
        o.frequency.setValueAtTime(180, t);
        o.frequency.exponentialRampToValueAtTime(90, t+0.08);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.4, t+0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, t+0.18);
        o.start(t); o.stop(t+0.2);
      };
      knock(0);
      knock(0.25);
      knock(0.45);
    } catch {}
  }

  // ---------- Wiring ----------
  function init() {
    // hero buttons
    $("#enter-btn").addEventListener("click", () => {
      document.getElementById("app").scrollIntoView({ behavior: "smooth" });
    });
    $("#learn-btn").addEventListener("click", () => {
      document.getElementById("how").scrollIntoView({ behavior: "smooth" });
    });

    // toolbar
    $("#place-door-btn").addEventListener("click", startPlacement);
    $("#placement-cancel").addEventListener("click", stopPlacement);
    $("#locate-btn").addEventListener("click", () => {
      if (!navigator.geolocation) return toast("位置情報が使えません", "⚠️");
      navigator.geolocation.getCurrentPosition(
        (pos) => map.flyTo([pos.coords.latitude, pos.coords.longitude], 10, { duration: 1.6 }),
        () => toast("位置情報を取得できませんでした", "⚠️")
      );
    });
    $("#inbox-btn").addEventListener("click", openInbox);
    $("#my-doors-btn").addEventListener("click", openMyDoors);

    // place modal
    $("#place-confirm").addEventListener("click", confirmPlace);
    $("#color-picker").addEventListener("click", (e) => {
      const c = e.target.closest(".color");
      if (!c) return;
      $$("#color-picker .color").forEach(x => x.classList.remove("selected"));
      c.classList.add("selected");
    });
    $("#door-message").addEventListener("input", (e) => {
      $("#char-count").textContent = `${e.target.value.length} / 200`;
    });

    // knock modal
    $("#knock-btn").addEventListener("click", knockOnDoor);
    $("#send-reply").addEventListener("click", sendReply);

    // share
    $("#share-btn").addEventListener("click", async (e) => {
      e.preventDefault();
      const data = {
        title: "Doorbell — 世界のどこかのドアをノックする",
        text: "世界中のドアが浮かぶ地図SNS。ノックして、見知らぬ誰かの今と出会おう。",
        url: location.href,
      };
      if (navigator.share) { try { await navigator.share(data); } catch {} }
      else {
        try { await navigator.clipboard.writeText(location.href); toast("URLをコピーしました 📋", "🔗", "success"); } catch {}
      }
    });

    // map
    initMap();

    // hero stats
    setTimeout(updateHeroStats, 600);
    updateBadges();

    // welcome toast
    setTimeout(() => {
      if (state.doors.length === 0) {
        toast("世界中のドアを、まずはノックしてみよう 🚪", "👋");
      }
    }, 2200);

    // periodic gentle increment of seed knock counts (illusion of liveness)
    setInterval(() => {
      const d = window.SEED_DOORS[(Math.random()*window.SEED_DOORS.length)|0];
      d.knocks = (d.knocks || 0) + Math.floor(Math.random()*3);
      // every now and then, simulate a knock on user's door
      if (state.doors.length > 0 && Math.random() < 0.25) {
        const myDoor = state.doors[(Math.random()*state.doors.length)|0];
        simulateIncomingKnock(myDoor);
      }
    }, 45000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else { init(); }
})();
