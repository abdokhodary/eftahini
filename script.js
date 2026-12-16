/* =========================================================
   script.js — كل التفاعل والأنيميشن
   (الكلام والتواريخ مش هنا، هما في data.js)
   ========================================================= */
"use strict";

/* ---------- اختصارات صغيرة ---------- */
const $ = (sel) => document.querySelector(sel);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => Math.random() * (max - min) + min;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// شكل القلب اللي على ختم الشمع
const HEART_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>';

// بيبدّل {herName} و {myName} بالأسامي الحقيقية
function fillNames(text) {
  return String(text || "")
    .replace(/\{herName\}/g, SITE.herName)
    .replace(/\{myName\}/g, SITE.myName);
}

/* =========================================================
   1) حفظ الظروف اللي اتفتحت (localStorage جوه try/catch)
   ========================================================= */
const STORAGE_KEY = "eftahini_opened_v1";

function loadOpened() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch (e) {
    return new Set(); // لو المتصفح مانع التخزين، نكمل عادي
  }
}
function saveOpened() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...opened]));
  } catch (e) {
    /* مش مشكلة لو محفظش */
  }
}
const opened = loadOpened();

/* =========================================================
   2) حسابات التواريخ (عيد الميلاد والفرح)
   ========================================================= */

// بيحوّل "2027-05-20" لتاريخ بتوقيت الموبايل نفسه
function parseLocalDate(str) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(str || "").trim());
  if (!m) return null;
  return new Date(+m[1], +m[2] - 1, +m[3]);
}

// بيرجع: هل الظرف مقفول؟ ولو مقفول، بيتفتح إمتى؟
function getLockInfo(env, now) {
  if (SITE.testMode) return { locked: false };

  if (env.type === "birthday") {
    const { day, month } = SITE.birthday;
    const isToday = now.getMonth() + 1 === month && now.getDate() === day;
    if (isToday) return { locked: false };
    let target = new Date(now.getFullYear(), month - 1, day);
    if (target <= now) target = new Date(now.getFullYear() + 1, month - 1, day);
    return { locked: true, target, label: `هيتفتح يوم ${day}/${month}` };
  }

  if (env.type === "wedding") {
    const wedding = parseLocalDate(SITE.weddingDate);
    if (!wedding) return { locked: true, target: null, label: "قريب أوي 🤍" };
    // بيتفتح من أول اليوم اللي قبل الفرح
    const unlock = new Date(wedding.getFullYear(), wedding.getMonth(), wedding.getDate() - 1);
    if (now >= unlock) return { locked: false };
    return {
      locked: true,
      target: unlock,
      label: `هيتفتح يوم ${unlock.getDate()}/${unlock.getMonth() + 1}/${unlock.getFullYear()}`,
    };
  }

  return { locked: false };
}

// بيكتب الوقت الباقي: "172 يوم 05:12:44"
function countdownHTML(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n) => String(n).padStart(2, "0");
  const days = d > 0 ? `${d} ${d >= 3 && d <= 10 ? "أيام" : "يوم"} ` : "";
  return `باقي ${days}<span class="cd-time" dir="ltr">${pad(h)}:${pad(m)}:${pad(sec)}</span>`;
}

/* =========================================================
   3) رسم الظروف على الشاشة
   ========================================================= */
const grid = $("#grid");
const cards = new Map(); // id → { env, card, lastStatus }

function buildEnvelope(env, index) {
  const card = document.createElement("div");
  card.className = "env-card" + (env.theme ? " theme-" + env.theme : "");
  card.style.setProperty("--i", index);
  card.dataset.id = env.id;
  card.setAttribute("role", "button");
  card.setAttribute("tabindex", "0");
  card.setAttribute("aria-label", env.title);

  card.innerHTML = `
    <div class="envelope">
      <div class="env-back"></div>
      <div class="env-paper"></div>
      <div class="env-front"></div>
      <div class="env-flap"></div>
      <div class="env-seal"></div>
      <div class="env-label">
        <span class="env-emoji"></span>
        <span class="env-title"></span>
      </div>
    </div>
    <div class="env-status"></div>`;

  // textContent عشان الكلام يتكتب زي ما هو
  card.querySelector(".env-emoji").textContent = env.emoji;
  card.querySelector(".env-title").textContent = env.title;

  card.addEventListener("click", () => onEnvelopeClick(env, card));
  card.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onEnvelopeClick(env, card);
    }
  });

  grid.appendChild(card);
  cards.set(env.id, { env, card, lastStatus: null, lastLocked: null });
}

// بيحدّث حالة كل ظرف (مقفول / اتفتح / عدّاد) — بيشتغل كل ثانية
function updateStatuses() {
  const now = new Date();
  cards.forEach((item) => {
    const { env, card } = item;
    const info = getLockInfo(env, now);
    const isOpened = opened.has(env.id);

    let status = "";
    if (info.locked) {
      status = `<span class="pill pill-lock">🔒 ${info.label}</span>`;
      if (info.target) status += `<span class="countdown">${countdownHTML(info.target - now)}</span>`;
    } else if (isOpened) {
      status = `<span class="pill pill-open">اتفتح 🤍</span>`;
    } else if (getPassword(env)) {
      status = `<span class="pill pill-secret">محتاج كلمة سر 🤫</span>`;
    }

    if (status !== item.lastStatus) {
      card.querySelector(".env-status").innerHTML = status;
      item.lastStatus = status;
    }

    if (info.locked !== item.lastLocked) {
      card.classList.toggle("is-locked", info.locked);
      card.querySelector(".env-seal").innerHTML = info.locked ? '<span class="lock">🔒</span>' : HEART_SVG;
      item.lastLocked = info.locked;
    }
    card.classList.toggle("is-opened", isOpened && !info.locked);
  });

  const total = ENVELOPES.length;
  const count = ENVELOPES.filter((e) => opened.has(e.id)).length;
  $("#progress").textContent = count === 0 ? `${total} ظروف مستنيينك 💌` : `فتحتي ${count} من ${total} 💌`;
}

/* =========================================================
   4) فتح الظرف
   ========================================================= */
let busy = false; // عشان ميتفتحش ظرفين مع بعض
let currentCard = null;

async function onEnvelopeClick(env, card) {
  if (busy) return;

  const info = getLockInfo(env, new Date());
  if (info.locked) {
    shake(card);
    showToast(info.target ? `لسه بدري يا قلبي 🤍 ${info.label}` : "لسه بدري... قريب أوي 🤍");
    return;
  }

  // الظرف السري: لو اتفتح قبل كده مش هيطلب كلمة السر تاني
  // أي ظرف ليه كلمة سر: بيطلبها كل مرة، ومش بيتفتح غير لما تتكتب صح
  if (getPassword(env)) {
    openPasswordModal(env, card);
    return;
  }

  await openEnvelope(env, card);
}

async function openEnvelope(env, card) {
  busy = true;
  currentCard = card;

  // 1. الغطا يتفتح والجواب يطلع لفوق
  card.classList.add("opening");
  const rect = card.querySelector(".envelope").getBoundingClientRect();
  burstHearts(rect.left + rect.width / 2, rect.top + rect.height / 2, 22);

  await wait(reduceMotion ? 100 : 950);

  // 2. الجواب يتفرد في النافذة
  showLetter(env);

  // 3. نعلّم إنه اتفتح
  opened.add(env.id);
  saveOpened();
  updateStatuses();

  if (env.type === "birthday") celebrate();
  busy = false;
}

/* =========================================================
   5) نافذة الجواب
   ========================================================= */
const letterModal = $("#letterModal");
const letter = $("#letter");

function showLetter(env) {
  // الثيم
  letter.className = "letter" + (env.theme ? " theme-" + env.theme : "");

  $("#letterEmoji").textContent = env.emoji;
  $("#letterTitle").textContent = env.title;
  $("#letterTo").textContent = `إلى ${SITE.herName} 🤍`;
  $("#letterBody").textContent = fillNames(env.message);
  $("#letterSign").textContent = `بحبك — ${SITE.myName}`;

  setupImage(env.image);
  setupVoice(env.voice);
  setupQuran(env);
  setupGallery(env);

  letter.scrollTop = 0;
  openModal(letterModal);
  // (بس لو الموقع مفتوح لوحده، مش جوه إطار)
  if (window.self === window.top) {
    try { history.pushState({ letter: true }, ""); } catch (e) {}
  }
  setTimeout(() => $("#letterClose").focus({ preventScroll: true }), 400);
}

async function closeLetter() {
  if (!letterModal.classList.contains("show")) return;
  stopVoice();
  closeLightbox();
  await closeModal(letterModal);
  if (currentCard) {
    currentCard.classList.remove("opening");
    currentCard.focus({ preventScroll: true });
    currentCard = null;
  }
}

// زرار الرجوع في الموبايل يقفل الجواب بدل ما يخرج من الموقع
window.addEventListener("popstate", () => {
  if (letterModal.classList.contains("show")) closeLetter();
});
function requestCloseLetter() {
  if (history.state && history.state.letter) history.back(); // هيشغّل popstate
  else closeLetter();
}

$("#letterClose").addEventListener("click", requestCloseLetter);
letterModal.querySelector("[data-close]").addEventListener("click", requestCloseLetter);

// فتح وقفل أي نافذة
function openModal(modal) {
  modal.classList.remove("closing");
  modal.classList.add("show");
  modal.setAttribute("aria-hidden", "false");
  document.body.classList.add("no-scroll");
}
async function closeModal(modal) {
  modal.classList.add("closing");
  await wait(330);
  modal.classList.remove("show", "closing");
  modal.setAttribute("aria-hidden", "true");
  document.body.classList.remove("no-scroll");
}

document.addEventListener("keydown", (e) => {
  if (lightbox.classList.contains("show")) {
    if (e.key === "Escape") closeLightbox();
    else if (e.key === "ArrowLeft") stepLightbox(1);   // عربي: اللي بعدها على الشمال
    else if (e.key === "ArrowRight") stepLightbox(-1);
    return;
  }
  if (e.key !== "Escape") return;
  if (pwModal.classList.contains("show")) closePasswordModal();
  else if (letterModal.classList.contains("show")) requestCloseLetter();
});

/* ---------- الصورة (بتستخبى لو مش موجودة) ---------- */
const photo = $("#letterPhoto");
const photoImg = $("#letterImg");

function setupImage(src) {
  photo.hidden = true;
  photoImg.onload = null;
  photoImg.onerror = null;
  photoImg.removeAttribute("src");
  if (!src) return;
  photoImg.onload = () => { photo.hidden = false; };
  photoImg.onerror = () => { photo.hidden = true; };
  photoImg.src = src;
}

/* ---------- معرض الصور (والفيديوهات) ---------- */
const gallery = $("#gallery");
const galleryGrid = $("#galleryGrid");
const galleryCount = $("#galleryCount");
let galleryFor = null; // الظرف اللي المعرض متبني له دلوقتي

// امتدادات الفيديو اللي بندوّر عليها لو رقم مالوش صورة: p (37).mp4 مثلًا
const VIDEO_EXTS = ["mp4", "MP4", "mov", "MOV"];

// بيطلّع مسارات الصور: gallery/p (1).jpg ... لحد العدد المكتوب
function galleryFiles(g) {
  const folder = g.folder || "images/gallery";
  if (Array.isArray(g.files)) return g.files.map((f) => folder + "/" + f); // أو قايمة أسامي بإيدك
  const pattern = g.pattern || "p ({n}).jpg";
  const list = [];
  for (let i = 1; i <= (g.count || 0); i++) list.push(folder + "/" + pattern.replace("{n}", i));
  return list;
}

function updateGalleryCount() {
  const tiles = galleryTiles();
  gallery.hidden = tiles.length === 0; // لو مفيش ولا حاجة موجودة، المعرض كله يستخبى
  const videos = tiles.filter((t) => t.classList.contains("is-video")).length;
  const photos = tiles.length - videos;
  galleryCount.textContent = videos
    ? `${photos} صورة و ${videos} فيديو لينا 🤍`
    : `${photos} صورة لينا 🤍`;
}

// لو الصورة مش موجودة، نشوف هل في فيديو بنفس الرقم (p (37).mp4 مثلًا)
// بنسأل السيرفر "الملف موجود؟" من غير ما نحمّله، عشان الآيفون مابيحمّلش الفيديو لوحده
async function tryAsVideo(tile, src) {
  const base = src.replace(/\.[^./]+$/, "");
  for (const ext of VIDEO_EXTS) {
    const url = encodeURI(base + "." + ext);
    try {
      const res = await fetch(url, { method: "HEAD", cache: "no-store" });
      if (res.ok) { makeVideoTile(tile, url); return; }
    } catch (e) { /* نجرّب الامتداد اللي بعده */ }
  }
  tile.remove(); // لا صورة ولا فيديو = المربع يستخبى
  updateGalleryCount();
}

function makeVideoTile(tile, url) {
  tile.classList.add("loaded", "is-video");
  tile.dataset.video = url;
  tile.setAttribute("aria-label", "شغّلي الفيديو");
  // أول فريم من الفيديو كصورة (لو المتصفح بيعرضه، ولو لأ بيفضل الشكل الجاهز وعليه ▶)
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "metadata";
  video.src = url + "#t=0.1";
  const old = tile.querySelector("img, video");
  if (old) old.replaceWith(video); else tile.appendChild(video);
  updateGalleryCount();
}

function setupGallery(env) {
  if (!env.gallery) { gallery.hidden = true; return; }
  if (galleryFor === env.id) { updateGalleryCount(); return; } // متبني قبل كده، منبنيهوش تاني
  galleryFor = env.id;
  galleryGrid.innerHTML = "";
  galleryFiles(env.gallery).forEach((src, i) => {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "g-tile";
    tile.setAttribute("aria-label", `افتحي صورة ${i + 1}`);
    const img = document.createElement("img");
    img.loading = "lazy";   // الصور بتتحمّل وهي بتنزل بس، عشان الموقع يفضل سريع
    img.decoding = "async";
    img.alt = "";
    img.addEventListener("load", () => tile.classList.add("loaded"));
    img.addEventListener("error", () => tryAsVideo(tile, src)); // مش صورة؟ يمكن فيديو
    img.src = encodeURI(src);
    tile.appendChild(img);
    tile.addEventListener("click", () => {
      if (!tile.classList.contains("loaded")) return; // لسه بيتحمّل
      openLightbox(tile);
    });
    galleryGrid.appendChild(tile);
  });
  updateGalleryCount();
}

/* ---------- عرض الصورة / الفيديو كبير ---------- */
const lightbox = $("#lightbox");
const lbImg = $("#lbImg");
const lbVideo = $("#lbVideo");
const lbCounter = $("#lbCounter");
let lbIndex = 0;
let lbDir = 1;
const galleryTiles = () => [...galleryGrid.children];
const viewableTiles = () => galleryTiles().filter((t) => t.classList.contains("loaded"));

function openLightbox(tile) {
  lbIndex = viewableTiles().indexOf(tile);
  lbDir = 1;
  showLightboxImage();
  lightbox.classList.add("show");
  lightbox.setAttribute("aria-hidden", "false");
}
function closeLightbox() {
  stopLightboxVideo();
  lightbox.classList.remove("show");
  lightbox.setAttribute("aria-hidden", "true");
}
function stopLightboxVideo() {
  if (!lbVideo.paused) lbVideo.pause();
  lbVideo.removeAttribute("src");
  lbVideo.load();
  lbVideo.hidden = true;
}
function showLightboxImage() {
  const tiles = viewableTiles();
  if (!tiles.length) { closeLightbox(); return; }
  lbIndex = (lbIndex + tiles.length) % tiles.length; // بعد الأخيرة يرجع للأولى
  const tile = tiles[lbIndex];
  stopLightboxVideo();
  if (tile.classList.contains("is-video")) {
    lbImg.hidden = true;
    lbImg.removeAttribute("src");
    lbVideo.hidden = false;
    lbVideo.src = tile.dataset.video;
    lbVideo.play().catch(() => {}); // لو الموبايل منع التشغيل لوحده، هي تدوس ▶
  } else {
    lbImg.hidden = false;
    lbImg.src = tile.querySelector("img").src;
  }
  lbCounter.textContent = `${lbIndex + 1} / ${tiles.length}`;
  // نحمّل الصور اللي قبلها واللي بعدها من دلوقتي عشان التقليب يبقى سريع
  [lbIndex + 1, lbIndex - 1].forEach((i) => {
    const t = tiles[(i + tiles.length) % tiles.length];
    const im = t && t.querySelector("img");
    if (im) new Image().src = im.src;
  });
}
function stepLightbox(dir) {
  lbDir = dir;
  lbIndex += dir;
  showLightboxImage();
}
// لو صورة طلعت مش موجودة وهي بتقلّب: نشيلها ونروح للي بعدها
lbImg.addEventListener("error", () => {
  if (!lightbox.classList.contains("show") || lbImg.hidden || !lbImg.getAttribute("src")) return;
  const t = viewableTiles()[lbIndex];
  if (t) t.remove();
  updateGalleryCount();
  if (lbDir < 0) lbIndex--;
  showLightboxImage();
});
// المزيكا تقف وهي بتتفرج على فيديو، وترجع بعده
lbVideo.addEventListener("play", syncMusicSoon);
lbVideo.addEventListener("pause", syncMusicSoon);
lbVideo.addEventListener("ended", syncMusicSoon);
function syncMusicSoon() { if (typeof syncMusic === "function") syncMusic(); }

$("#lbNext").addEventListener("click", () => stepLightbox(1));
$("#lbPrev").addEventListener("click", () => stepLightbox(-1));
$("#lbClose").addEventListener("click", closeLightbox);
lightbox.addEventListener("click", (e) => { if (e.target === lightbox) closeLightbox(); });

// السحب بالصباع: يمين = اللي بعدها (عشان الموقع عربي)، شمال = اللي قبلها
let touchX = null;
lightbox.addEventListener("touchstart", (e) => { touchX = e.touches[0].clientX; }, { passive: true });
lightbox.addEventListener("touchend", (e) => {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  touchX = null;
  if (Math.abs(dx) > 45) stepLightbox(dx > 0 ? 1 : -1);
});

/* ---------- مشغّلات الصوت: الفويس + القرآن (بيستخبوا لو الملف مش موجود) ---------- */
const fmtTime = (t) => {
  if (!isFinite(t) || t < 0) t = 0;
  return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
};

// بيعمل مشغّل صوت شيك من عناصر الصفحة اللي اسمها بيبدأ بـ prefix
// (voice → #voice, #voiceAudio, #voiceBtn ... / quran → #quran, #quranAudio ...)
function makePlayer(prefix, playLabel, pauseLabel) {
  const box = $("#" + prefix);
  const audio = $("#" + prefix + "Audio");
  const btn = $("#" + prefix + "Btn");
  const fill = $("#" + prefix + "Fill");
  const time = $("#" + prefix + "Time");
  const bar = $("#" + prefix + "Bar");
  const player = { audio, src: "", autoplay: false };

  player.setup = (src, autoplay) => {
    player.stop();
    box.hidden = true;
    fill.style.width = "0%";
    time.textContent = "0:00";
    player.src = src || "";
    player.autoplay = !!autoplay;
    if (!player.src) { audio.removeAttribute("src"); return; }
    audio.src = player.src;
    audio.load();
  };
  player.stop = () => {
    player.autoplay = false;
    if (!audio.paused) audio.pause();
    try { audio.currentTime = 0; } catch (e) {}
  };

  // لما الملف يتحمّل بنجاح، المشغّل يظهر (ولو مطلوب يشتغل لوحده، يشتغل)
  audio.addEventListener("loadedmetadata", () => {
    if (!player.src) return;
    box.hidden = false;
    time.textContent = fmtTime(audio.duration);
    if (player.autoplay) {
      player.autoplay = false;
      audio.play().catch(() => {}); // لو الموبايل منعه، هي تدوس ▶ بنفسها
    }
  });
  // لو الملف مش موجود، يفضل مستخبي
  audio.addEventListener("error", () => { box.hidden = true; });

  btn.addEventListener("click", () => (audio.paused ? audio.play().catch(() => {}) : audio.pause()));
  audio.addEventListener("play", () => {
    btn.textContent = "❚❚";
    btn.classList.add("playing");
    btn.setAttribute("aria-label", pauseLabel);
    players.forEach((p) => { if (p !== player && !p.audio.paused) p.audio.pause(); }); // صوت واحد بس في المرة
    syncMusic();
  });
  audio.addEventListener("pause", () => {
    btn.textContent = "▶";
    btn.classList.remove("playing");
    btn.setAttribute("aria-label", playLabel);
    syncMusic();
  });
  audio.addEventListener("ended", () => {
    fill.style.width = "0%";
    time.textContent = fmtTime(audio.duration);
  });
  audio.addEventListener("timeupdate", () => {
    const d = audio.duration;
    if (!isFinite(d) || d <= 0) return;
    fill.style.width = (audio.currentTime / d) * 100 + "%";
    time.textContent = fmtTime(d - audio.currentTime);
  });
  // الدوس على الشريط يقدّم أو يرجّع (من اليمين للشمال)
  bar.addEventListener("pointerdown", (e) => {
    const d = audio.duration;
    if (!isFinite(d) || d <= 0) return;
    const r = bar.getBoundingClientRect();
    audio.currentTime = Math.min(1, Math.max(0, (r.right - e.clientX) / r.width)) * d;
  });

  return player;
}

const voicePlayer = makePlayer("voice", "شغّلي الفويس", "وقّفي الفويس");
const quranPlayer = makePlayer("quran", "شغّلي القرآن", "وقّفي القرآن");
const players = [voicePlayer, quranPlayer];

function setupVoice(src) { voicePlayer.setup(src); }
function setupQuran(env) {
  $("#quranLabel").textContent = env.quranLabel || "📖 قرآن قبل النوم";
  quranPlayer.setup(env.quran, env.quranAutoplay !== false);
}
function stopVoice() { players.forEach((p) => p.stop()); }

/* =========================================================
   6) الظرف السري (كلمة السر)
   ========================================================= */
const pwModal = $("#pwModal");
const pwForm = $("#pwForm");
const pwInput = $("#pwInput");
const pwMsg = $("#pwMsg");
let pwTarget = null;

// كلمة سر الظرف: الظرف السري بياخدها من SITE، وأي ظرف تاني من password بتاعه
function getPassword(env) {
  if (env.password) return String(env.password);
  if (env.type === "secret") return String(SITE.secretPassword);
  return "";
}

// بيوحّد شكل الكلام عشان "12-7-2026" و "12/07/2026" و "١٢/٧/٢٠٢٦" يتقبلوا زي "12/7/2026"
function normalizePw(text) {
  return String(text)
    .trim()
    .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))   // أرقام عربي → إنجليزي
    .replace(/[\s\-.\\_]+/g, "/")                       // أي فاصل → /
    .replace(/(^|\/)0+(\d)/g, "$1$2")                     // 07 → 7
    .toLowerCase();
}

function openPasswordModal(env, card) {
  pwTarget = { env, card };
  const pw = getPassword(env);
  // لو كلمة السر أرقام بس، يظهر كيبورد الأرقام، غير كده يظهر الكيبورد العادي
  pwInput.setAttribute("inputmode", /^\d+$/.test(pw) ? "numeric" : "text");
  $("#pwTitle").textContent = env.passwordTitle || "الظرف ده محتاج كلمة سر";
  $("#pwHint").textContent = env.passwordHint || "لو عرفتي السر... هتعرفي اللي جوه 🤍";
  pwInput.value = "";
  pwMsg.textContent = "";
  openModal(pwModal);
  setTimeout(() => pwInput.focus(), 250);
}
function closePasswordModal() {
  pwTarget = null;
  return closeModal(pwModal);
}

pwForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!pwTarget) return;
  const guess = normalizePw(pwInput.value);
  const answer = normalizePw(getPassword(pwTarget.env));

  if (guess && guess === answer) {
    pwMsg.textContent = "صح 🤍";
    const { env, card } = pwTarget;
    pwInput.blur();
    await wait(350);
    await closePasswordModal();
    openEnvelope(env, card);
  } else {
    pwMsg.textContent = "حاولي تاني 😌";
    pwInput.value = "";
    pwForm.classList.remove("shake");
    void pwForm.offsetWidth; // عشان الاهتزاز يشتغل كل مرة
    pwForm.classList.add("shake");
    if (navigator.vibrate) navigator.vibrate(120);
  }
});
pwForm.addEventListener("animationend", () => pwForm.classList.remove("shake"));
$("#pwClose").addEventListener("click", closePasswordModal);
pwModal.querySelector("[data-close]").addEventListener("click", closePasswordModal);

/* =========================================================
   7) المزيكا اللي في الخلفية
   ========================================================= */
const music = $("#bgMusic");
const musicBtn = $("#musicBtn");
const MUSIC_VOLUME = 0.35;
let musicWanted = false; // هي عايزة المزيكا شغالة ولا لأ

music.src = SITE.music || "music.mp3";
music.volume = MUSIC_VOLUME;

function setMusicUI(playing) {
  musicBtn.classList.toggle("playing", playing);
  musicBtn.classList.toggle("muted", !playing);
  musicBtn.setAttribute("aria-label", playing ? "إيقاف المزيكا" : "تشغيل المزيكا");
}

function startMusic() {
  musicWanted = true;
  if (!quranPlayer.audio.paused) { setMusicUI(true); return; } // مستنية القرآن يخلص
  const p = music.play();
  if (p && p.then) {
    p.then(() => { musicBtn.hidden = false; setMusicUI(true); })
     .catch(() => {
       // لو الملف مش موجود الزرار يستخبى، لو المتصفح منعه الزرار يفضل عشان تشغله بإيدها
       if (music.error) musicBtn.hidden = true;
       else { musicBtn.hidden = false; setMusicUI(false); musicWanted = false; }
     });
  }
}
function stopMusic() {
  musicWanted = false;
  music.pause();
  setMusicUI(false);
}
musicBtn.addEventListener("click", () => (musicWanted ? stopMusic() : startMusic()));
music.addEventListener("error", () => { musicBtn.hidden = true; });

// المزيكا بتتظبط حسب اللي شغال:
// القرآن شغال → المزيكا تقف خالص احترامًا / الفويس شغال → صوتها يوطى / مفيش حاجة → ترجع عادي
function syncMusic() {
  if (!musicWanted) return;
  const quranOn = !quranPlayer.audio.paused;
  const voiceOn = !voicePlayer.audio.paused;
  const videoOn = !lbVideo.hidden && !lbVideo.paused && !lbVideo.muted;
  if (quranOn || videoOn) {
    music.pause();
  } else {
    music.volume = voiceOn ? 0.06 : MUSIC_VOLUME;
    if (music.paused) music.play().catch(() => {});
  }
}

/* =========================================================
   8) المؤثرات: قلوب، كونفيتي، بالونات، اهتزاز، رسالة صغيرة
   ========================================================= */

// خلفية القلوب اللي بتطير ببطء
function makeBackgroundHearts() {
  if (reduceMotion) return;
  const box = $("#bgHearts");
  const count = window.innerWidth < 640 ? 14 : 24;
  const shapes = ["❤", "♥", "🤍", "♡"];
  for (let i = 0; i < count; i++) {
    const h = document.createElement("span");
    h.className = "bg-heart";
    h.textContent = pick(shapes);
    h.style.left = rand(0, 100) + "%";
    h.style.setProperty("--size", rand(10, 26).toFixed(0) + "px");
    h.style.setProperty("--dur", rand(16, 32).toFixed(1) + "s");
    h.style.setProperty("--delay", (-rand(0, 30)).toFixed(1) + "s");
    h.style.setProperty("--o", rand(0.15, 0.45).toFixed(2));
    box.appendChild(h);
  }
}

// قلوب بتنفجر من نقطة معينة
function burstHearts(x, y, count = 18) {
  if (reduceMotion) return;
  const shapes = ["❤️", "💖", "💗", "💕", "🤍", "💘"];
  for (let i = 0; i < count; i++) {
    const h = document.createElement("span");
    h.className = "burst-heart";
    h.textContent = pick(shapes);
    const angle = rand(0, Math.PI * 2);
    const dist = rand(70, 180);
    h.style.left = x + "px";
    h.style.top = y + "px";
    h.style.setProperty("--dx", Math.cos(angle) * dist + "px");
    h.style.setProperty("--dy", Math.sin(angle) * dist - 60 + "px");
    h.style.setProperty("--r", rand(-60, 60) + "deg");
    h.style.setProperty("--s", rand(14, 28) + "px");
    h.style.setProperty("--d", rand(0.9, 1.5) + "s");
    h.addEventListener("animationend", () => h.remove());
    document.body.appendChild(h);
  }
}

// احتفال عيد الميلاد: كونفيتي وبالونات
function celebrate() {
  if (reduceMotion) return;
  const colors = ["#c8243b", "#f7c6d0", "#c9a24a", "#ecd593", "#e5849b", "#ffffff", "#f6d27c"];
  for (let i = 0; i < 110; i++) {
    const c = document.createElement("div");
    c.className = "confetti";
    c.style.left = rand(0, 100) + "vw";
    c.style.background = pick(colors);
    c.style.setProperty("--d", rand(2.8, 5) + "s");
    c.style.setProperty("--delay", rand(0, 1.2) + "s");
    c.style.setProperty("--drift", rand(-80, 80) + "px");
    c.style.setProperty("--spin", rand(360, 1080) + "deg");
    if (Math.random() < 0.3) c.style.borderRadius = "50%";
    c.addEventListener("animationend", () => c.remove());
    document.body.appendChild(c);
  }
  const balloons = ["🎈", "🎈", "🎈", "🎉", "💖"];
  for (let i = 0; i < 12; i++) {
    const b = document.createElement("div");
    b.className = "balloon";
    b.textContent = pick(balloons);
    b.style.left = rand(2, 90) + "vw";
    b.style.setProperty("--s", rand(34, 58) + "px");
    b.style.setProperty("--d", rand(5, 8) + "s");
    b.style.setProperty("--delay", rand(0, 1.8) + "s");
    b.style.setProperty("--sway", rand(-40, 40) + "px");
    b.addEventListener("animationend", () => b.remove());
    document.body.appendChild(b);
  }
}

function shake(el) {
  el.classList.remove("shake");
  void el.offsetWidth;
  el.classList.add("shake");
  el.addEventListener("animationend", () => el.classList.remove("shake"), { once: true });
}

let toastTimer = null;
function showToast(text) {
  const t = $("#toast");
  t.textContent = text;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2800);
}

/* =========================================================
   9) البداية: شاشة الترحيب وزرار "ادخلي"
   ========================================================= */
function init() {
  $("#welcomeName").textContent = SITE.herName;
  $("#welcomeLine").textContent = SITE.welcomeLine;
  $("#siteSub").textContent = `لـ ${SITE.herName}، من ${SITE.myName} 🤍`;
  $("#footer").textContent = `بحبك يا ${SITE.herName} — ${SITE.myName}`;

  ENVELOPES.forEach(buildEnvelope);
  updateStatuses();
  setInterval(updateStatuses, 1000); // العدّاد التنازلي
  makeBackgroundHearts();

  $("#enterBtn").addEventListener("click", (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    burstHearts(r.left + r.width / 2, r.top + r.height / 2, 16);
    startMusic(); // المزيكا بتشتغل بس بعد الدوس على "ادخلي"
    $("#welcome").classList.add("hide");
    $("#main").classList.add("show");
    $("#main").setAttribute("aria-hidden", "false");
  });

  // عشان يشتغل كتطبيق وبدون نت بعد أول مرة (اختياري)
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}

init();
