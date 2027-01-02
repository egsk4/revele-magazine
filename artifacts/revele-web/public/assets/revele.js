"use strict";

const API = "https://revele-magazine.onrender.com";
let _featuredLoaded = false;
let featureView = 0;
let adminToken = null, twoStep = false;
let adminFilter = "";
let adminDebounceTimer = null;
let adminPrevLoginTime = null;

const S = [...document.querySelectorAll("section")];
const up = { opencall: "issue", "featured-detail": "featured", faq: "submit", contact: "", press: "" },
  alias = { legal: "terms", account: "status" };

let initialRouteDone = false;
function pathFor(k) {
  return ["home","offline"].includes(k) ? "/" : k === "issue" ? "/issues" : "/" + k;
}
function setPath(path) {
  if (location.pathname !== path) history.pushState(null, "", path);
}
function setMenu(open) {
  document.getElementById("navigation").classList.toggle("expanded", open);
  const toggle = document.getElementById("menu-toggle");
  toggle.setAttribute("aria-expanded", String(open));
  toggle.textContent = open ? "Close" : "Menu";
}
document.getElementById("menu-toggle").onclick = (e) =>
  setMenu(e.currentTarget.getAttribute("aria-expanded") !== "true");
document.addEventListener("click", (e) => {
  if (!e.target.closest("header")) setMenu(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && document.getElementById("navigation").classList.contains("expanded")) {
    setMenu(false);
    document.getElementById("menu-toggle").focus();
  }
});
function go(k) {
  featureView++;
  setMenu(false);
  if (!document.getElementById("p-" + k)) k = "home";
  if (k !== "admin" && (hiddenPages.has(k === "featured-detail" ? "featured" : k) || k==="offline")) {
    k = publication.fallback();
    history.replaceState(null, "", pathFor(k));
  }
  if (k === "admin" && publication.previewing) publication.endPreview();
  closeLightbox();
  if(closeModal()===false){history.replaceState(null,"","/admin");return}
  if (!document.getElementById("p-" + k)) k = "home";
  if (k !== "featured-detail") setPath(pathFor(k));
  S.forEach((s) => (s.hidden = s.id !== "p-" + k));
  document
    .querySelectorAll("nav a")
    .forEach((a) =>
      a.pathname === pathFor(up[k] || k)
        ? a.setAttribute("aria-current", "page")
        : a.removeAttribute("aria-current"),
    );
  if (k === "home" && !hiddenPages.has("featured")) window.homePicks?.load();
  if (k === "featured") loadFeatured();
  const title =
    { home: "Visual Arts Magazine", opencall: "Open Call", "featured-detail": "Featured", faq: "FAQ" }[k] ||
    k[0].toUpperCase() + k.slice(1);
  if (initialRouteDone) document.title = k === "opencall" ? "Second Skin — RÉVÈLE Issue 02" : k === "issue" ? "Issues — RÉVÈLE" : title + " — Révèle";
  publication.visit(k);
  if (k === "issue" || k === "home") window.printEdition?.publicLoad();
  members.visit(k);
  initialRouteDone = true;
  scrollTo(0, 0);
  prog();
  enter();
}
function route() {
  const path = (location.hash.slice(1) || location.pathname.slice(1)).replace(/\/+$/, "");
  if (location.hash) history.replaceState(null, "", "/");
  if (/^featured\/[^/]+$/.test(path)) {
    try {
      return viewFeatured(decodeURIComponent(path.slice(9)));
    } catch {
      return go("featured");
    }
  }
  go(path === "issues" ? "issue" : alias[path] || path || "home");
}
document.addEventListener("click", (e) => {
  const a = e.target.closest('a[href^="/"]');
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target)
    return;
  e.preventDefault();
  setPath(a.pathname);
  route();
});
addEventListener("popstate", route);
addEventListener("hashchange", route);
let scrollFrame = 0;
addEventListener("scroll", () => {
  if (!scrollFrame) scrollFrame = requestAnimationFrame(() => { scrollFrame = 0; prog(); });
}, { passive: true });
function prog() {
  const h = document.documentElement.scrollHeight - innerHeight;
  document.getElementById("bar").style.transform = "scaleX(" + (h > 0 ? Math.max(0, scrollY / h) : 0) + ")";
  document.querySelector("header").classList.toggle("scrolled", scrollY > 24);
}
const theme = document.getElementById("theme-toggle");
theme.onclick = () => {
  const d = document.documentElement;
  d.dataset.theme = d.dataset.theme === "light" ? "dark" : "light";
  theme.textContent = d.dataset.theme === "light" ? "Dark mode" : "Light mode";
};

const $ = (q) => document.querySelector(q);
const calm = matchMedia("(prefers-reduced-motion:reduce)").matches;
const coverButtons = [...document.querySelectorAll(".frames button")];
const covers = [...document.querySelectorAll(".cover-art img")];
const pad = (n) => String(n).padStart(2, "0");
let plate = 0;
function showPlate(index) {
  plate = (index + coverButtons.length) % coverButtons.length;
  coverButtons.forEach((button, i) => {
    button.setAttribute("aria-pressed", String(i === plate));
    covers[i].classList.toggle("selected", i === plate);
    covers[i].setAttribute("aria-hidden", String(i !== plate));
  });
  $("#plate").textContent = pad(plate + 1) + " / " + pad(coverButtons.length);
}
coverButtons.forEach((button, i) => {
  button.onclick = () => showPlate(i);
  button.onkeydown = (e) => {
    if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    showPlate(i + (e.key === "ArrowLeft" ? -1 : 1));
    coverButtons[plate].focus();
  };
});
let touch;
$(".cover").addEventListener("touchstart", (e) => {
  touch = e.touches.length === 1 ? e.touches[0] : null;
}, { passive: true });
$(".cover").addEventListener("touchend", (e) => {
  if (!touch) return;
  const dx = e.changedTouches[0].clientX - touch.clientX;
  const dy = e.changedTouches[0].clientY - touch.clientY;
  if (Math.abs(dx) > Math.max(50, Math.abs(dy) * 2)) showPlate(plate + (dx < 0 ? 1 : -1));
  touch = null;
});
$("#explore").onclick = () => {
  const target = [$("#home-selection"),$("#brief"),$(".specs"),$(".contact-print"),$("footer")].find(n=>n?.getClientRects().length);
  if (!target) return;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ behavior: calm ? "instant" : "smooth" });
};
document.querySelectorAll(".contact-print button").forEach((button, i) => {
  button.onclick = () => {
    _currentGallery = [...document.querySelectorAll(".contact-print img")].map((photo) => photo.src);
    openLightbox(i);
  };
});
const leaves = [...document.querySelectorAll(".leaf")];
let page = 0;
function turnPage(next) {
  page = Math.min(leaves.length, Math.max(0, next));
  $(".book").classList.toggle("open", page > 0);
  leaves.forEach((leaf, i) => {
    const turned = i < page;
    leaf.classList.toggle("turned", turned);
    leaf.style.zIndex = turned ? i + 1 : leaves.length - i;
    leaf.tabIndex = i === page || i === page - 1 ? 0 : -1;
    leaf.setAttribute("aria-label", turned ? "Previous page" : "Next page");
    leaf.onclick = () => turnPage(turned ? i : i + 1);
  });
  $("#book-position").value = page ? page + " / " + leaves.length : "Cover";
  $("#book-prev").disabled = page === 0;
  $("#book-next").disabled = page === leaves.length;
}
$("#book-prev").onclick = () => turnPage(page - 1);
$("#book-next").onclick = () => turnPage(page + 1);
turnPage(0);
$("#sf").addEventListener("input", () => {
  const f = [...document.querySelectorAll("#sf :is(input,textarea)[required]")],
    p = Math.round((f.filter((x) => x.value).length / f.length) * 100);
  $("#form-progress").style.setProperty("--p", p);
  $("#pct").textContent = p + "%";
});
let tm;
function say(m) {
  const t = $("#toast");
  t.textContent = m;
  t.classList.add("on");
  clearTimeout(tm);
  tm = setTimeout(() => t.classList.remove("on"), 1800);
}
function copy(x) {
  (navigator.clipboard ? navigator.clipboard.writeText(x) : Promise.reject()).then(
    () => say("Copied " + x),
    () => say("Could not copy. Select it by hand."),
  );
}
document.querySelectorAll("#p-contact a[href^=mailto]").forEach((l) => {
  const b = document.createElement("button");
  b.className = "copy";
  b.textContent = "Copy";
  b.setAttribute("aria-label", "Copy " + l.textContent);
  b.onclick = () => copy(l.textContent);
  l.after(b);
});
document.querySelectorAll(".sw span").forEach((c) => {
  c.tabIndex = 0;
  c.setAttribute("role", "button");
  c.onclick = () => copy(c.textContent);
  c.onkeydown = (e) => {
    if (e.key == "Enter") c.click();
  };
});
document.addEventListener("pointermove", (e) => {
  const g = e.target.closest(".go,button,details,dl div,.acc>div,.empty,.featured-detail-credits-box,.admin-row");
  if (!g) return;
  const r = g.getBoundingClientRect();
  g.style.setProperty("--mx", e.clientX - r.left + "px");
  g.style.setProperty("--my", e.clientY - r.top + "px");
});
const inp = $("#files"),
  dz = $(".drop"),
  sheet = $("#sheet");
let picked = [];
function tally() {
  const n = picked.length,
    mb = picked.reduce((s, f) => s + f.size, 0) / 1048576;
  $("#tally").textContent = n
    ? n +
      " of 6 to 20 images, " +
      mb.toFixed(1) +
      "MB of 1GB. " +
      (n < 6
        ? "Add " + (6 - n) + " more."
        : n > 20
          ? "Remove " + (n - 20) + "."
          : mb > 1024
            ? "Too large, remove some."
            : "Count and total are good.")
    : "No images yet.";
}
function add(list) {
  for (const f of list) {
    if (!/\.(jpe?g|png|tiff?)$/i.test(f.name)) {
      say("Skipped " + f.name + ": use JPG, TIFF or PNG");
      continue;
    }
    picked.push(f);
    const li = document.createElement("li"),
      ph = document.createElement("span"),
      t = document.createElement("span"),
      x = document.createElement("button");
    ph.className = "ph";
    t.textContent = f.name;
    x.type = "button";
    x.textContent = "Remove";
    x.setAttribute("aria-label", "Remove " + f.name);
    const big = f.size > 300 * 1048576;
    if (big) {
      t.textContent += " (over 300MB)";
      t.className = "bad";
    }
    if(f.key)ph.textContent="Uploaded";
    else if (/tiff?$/i.test(f.name)) ph.textContent = "TIFF, no preview";
    else {
      const im = new Image(),
        u = URL.createObjectURL(f);
      im.alt = "";
      im.onload = () => {
        const s = Math.min(im.naturalWidth, im.naturalHeight),
          l = Math.max(im.naturalWidth, im.naturalHeight);
        t.textContent += " · " + im.naturalWidth + " × " + im.naturalHeight;
        if (s < 2550 || l < 3300) {
          t.textContent += " (too small)";
          t.className = "bad";
        }
      };
      im.src = u;
      ph.append(im);
    }
    x.onclick = () => {
      picked.splice(picked.indexOf(f), 1);
      li.remove();
      tally(); void checkpoints.save();
    };
    li.append(ph, t, x);
    sheet.append(li);
  }
  tally();
}
inp.onchange = () => {
  add(inp.files); void checkpoints.save();
  inp.value = "";
};
dz.ondragover = (e) => {
  e.preventDefault();
  dz.classList.add("over-it");
};
dz.ondragleave = () => dz.classList.remove("over-it");
dz.ondrop = (e) => {
  e.preventDefault();
  dz.classList.remove("over-it");
  add(e.dataTransfer.files);void checkpoints.save();
};
const lp = document.createElement("dialog");
lp.id = "loupe";
lp.setAttribute("aria-label", "Enlarged photograph");
document.body.append(lp);
lp.onclick = () => lp.close();
document.addEventListener("click", (e) => {
  const i = e.target.closest(".wall figure img,.portrait figure img");
  if (!i) return;
  const c = new Image();
  c.src = i.src;
  c.alt = i.alt;
  lp.replaceChildren(c);
  lp.showModal();
});

const el = (t, p = {}, ...k) => {
  const e = Object.assign(document.createElement(t), p);
  e.append(...k);
  return e;
};
const io = new IntersectionObserver((es) =>
  es.forEach((e) => {
    if (e.isIntersecting) {
      e.target.classList.add("in");
      io.unobserve(e.target);
    }
  }),
);
document
  .querySelectorAll(".ledger>*,.wall>div,details,.acc>div,.split,.sw span,#p-contact dl div")
  .forEach((e, i) => {
    e.style.setProperty("--n", i % 4);
    e.classList.add("rv");
    io.observe(e);
  });
function enter() {
  if (calm) return;
  const section = document.querySelector("section:not([hidden])");
  if (!section || section.id === "p-admin") return;
  section.animate([{ opacity: 0.3, translate: "0 10px" }, { opacity: 1, translate: "0 0" }],
    { duration: 450, easing: "cubic-bezier(.22,1,.36,1)" });
  $("#thread").animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)", offset: .65 },
    { transform: "scaleX(1)", opacity: 0 }], { duration: 720, easing: "ease-in-out" });
}

let SUBMISSION_DEADLINE;
async function checkBackend() {
  const counter = $("#sub-counter");
  if (!counter || !counter.getClientRects().length) return;
  try {
    const res = await fetch(API + "/api/count", {signal:AbortSignal.timeout(8000)});
    if (!res.ok) throw Error();
    const { count } = await res.json();
    counter.textContent = count.toLocaleString("en");
    if (!calm)
      counter.animate(
        [
          { opacity: 0, translate: "0 8px" },
          { opacity: 1, translate: "0 0" },
        ],
        { duration: 600 },
      );
  } catch {
    $("#sub-counter").textContent = "—";
  }
}
let hiddenPages = new Set(["mood"]), visibilityReady = false;
function loadDeadline() {return publication.load();}
function checkDeadline() {publication.updateCall();}
function renderDeadline() {
  if (!SUBMISSION_DEADLINE || window.issueDesk?.issueKey(publication.live?.site?.issue) !== "02") {
    $("#oc-deadline-long").textContent = "To be announced";
    return;
  }
  const fmt = (month) =>
    SUBMISSION_DEADLINE.toLocaleDateString("en-GB", {
      day: "numeric",
      month,
      year: "numeric",
      timeZone: "Asia/Qatar",
    });
  const short = document.getElementById("oc-deadline-short"),
    long = document.getElementById("oc-deadline-long");
  if (short) short.textContent = fmt("short");
  if (long) long.textContent = fmt("long");
}

function updateCountdown() {
  if (SUBMISSION_DEADLINE === undefined) return;
  checkDeadline();
  $("#clock-label").hidden = !SUBMISSION_DEADLINE || !publication.isOpen();
  if (!publication.isOpen()) {
    if ($(".count").textContent !== publication.closedLabel()) $(".count").textContent = publication.closedLabel();
    return;
  }
  if (!SUBMISSION_DEADLINE) {
    $(".count").textContent = "Submissions open";
    return;
  }
  let s = Math.max(0, Math.ceil((SUBMISSION_DEADLINE - publication.now()) / 1000));
  const v = [(s / 86400) | 0, ((s / 3600) | 0) % 24, ((s / 60) | 0) % 60, s % 60];
  $(".count").replaceChildren(
    ...(s
      ? v.map((n, i) =>
          el(
            "span",
            {},
            String(n).padStart(2, "0"),
            el("small", { textContent: ["days", "hours", "mins", "secs"][i] }),
          ),
        )
      : [el("span", { textContent: "Submissions closed" })]),
  );
}


function copyText(txt) {
  navigator.clipboard.writeText(txt).then(() => alert("Copied to clipboard"));
}

const MAX_FILES = 20;
const MIN_FILES = 6;
const MAX_FILE_SIZE = 300 * 1024 * 1024; // 300MB per file
const MAX_TOTAL_SIZE = 1024 * 1024 * 1024; // 1GB total per submission
const ALLOWED_FILE_TYPES = new Set(["image/jpeg", "image/tiff", "image/png"]);

async function uploadFileToR2(file, onProgress) {
  const data = await members.request("upload", {filename:file.name,contentType:file.type,fileSize:file.size});

  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", data.uploadUrl);
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(Object.assign(new Error("Upload failed"),{retryable:[403,408,429].includes(xhr.status)||xhr.status>=500})));
    xhr.onerror = () => reject(Object.assign(new Error("Upload failed"),{retryable:true}));
    let timer;
    const arm=()=>{clearTimeout(timer);timer=setTimeout(()=>xhr.abort(),90000)};
    xhr.upload.addEventListener("progress",arm);
    xhr.onabort=xhr.ontimeout=()=>reject(Object.assign(new Error("Upload failed"),{retryable:true}));
    xhr.onloadend=()=>clearTimeout(timer);
    xhr.send(file);arm();
  });

  return data.fileKey;
}

// Safe retry: only an individual temporary upload, never an unconfirmed final submission.
async function uploadWithRetry(file, stillHere) {
  for (let attempt=0; attempt<3; attempt++) {
    if (!stillHere()) throw Error("Session changed");
    try { return await uploadFileToR2(file); }
    catch (error) {
      if (attempt===2 || !(error.retryable || [408,429,500,502,503,504].includes(error.status) || error.name==="TimeoutError" || error instanceof TypeError)) throw error;
      await new Promise(resolve=>setTimeout(resolve, 700*2**attempt+Math.random()*300));
    }
  }
}

async function submitForm() {
  if (!publication.isOpen() || publication.previewing || !members.username || $("#sf").inert) return;

  const name = document.getElementById("f-name").value.trim();
  const email = document.getElementById("f-email").value.trim();
  const insta = document.getElementById("f-insta").value.trim();
  const title = document.getElementById("f-title").value.trim();
  const credits = document.getElementById("f-credits").value.trim();
  const story = document.getElementById("f-story").value.trim();
  const issue = publication.issueLabel();
  const revision = publication.live?.revision;
  const files = picked.slice();
  const username = members.username;
  const statusEl = document.getElementById("f-status");
  const btn = document.getElementById("f-btn");
  const btnTxt = document.getElementById("f-btn-txt");
  const spin = document.getElementById("f-spin");
  const progressEl = document.getElementById("f-upload-progress");
  statusEl.className = "f-status";
  statusEl.textContent = "";
  if (!name || !email || !title || !credits) {
    statusEl.className = "f-status err";
    statusEl.textContent = "Please fill in all required fields.";
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    statusEl.className = "f-status err";
    statusEl.textContent = "Please enter a valid email address.";
    return;
  }
  if (!document.getElementById("agree").checked) {
    statusEl.className = "f-status err";
    statusEl.textContent = "Please agree to the Terms of Service and Privacy Policy to submit.";
    return;
  }
  if (files.length < MIN_FILES || files.length > MAX_FILES) {
    statusEl.className = "f-status err";
    statusEl.textContent = `Please select between ${MIN_FILES} and ${MAX_FILES} images.`;
    return;
  }
  for (const f of files) {
    if (!ALLOWED_FILE_TYPES.has(f.type)) {
      statusEl.className = "f-status err";
      statusEl.textContent = `"${f.name}" is not a JPG, TIFF, or PNG file.`;
      return;
    }
    if (f.size > MAX_FILE_SIZE) {
      statusEl.className = "f-status err";
      statusEl.textContent = `"${f.name}" exceeds the 300MB per-file limit.`;
      return;
    }
  }
  const totalSize = files.reduce((sum, f) => sum + f.size, 0);
  if (totalSize > MAX_TOTAL_SIZE) {
    statusEl.className = "f-status err";
    statusEl.textContent = "Total upload size exceeds 1GB. Please reduce your image sizes or count.";
    return;
  }

  $("#sf").inert = true;
  btn.disabled = true;
  btnTxt.textContent = "Uploading images…";
  spin.style.display = "block";
  progressEl.style.display = "block";
  try {
    const state=checkpoints.current;
    if(!state||state.owner!==username||!await checkpoints.save())throw Error("draft");
    const intent=state.intent;
    const stillHere=()=>members.username===username&&state===checkpoints.current;
    let data=state.pending ? await members.request("receipt",{intent}) : null;
    if(!data?.id){
      const fileKeys = new Array(files.length);
      // Two concurrent uploads keep slower devices responsive. Save every completed
      // batch even when another file fails, and preserve the photographer's ordering.
      for(let start=0;start<files.length;start+=2){
        if(!stillHere())throw Error("Session changed");
        const batch=files.slice(start,start+2);
        progressEl.textContent="Uploading "+(start+1)+"–"+(start+batch.length)+" of "+files.length+" images…";
        const results=await Promise.allSettled(batch.map(async (file)=>{
          let cached=state.files.get(file);
          if(cached&&cached.until>Date.now())return cached;
          if(file.key)throw Error("expired");
          const key=await uploadWithRetry(file,stillHere);
          return {key,until:Date.now()+23*3600000};
        }));
        if(!stillHere())throw Error("Session changed");
        for(let i=0;i<results.length;i++)if(results[i].status==="fulfilled"){
          const cached=results[i].value;state.files.set(batch[i],cached);fileKeys[start+i]=cached.key;
        }
        if(!await checkpoints.save())throw Error("draft");
        const failed=results.find(result=>result.status==="rejected");
        if(failed)throw failed.reason;
      }
      progressEl.textContent="Finalizing submission…";
      btnTxt.textContent="Sending…";
      state.pending=true;
      if(!stillHere()||!await checkpoints.save())throw Error("draft");
      try{
        data=await members.request("submit",{intent,username,name,email,instagram:insta,series:title,credits,story,issue,files:fileKeys,revision,consent:document.getElementById("agree").checked});
      }catch(err){
        if(!stillHere())throw err;
        const checkReceipt=()=>members.request("receipt",{intent}).catch(()=>null);
        data=await checkReceipt();
        if(!data?.id && (!err.status || err.status>=500)){
          progressEl.textContent="Checking whether your submission was received…";
          for(const delay of [1200,2500,5000]){
            if(!stillHere())throw err;
            await new Promise(resolve=>setTimeout(resolve,delay));
            if(!stillHere())throw err;
            data=await checkReceipt();
            if(data?.id)break;
          }
        }
        if(!data?.id){
          if(err.status===400||err.status===409){
            for(const file of files)state.files.delete(file);
          }
          throw err;
        }
      }
    }
    if(!data?.id||!stillHere()||!checkpoints.complete(state))return;
    statusEl.className = "f-status ok";
    publication.count("submitted");
    statusEl.textContent = data.message+" ";
    if(!hiddenPages.has("status"))statusEl.append(el("a",{href:"/status"},"View in My account →"));
    ["f-name", "f-email", "f-insta", "f-title", "f-credits", "f-story"].forEach((id) => {
      document.getElementById(id).value = "";
    });
    for(const img of sheet.querySelectorAll("img"))if(img.src.startsWith("blob:"))URL.revokeObjectURL(img.src);
    picked = [];
    sheet.replaceChildren();
    tally();
    $("#sf").dispatchEvent(new Event("input"));
    document.getElementById("agree").checked = false;
    checkBackend();
  } catch (err) {
    if(err.status===403||err.status===409)loadDeadline();
    statusEl.className = "f-status err";
    statusEl.textContent = err.message==="draft"?"Please resolve the draft warning above before sending.":err.message==="expired"?"Remove expired photos and select them again.":err.status ? err.message :
      err.message === "Upload failed" ? "One or more images failed to upload. Please try again." :
      "We couldn't confirm delivery. Check your connection and your submission status before retrying.";
  } finally {
    $("#sf").inert = false;
    btn.disabled = false;
    publication.restoreLabel(btnTxt);
    spin.style.display = "none";
    progressEl.style.display = "none";
  }
}

const editorialIdle = inactivityGuard(
  () => adminLogout(true),
  () => { if (adminToken) desk.api("activity", "POST", {}).catch(() => {}); },
);

async function adminLogin() {
  const pw = document.getElementById("admin-pw").value;
  const errEl = document.getElementById("admin-pw-err");
  const spin = document.getElementById("admin-login-spin");
  const btnTxt = document.getElementById("admin-login-txt");
  errEl.style.display = "none";
  spin.style.display = "block";
  btnTxt.textContent = "Verifying…";
  try {
    const res = await fetch(`${API}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: pw, code: $("#admin-code").value.trim() }),
    });
    const data = await res.json();
    if (!res.ok || data.secondFactor) {
      if (data.secondFactor) {
        $("#admin-step").hidden = false;
        $("#admin-code").value = "";
        $("#admin-code").focus();
      }
      errEl.textContent = data.error || "Incorrect password.";
      errEl.style.display = "block";
      return;
    }
    if (!data.token) throw Error();
    twoStep = !!data.twoStep;
    $("#admin-step").hidden = true;
    $("#admin-code").value = "";
    if(data.recovered) say("Backup key used. Set up two-step sign-in again.");
    adminToken = data.token;
    editorialIdle.start();
    $("#admin-pw").value = "";
    try {
      const prev = localStorage.getItem("revele_admin_login_time");
      adminPrevLoginTime = prev ? new Date(prev) : null;
      if (data.loginTime) localStorage.setItem("revele_admin_login_time", data.loginTime);
    } catch { adminPrevLoginTime = null; }
    document.getElementById("admin-gate-wrap").style.display = "none";
    document.getElementById("admin-panel").style.display = "block";
    showDesk("overview");
  } catch {
    errEl.textContent = "Could not reach server.";
    errEl.style.display = "block";
  } finally {
    spin.style.display = "none";
    btnTxt.textContent = "Enter";
  }
}

function adminLogout(expired = false) {
  editorialIdle.stop();
  twoStep = false;
  if(!expired&&adminToken)fetch(API+"/api/admin/logout",{method:"POST",headers:{Authorization:"Bearer "+adminToken},keepalive:true}).catch(()=>say("Signed out locally. The server will expire the inactive session."));
  $("#admin-security").close();
  $("#admin-security form").reset();
  members.clearAdmin();
  desk.logout(expired);
  window.printEdition?.clear();
  window.contributorDesk?.clear();
  window.discountAdmin?.clear();
  adminToken = null;
  window._editSub = null;
  _currentGallery = [];
  closeLightbox();
  listVersion++;
  closeModal();
  selectAll(false);
  deliveryRows = [];
  inboxRows = [];
  deliveryVersion++;
  $("#delivery-list").replaceChildren();
  $("#alert-badge").textContent = "";
  $("#alert-filter").value = "";
  $("#analytics-chart").replaceChildren();
  $("#analytics-status-row").replaceChildren();
  $("#new-featured-form").style.display = "none";
  $("#new-featured-form")
    .querySelectorAll("input,textarea")
    .forEach((input) => {
      input.value = input.defaultValue;
      input.checked = input.defaultChecked;
    });
  nfImages = [];
  efImages = [];
  $("#nf-image-thumbs").replaceChildren();
  $("#admin-search").value = "";
  $("#inbox-view").value = "";
  $("#inbox-issue").value = "";
  $("#admin-sort").value = "newest";
  setFilter("", false);
  $("#admin-list").replaceChildren();
  $("#modal-content").replaceChildren();
  $("#admin-featured-list").replaceChildren();
  _adminFeaturedCache = {};
  window.homePicks?.reset();
  resetFeaturePicker();
  document.getElementById("admin-gate-wrap").style.display = "";
  document.getElementById("admin-panel").style.display = "none";
  document.getElementById("admin-pw").value = "";
  if (expired) {
    const msg = $("#admin-pw-err");
    msg.textContent = "Session expired. Sign in again to continue.";
    msg.style.display = "block";
  }
}

let activeDesk = "inbox",
  deliveryRows = [],
  inboxRows = [],
  deliveryVersion = 0;
function showDesk(name) {
  activeDesk = name;
  document.querySelectorAll("[data-pane]").forEach((p) => (p.hidden = p.dataset.pane !== name));
  document
    .querySelectorAll("[data-desk]")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.desk === name)));
  if (name === "inbox") {
    loadAdmin();
    loadAdminStats();
  }
  if (name === "featured") loadAdminFeatured();
  if (name === "analytics") loadAnalytics();
  if (name === "print") window.printEdition?.open();
  if (name === "contributors") window.contributorDesk?.open();
  if (name === "discounts") window.discountAdmin?.open();
  desk.open(name);
  if(name==="claims")members.claimQueue();
  if (name === "alerts" || name === "inbox") loadAlerts();
}
document.querySelectorAll("[data-desk]").forEach((b) => (b.onclick = () => showDesk(b.dataset.desk)));
const formatTime = (value) =>
  new Date(value).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
function deliveryState(a) {
  if (a.deliveredAt) return "Delivered";
  if (a.retryAt) return a.attempts ? "Retry scheduled" : "Queued";
  return "No receipt";
}
async function loadAlerts() {
  if (!adminToken) return;
  const version = ++deliveryVersion;
  try {
    const res = await fetch(API + "/api/admin/submission-alerts", {
      headers: { Authorization: "Bearer " + adminToken },
    });
    if (version !== deliveryVersion || !adminToken) return;
    if (res.status === 401) {
      adminLogout(true);
      return;
    }
    if (!res.ok) throw Error();
    const data = await res.json();
    if (version !== deliveryVersion || !adminToken) return;
    deliveryRows = data.alerts;
    const pending = deliveryRows.filter((a) => a.retryAt && !a.deliveredAt);
    const sent = deliveryRows.filter((a) => a.deliveredAt);
    $("#alert-pending").textContent = pending.length;
    $("#alert-sent").textContent = sent.length;
    $("#alert-unknown").textContent = deliveryRows.length - pending.length - sent.length;
    $("#alert-badge").textContent = pending.length || "";
    $("#delivery-updated").textContent = "Local time · Updated " + formatTime(Date.now());
    renderAlerts();
  } catch {
    if (version === deliveryVersion)
      $("#delivery-updated").textContent = "Delivery status unavailable. Refresh to retry.";
  }
}
function renderAlerts() {
  const filter = $("#alert-filter").value;
  const list = $("#delivery-list");
  const rows = deliveryRows.filter(
    (a) =>
      !filter ||
      (filter === "pending"
        ? a.retryAt && !a.deliveredAt
        : filter === "sent"
          ? a.deliveredAt
          : !a.retryAt && !a.deliveredAt),
  );
  list.replaceChildren();
  for (const a of rows) {
    const state = deliveryState(a);
    const when = a.deliveredAt
      ? "Confirmed " + formatTime(a.deliveredAt)
      : a.retryAt
        ? new Date(a.retryAt) > Date.now()
          ? "Next attempt after " + formatTime(a.retryAt)
          : "Waiting for worker"
        : "Delivery history unavailable";
    const item = el(
      "div",
      { className: "delivery-item" },
      el(
        "div",
        {},
        el("b", { textContent: a.series || "Untitled" }),
        el("small", { textContent: "Received " + formatTime(a.createdAt) }),
      ),
      el(
        "div",
        {},
        el("b", { className: a.deliveredAt ? "sent" : a.retryAt ? "pending" : "", textContent: state }),
        el("small", { textContent: when }),
      ),
    );
    const canRetry = a.hasConsent && !a.deliveredAt && (!a.retryAt || new Date(a.retryAt) <= Date.now());
    const action = el("button", {
      type: "button",
      textContent: canRetry ? "Queue alert" : "View",
      className: "btn btn-ghost",
    });
    action.onclick = () => (canRetry ? retryAlert(a, action) : viewSubDetail(a.id));
    item.append(action);
    list.append(item);
  }
  if (!rows.length) list.textContent = "No alerts in this view.";
}
async function retryAlert(a, button) {
  if (
    !confirm(
      "Queue a submission notification for " +
        a.series +
        "? An older alert without a receipt may have been delivered.",
    )
  )
    return;
  button.disabled = true;
  try {
    const response = await fetch(API + "/api/admin/submission-alerts/" + encodeURIComponent(a.id) + "/retry", {
      method: "POST",
      headers: { Authorization: "Bearer " + adminToken },
    });
    const data = await response.json();
    say(response.ok ? "Alert queued." : data.error || "Unable to queue alert.");
    await loadAlerts();
  } catch {
    say("Could not verify the retry. Refresh delivery status.");
  } finally {
    button.disabled = false;
  }
}
setInterval(() => {
  if (
    adminToken &&
    !document.hidden &&
    !$("#p-admin").hidden &&
    activeDesk === "alerts" &&
    !$("#modal-overlay").classList.contains("open")
  )
    loadAlerts();
}, 30000);
document.getElementById("inbox-issue").addEventListener("change", () => { filterInbox(); loadAdminStats(); });
function filterInbox() {
  const view = $("#inbox-view").value;
  const selectedIssue = $("#inbox-issue").value;
  const scoped = inboxRows.filter(s => !selectedIssue || window.issueDesk.issueKey(s.issue) === selectedIssue);
  const shown = scoped.filter((s) =>
    view === "unread" ? !s.isRead : view === "rated" ? s.rating >= 4 : view === "notes" ? Boolean(s.notes) : true,
  );
  if ($("#admin-sort").value === "rating") shown.sort((a, b) => (b.rating || 0) - (a.rating || 0));
  $("#admin-count").textContent = shown.length;
  selectAll(false);
  renderAdminList(shown);
}
function clearInbox() {
  $("#inbox-issue").value = "";
  loadAdminStats();
  $("#inbox-view").value = "";
  $("#admin-search").value = "";
  $("#admin-sort").value = "newest";
  setFilter("");
}
function moveReview(direction) {
  const rows = [...document.querySelectorAll("#admin-list .admin-row")];
  const index = rows.findIndex((row) => row.dataset.id === window._editSub?.id);
  const row = rows[index + direction];
  if (index < 0 || !row) return;
  const notes = $("#modal-content .admin-notes-area");
  if (
    (document.getElementById("ed-status") || (notes && notes.value !== notes.defaultValue)) &&
    !confirm("Discard unsaved changes and continue?")
  )
    return;
  row.querySelector(".admin-view-btn").click();
}
document.addEventListener("keydown", (e) => {
  if (
    !adminToken ||
    $("#p-admin").hidden ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.target.closest("input,textarea,select,[contenteditable]") ||
    $("#fs-lightbox").open
  )
    return;
  if ($("#modal-overlay").classList.contains("open")) {
    if (!$("#review-steps")) return;
    if (e.key === "ArrowLeft") moveReview(-1);
    if (e.key === "ArrowRight") moveReview(1);
  } else if (e.key === "/" && activeDesk === "inbox") {
    e.preventDefault();
    $("#admin-search").focus();
  }
});
function setFilter(value, refresh = true) {
  document
    .querySelectorAll(".admin-stat")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.status === value)));
  adminFilter = value;
  if (refresh) loadAdmin();
}

function debounceAdminLoad() {
  clearTimeout(adminDebounceTimer);
  adminDebounceTimer = setTimeout(loadAdmin, 300);
}

let listVersion = 0;
async function loadAdmin() {
  const version = ++listVersion;
  inboxRows = [];
  selectAll(false);
  if (!adminToken) return;
  const list = document.getElementById("admin-list");
  const search = document.getElementById("admin-search").value.trim();
  const sort = document.getElementById("admin-sort").value;
  list.innerHTML = '<div class="admin-empty">Loading…</div>';
  const params = new URLSearchParams();
  if (adminFilter) params.set("status", adminFilter);
  if (search) params.set("search", search);
  params.set("sort", sort);
  try {
    const res = await fetch(`${API}/api/admin/subs?${params}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const data = await res.json();
    if (version !== listVersion || !adminToken) return;
    if (!res.ok) {
      list.innerHTML = `<div class="admin-empty">${escHtml(data.error || "Error loading submissions.")}</div>`;
      if (res.status === 401) adminLogout(true);
      return;
    }
    inboxRows = data.submissions;
    filterInbox();
  } catch {
    if (version === listVersion && adminToken)
      list.innerHTML = '<div class="admin-empty">Could not reach server.</div>';
  }
}

async function loadAdminStats() {
  if (!adminToken) return;
  const session = adminToken, issue = $("#inbox-issue").value;
  for(const stat of ["total","received","reviewing","shortlist","accepted","declined","published"]) document.getElementById("st-"+stat).textContent = "—";
  try {
    if(issue){
      const {submissions}=await desk.api("subs");
      if(session !== adminToken || $("#inbox-issue").value !== issue) return;
      window.issueDesk.updateStats(submissions.filter(s=>window.issueDesk.issueKey(s.issue)===issue));
      return;
    }
    const res = await fetch(`${API}/api/admin/stats`, { headers: { Authorization: `Bearer ${adminToken}` } });
    const data = await res.json();
    if (!res.ok || session !== adminToken || $("#inbox-issue").value !== issue) return;
    document.getElementById("st-total").textContent = data.total;
    document.getElementById("st-received").textContent = data.received;
    document.getElementById("st-reviewing").textContent = data.reviewing;
    document.getElementById("st-accepted").textContent = data.accepted;
    document.getElementById("st-declined").textContent = data.declined;
    document.getElementById("st-shortlist").textContent = data.shortlist ?? 0;
    document.getElementById("st-published").textContent = data.published ?? 0;
  } catch {}
}

function renderStarsHtml(id, rating) {
  let h = '<span class="stars" id="stars-' + id + '">';
  for (let i = 1; i <= 5; i++)
    h +=
      '<button class="star' +
      (i <= rating ? " on" : "") +
      '" data-sid="' +
      id +
      '" data-n="' +
      i +
      '" data-click="rateSub">★</button>';
  return h + "</span>";
}

function renderAdminList(subs) {
  const list = document.getElementById("admin-list");
  if (!subs.length) {
    list.innerHTML = '<div class="admin-empty">No submissions found.</div>';
    return;
  }
  list.innerHTML = "";
  const statuses = ["received", "reviewing", "shortlist", "accepted", "declined", "published"];
  subs.forEach((sub) => {
    const row = document.createElement("div");
    row.className = "admin-row status-row-color-" + sub.status + (!sub.isRead ? " unread" : "");
    row.dataset.id = sub.id;
    const date = new Date(sub.createdAt).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    const isNew = adminPrevLoginTime && new Date(sub.createdAt) > adminPrevLoginTime;
    const canFeature = ["accepted","shortlist","published"].includes(sub.status);
    row.innerHTML = `<div class="admin-row-top"><div style="display:flex;align-items:flex-start;gap:10px;flex:1;min-width:0"><input type="checkbox" class="admin-cb" data-change="toggleBulk" data-row="${escHtml(sub.id)}" style="margin-top:5px"><div style="flex:1;min-width:0"><div class="admin-row-name">${escHtml(sub.name)}${isNew ? '<span class="new-badge">NEW</span>' : ""}${sub.notes ? '<span class="notes-dot" title="Has notes"></span>' : ""}${sub.consentAt ? "" : '<span class="new-badge" style="background:var(--err);color:#fff" title="No consent record">NO CONSENT</span>'}</div><div class="admin-row-series">${escHtml(sub.series)}</div><div class="admin-row-email">${escHtml(sub.email)}</div><div style="margin-top:5px">${renderStarsHtml(sub.id, sub.rating || 0)}</div></div></div><div class="admin-row-actions"><select class="admin-select" data-change="updateSubStatus" data-row="${escHtml(sub.id)}">${statuses.map((s) => '<option value="' + s + '"' + (sub.status === s ? " selected" : "") + ">" + s.charAt(0).toUpperCase() + s.slice(1) + "</option>").join("")}</select><button class="admin-view-btn" data-click="markAsRead" data-row="${escHtml(sub.id)}">View</button>${canFeature ? '<button class="btn btn-ghost" style="font-size:0.5rem;padding:5px 10px;color:var(--gold);border-color:rgba(200,160,106,0.4)" data-sid="' + escHtml(sub.id) + '" data-sname="' + escHtml(sub.name) + '" data-click="promoteToFeatured">★ Feature</button>' : ""}<button class="admin-del-btn" data-sid="${escHtml(sub.id)}" data-sname="${escHtml(sub.name)}" data-click="deleteSub">Delete</button></div></div><div class="admin-row-bottom"><span class="admin-id">ID: ${escHtml(sub.id.substring(0, 8))}…</span><span class="admin-date">${date}</span><span class="admin-date">${escHtml(sub.issue || "Unassigned")}</span>${sub.instagram ? '<span class="admin-insta">' + escHtml(sub.instagram) + "</span>" : ""}<span class="status-badge ${escHtml(sub.status)}">${escHtml(sub.status)}</span></div>`;
    row.querySelector(".admin-cb").setAttribute("aria-label", "Select " + sub.series);
    row.querySelector(".admin-select").setAttribute("aria-label", "Status of " + sub.series);
    row
      .querySelector(".admin-row-bottom")
      .append(el("span", { className: "image-total", textContent: (sub.files?.length || 0) + " photos" }));
    list.appendChild(row);
  });
  _selectedIds.clear();
  updateBulkBar();
  const cb = document.getElementById("select-all-cb");
  if (cb) cb.checked = false;
}

async function updateSubStatus(id, status) {
  if (!adminToken) return;
  try {
    const response = await fetch(`${API}/api/admin/subs/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status }),
    });
    if (!response.ok) throw Error();
    const result = await response.json();
    say(result.notified === false ? "Status saved. Discord delivery unconfirmed." : "Status saved.");
    loadAdmin();
    loadAdminStats();
  } catch (err) {
    say("Could not save status.");
    loadAdmin();
  }
}

async function deleteSub(id, name) {
  if (!confirm(`Delete submission from ${name} and its uploaded photos? This cannot be undone.`)) return;
  if (!adminToken) return;
  try {
    const res = await fetch(`${API}/api/admin/subs/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      loadAdmin();
      loadAdminStats();
      checkBackend();
    }
  } catch (err) {
    console.error("[Admin] Delete failed:");
  }
}

function reviewChanged(){
  return !!adminToken && !!document.querySelector("#modal-overlay.open") &&
    Array.from(document.querySelectorAll("#modal-content textarea,#modal-content input[id^=ed-]")).some(field=>field.value!==field.defaultValue);
}
function abandonReview(){
  return !reviewChanged() || confirm("Discard unsaved editorial changes?");
}
window.addEventListener("beforeunload",event=>{
  if(reviewChanged()){event.preventDefault();event.returnValue=""}
});
function closeModal(e) {
  if (!e || e.target === document.getElementById("modal-overlay") || e.target.classList.contains("modal-close")) {
    if(!abandonReview())return false;
    detailVersion++;
    document.getElementById("modal-overlay").classList.remove("open");
    if (!$("#p-admin").hidden) {
      _currentGallery = [];
      $("#modal-content").replaceChildren();
    }
  }
}
async function markAsRead(id, btn) {
  if (!adminToken) return;
  try {
    const result = await fetch(`${API}/api/admin/subs/${encodeURIComponent(id)}/read`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ isRead: true }),
    });
    if (!result.ok) throw Error();
    const seen = inboxRows.find((s) => s.id === id);
    if (seen) seen.isRead = true;
    const row = document.querySelector(`.admin-row[data-id="${id}"]`);
    if (row) row.classList.remove("unread");
  } catch (e) {
    console.error("Could not mark as read.");
  }
}

let detailVersion = 0;
async function viewSubDetail(id) {
  if(!abandonReview())return;
  const request = ++detailVersion;
  if (!adminToken) return;
  try {
    const res = await fetch(`${API}/api/admin/subs`, { headers: { Authorization: `Bearer ${adminToken}` } });
    const data = await res.json();
    if (!adminToken || request !== detailVersion) return;
    if (!res.ok) throw Error();
    const sub = data.submissions.find((s) => s.id === id);
    if (!sub) return;
    const date = new Date(sub.createdAt).toLocaleString("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    window._editSub = sub;
    const initial = (sub.name || "?").charAt(0).toUpperCase();
    const draftId = "email-draft-" + escHtml(sub.id);
    document.getElementById("modal-content").innerHTML =
      '<div class="profile-card"><div class="profile-avatar">' +
      escHtml(initial) +
      '</div><div class="profile-info"><div class="profile-name">' +
      escHtml(sub.name) +
      "</div>" +
      (sub.instagram ? '<div class="profile-insta">' + escHtml(sub.instagram) + "</div>" : "") +
      '<div class="profile-email-row"><span class="profile-email">' +
      escHtml(sub.email) +
      '</span><button class="profile-copy-btn" data-email="' +
      escHtml(sub.email) +
      '" data-click="copyAddress">Copy email</button></div></div><div style="text-align:right"><span class="status-badge ' +
      escHtml(sub.status) +
      '">' +
      escHtml(sub.status) +
      '</span><div style="margin-top:10px">' +
      renderStarsHtml(sub.id + "-modal", sub.rating || 0) +
      "</div></div></div>" +
      '<div id="sub-fields"><div class="modal-field"><div class="modal-lbl" style="display:flex;align-items:center;justify-content:space-between">Series<button class="admin-notes-save" style="margin:0" data-click="editSubDetails">Edit details</button></div>' +
      '<div class="modal-val" style="font-family:\'Cormorant Garamond\',serif;font-style:italic;font-size:1.05rem">' +
      escHtml(sub.series) +
      "</div></div>" +
      '<div class="modal-field"><div class="modal-lbl">Issue</div><div class="modal-val">' +
      escHtml(sub.issue) +
      "</div></div>" +
      '<div class="modal-field"><div class="modal-lbl">Submitted</div><div class="modal-val">' +
      date +
      "</div></div>" +
      '<div class="modal-field"><div class="modal-lbl">Team Credits</div><div class="modal-val">' +
      escHtml(sub.credits) +
      "</div></div>" +
      '<div class="modal-field"><div class="modal-lbl">Story</div><div class="modal-val">' +
      escHtml(sub.story || "Not provided") +
      "</div></div></div>" +
      '<div class="modal-field"><div class="modal-lbl">Consent</div><div class="modal-val" style="color:' +
      (sub.consentAt ? "var(--gold)" : "var(--err)") +
      '">' +
      (sub.consentAt
        ? "✓ Agreed to Terms &amp; Privacy Policy (v" +
          escHtml(sub.consentVersion || "?") +
          ") on " +
          escHtml(
            new Date(sub.consentAt).toLocaleString("en-GB", {
              day: "numeric",
              month: "long",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            }),
          )
        : "No consent record (submitted before consent was stored)") +
      "</div></div>" +
      '<div class="modal-field"><div class="modal-lbl" style="display:flex;align-items:center;justify-content:space-between">Images<button class="admin-del-btn" data-subid="' +
      escHtml(sub.id) +
      '" data-click="deleteSubmissionFiles">Delete files</button></div><div id="modal-files-grid" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px">Loading…</div></div>' +
      '<div class="modal-field"><div class="modal-lbl">Internal Notes</div><textarea class="admin-notes-area" id="notes-' +
      escHtml(sub.id) +
      '" placeholder="Add internal notes…">' +
      escHtml(sub.notes || "") +
      '</textarea><button class="admin-notes-save" data-subid="' +
      escHtml(sub.id) +
      '" data-click="saveNotes">Save notes</button></div>' +
      (sub.status === "accepted" || sub.status === "declined"
        ? '<div class="modal-field"><div class="modal-lbl">Email Draft <span style="font-size:0.56rem;color:var(--text-3);font-style:normal;font-weight:300">(editable)</span></div><div class="email-draft-box"><textarea class="admin-notes-area" id="' +
          draftId +
          '" style="min-height:220px;font-size:0.68rem;line-height:1.8">' +
          escHtml(buildEmailDraft(sub)) +
          '</textarea><button class="email-copy-btn" data-draft="' +
          draftId +
          "\" data-click=\"copyDraft\">Copy email</button></div></div>"
        : "");
    const reviewIds = Array.from(document.querySelectorAll("#admin-list .admin-row"), (r) => r.dataset.id);
    const position = reviewIds.indexOf(id);
    if (position >= 0 && activeDesk === "inbox") {
      $("#modal-content").prepend(
        el(
          "div",
          { id: "review-steps" },
          el("button", { textContent: "← Previous", disabled: !position, onclick: () => moveReview(-1) }),
          el("span", { textContent: position + 1 + " of " + reviewIds.length }),
          el("button", {
            textContent: "Next →",
            disabled: position === reviewIds.length - 1,
            onclick: () => moveReview(1),
          }),
        ),
      );
    }
    $("#modal-box").scrollTop = 0;
    document.getElementById("modal-overlay").classList.add("open");
    loadSubmissionFiles(sub.id);
  } catch (err) {
    say("Could not open this submission.");
  }
}

function editSubDetails() {
  const sub = window._editSub;
  if (!sub) return;
  const f = (k, label, tag) =>
    '<div class="fg" style="margin-bottom:10px"><label>' +
    label +
    "</label>" +
    (tag === "ta"
      ? '<textarea class="admin-notes-area" id="ed-' + k + '">' + escHtml(sub[k] || "") + "</textarea>"
      : '<input id="ed-' + k + '" value="' + escHtml(sub[k] || "") + '">') +
    "</div>";
  document.getElementById("sub-fields").innerHTML =
    f("name", "Name") +
    f("email", "Email") +
    f("instagram", "Instagram") +
    f("series", "Series title") +
    f("issue", "Issue") +
    f("credits", "Team credits", "ta") +
    f("story", "Story (optional)", "ta") +
    '<button class="admin-notes-save" data-click="saveSubDetails">Save changes</button> <button class="admin-notes-save" style="border-color:var(--border);color:var(--text-3)" data-click="viewSubDetail">Cancel</button><div id="ed-status" style="font-size:0.65rem;margin-top:6px;color:var(--err)"></div>';
}

async function saveSubDetails() {
  const sub = window._editSub;
  if (!sub || !adminToken) return;
  const body = {};
  ["name", "email", "instagram", "series", "issue", "credits", "story"].forEach((k) => {
    body[k] = document.getElementById("ed-" + k).value;
  });
  try {
    const res = await fetch(`${API}/api/admin/subs/${encodeURIComponent(sub.id)}/details`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      document.getElementById("ed-status").textContent = data.error || "Could not save.";
      return;
    }
    if(window._editSub!==sub || !adminToken)return;
    for(const [k,value] of Object.entries(body)){
      const input=document.getElementById("ed-"+k);
      if(input)input.defaultValue=value;
    }
    loadAdmin();
    say(data.notified === false ? "Edits saved. Discord delivery unconfirmed." : "Edits saved.");
    if(!reviewChanged())viewSubDetail(sub.id);
  } catch (err) {
    document.getElementById("ed-status").textContent = "Network error — not saved.";
  }
}

async function saveOriginals(id, name, isSeries, button, status) {
  if (!adminToken || button.disabled) return;
  button.disabled = true;
  const oldText = button.textContent;
  button.textContent = "Saving…";
  try {
    const handle = window.showSaveFilePicker
      ? await window.showSaveFilePicker({ suggestedName: name })
      : null;
    const query = isSeries ? "" : "?frame=" + encodeURIComponent(name);
    const response = await fetch(API + "/api/admin/subs/" + encodeURIComponent(id) + "/download" + query, {
      headers: { Authorization: "Bearer " + adminToken },
    });
    if (!response.ok || !response.body) throw new Error("Download failed");
    let bytes = 0;
    const stream = response.body.pipeThrough(new TransformStream({
      transform(chunk, controller) {
        bytes += chunk.byteLength;
        button.textContent = (bytes / 1048576).toFixed(1) + " MB";
        controller.enqueue(chunk);
      },
    }));
    if (handle) {
      await stream.pipeTo(await handle.createWritable());
    } else {
      const blob = await new Response(stream, { headers: { "Content-Type": response.headers.get("Content-Type") || "application/octet-stream" } }).blob();
      const url = URL.createObjectURL(blob);
      const link = el("a", { href: url, download: name });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
    status.textContent = isSeries ? "Unzip " + name + " and open index.html offline." : "Download · " + name;
  } catch (err) {
    if (err.name !== "AbortError") status.textContent = "Download failed. Reopen this submission and try again, or save one frame at a time.";
  } finally {
    button.disabled = false;
    button.textContent = oldText;
  }
}

async function loadSubmissionFiles(id) {
  if (!adminToken) return;
  const grid = document.getElementById("modal-files-grid");
  if (!grid) return;
  try {
    const res = await fetch(`${API}/api/admin/subs/${encodeURIComponent(id)}/files`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const data = await res.json();
    if (!res.ok) {
      grid.innerHTML = `<span style="font-size:0.7rem;color:var(--err)">Failed to load images. (Error ${res.status})</span>`;
      return;
    }
    if (!data.files || !data.files.length) {
      grid.innerHTML = '<span style="font-size:0.7rem;color:var(--text-3)">No images found.</span>';
      return;
    }
    grid.replaceChildren();
    const status = el("span", { role: "status", textContent: "Artist-labelled originals, credits and an offline contact sheet. Unzip to view." });
    if (data.archive) {
      const download = el("button", {
        type: "button", title: data.archive, textContent: "↓ Download series · ZIP",
        onclick: () => saveOriginals(id, data.archive, true, download, status),
      });
      grid.append(el("div", { className: "series-tools" }, download, status));
    }
    data.files.forEach((file, i) => {
      const preview = el(
        "button",
        {
          className: "proof",
          type: "button",
          ariaLabel: "Enlarge image " + (i + 1),
          onclick: () => {
            _currentGallery = data.files.map((f) => f.url);
            openLightbox(i);
          },
        },
        el("img", { src: file.url, alt: "Frame " + (i + 1), loading: "lazy" }),
      );
      grid.append(
        el(
          "div",
          { className: "proof-item" },
          preview,
          ...(data.frames?.[i] ? [el("button", {
            className: "save-frame",
            type: "button",
            title: data.frames[i],
            textContent: "↓ Save " + String(i + 1).padStart(2, "0"),
            onclick: (event) => saveOriginals(id, data.frames[i], false, event.currentTarget, status),
          })] : []),
          el("a", { href: file.url, target: "_blank", rel: "noopener", textContent: "Original ↗" }),
        ),
      );
    });
  } catch (err) {
    console.error("[Admin] Load files failed:");
    grid.innerHTML = '<span style="font-size:0.7rem;color:var(--err)">Failed to load images.</span>';
  }
}

async function deleteSubmissionFiles(id) {
  if (!adminToken) return;
  if (!confirm("Permanently delete all uploaded images for this submission from storage? This cannot be undone."))
    return;
  const grid = document.getElementById("modal-files-grid");
  try {
    const res = await fetch(`${API}/api/admin/subs/${encodeURIComponent(id)}/files`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (!res.ok) {
      alert(`Failed to delete files. (Error ${res.status})`);
      return;
    }
    if (grid) grid.innerHTML = '<span style="font-size:0.7rem;color:var(--text-3)">Files deleted.</span>';
  } catch (err) {
    console.error("[Admin] Delete files failed:");
    alert("Failed to delete files.");
  }
}

async function saveNotes(id) {
  if (!adminToken) return;
  const el = document.getElementById(`notes-${id}`);
  if (!el) return;
  const savedText=el.value;
  try {
    const response = await fetch(`${API}/api/admin/subs/${encodeURIComponent(id)}/notes`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ notes: el.value }),
    });
    if (!response.ok) throw Error();
    el.defaultValue = savedText;
    if(el.value!==savedText)return;
    const btn = el.nextElementSibling;
    if (btn) {
      const orig = btn.textContent;
      btn.textContent = "✓ Saved";
      setTimeout(() => (btn.textContent = orig), 1500);
    }
    loadAdmin();
  } catch (err) {
    say("Notes could not be saved.");
  }
}

async function exportCSV() {
  if (!adminToken) return;
  try {
    const res = await fetch(`${API}/api/admin/export`, { headers: { Authorization: `Bearer ${adminToken}` } });
    if (!res.ok) {
      alert("Export failed.");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `revele-submissions-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (err) {
    console.error("[exportCSV]");
  }
}

function buildEmailDraft(sub) {
  if (!sub) return "";
  const issue = sub.issue?.trim() || publication.issueLabel();
  if (sub.status === "accepted")
    return `Subject: Your Submission to Révèle — ${issue}\n\nDear ${sub.name},\n\nThank you for submitting your series "${sub.series}" to ${issue}.\n\nWe are delighted to let you know that your work has been selected for publication in this issue.\n\nWe will be in touch shortly with the next steps. It is a privilege to publish your work.\n\nWith warmth,\nEbrahim Kassem\nFounder and Editor, Révèle Magazine\nsubmissions@revelemagazine.com`;
  if (sub.status === "declined")
    return `Subject: Your Submission to Révèle — ${issue}\n\nDear ${sub.name},\n\nThank you for submitting your series "${sub.series}" to ${issue}.\n\nAfter careful consideration, we are not able to include your work in this issue. We genuinely encourage you to submit to future issues.\n\nThank you for sharing your vision with us.\n\nWith respect,\nEbrahim Kassem\nFounder and Editor, Révèle Magazine\nsubmissions@revelemagazine.com`;
  return "";
}

async function rateSub(starsId, n) {
  n = parseInt(n);
  const subId = starsId.replace(/-modal$/, "");
  if (!adminToken) return;
  try {
    const response = await fetch(`${API}/api/admin/subs/${encodeURIComponent(subId)}/rating`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ rating: n }),
    });
    if (!response.ok) throw Error();
    const entry = inboxRows.find((s) => s.id === subId);
    if (entry) entry.rating = n;
    if ($("#inbox-view").value === "rated" || $("#admin-sort").value === "rating") filterInbox();
    [starsId, subId, subId + "-modal"].forEach((sid) => {
      const el = document.getElementById("stars-" + sid);
      if (!el) return;
      el.querySelectorAll(".star").forEach((s, i) => s.classList.toggle("on", i < n));
    });
  } catch (err) {
    say("Rating could not be saved.");
  }
}

const _selectedIds = new Set();
function toggleBulk(id) {
  if (_selectedIds.has(id)) _selectedIds.delete(id);
  else _selectedIds.add(id);
  updateBulkBar();
  const allCbs = document.querySelectorAll(".admin-cb:not(#select-all-cb)");
  const selCb = document.getElementById("select-all-cb");
  if (selCb) selCb.checked = allCbs.length > 0 && _selectedIds.size === allCbs.length;
}
function selectAll(checked) {
  $("#select-all-cb").checked = checked;
  _selectedIds.clear();
  if (checked)
    document.querySelectorAll(".admin-row[data-id]").forEach((row) => _selectedIds.add(row.dataset.id));
  document.querySelectorAll(".admin-cb:not(#select-all-cb)").forEach((cb) => {
    cb.checked = checked;
  });
  updateBulkBar();
}
function updateBulkBar() {
  const bar = document.getElementById("bulk-bar");
  const cnt = document.getElementById("bulk-count");
  if (!bar) return;
  if (_selectedIds.size > 0) {
    bar.classList.add("show");
    if (cnt) cnt.textContent = _selectedIds.size + " selected";
  } else bar.classList.remove("show");
}
async function bulkAction(action, status) {
  if (_selectedIds.size === 0) return;
  const ids = Array.from(_selectedIds);
  const s = ids.length > 1 ? "s" : "";
  if (
    !confirm(
      action === "delete"
        ? "Delete " + ids.length + " submission" + s + "? This cannot be undone."
        : "Set " + ids.length + " submission" + s + ' to "' + status + '"?',
    )
  )
    return;
  try {
    const res = await fetch(`${API}/api/admin/subs/bulk`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ ids, action, status }),
    });
    if (!res.ok) {
      say("Bulk change failed.");
      return;
    }
    if (res.ok) {
      _selectedIds.clear();
      const cb = document.getElementById("select-all-cb");
      if (cb) cb.checked = false;
      updateBulkBar();
      loadAdmin();
      loadAdminStats();
    }
  } catch (err) {
    say("Could not confirm the bulk change.");
  }
}

async function loadAnalytics() {
  if (!adminToken) return;
  try {
    const res = await fetch(`${API}/api/admin/analytics`, { headers: { Authorization: `Bearer ${adminToken}` } });
    const data = await res.json();
    if (!res.ok || !adminToken) return;
    const chart = document.getElementById("analytics-chart");
    const statusRow = document.getElementById("analytics-status-row");
    if (!chart) return;
    const totals = new Map((data.daily || []).map((d) => [d.day, Number(d.total)]));
    const today = new Date();
    const daily = Array.from({ length: 60 }, (_, i) => {
      const day = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 59 + i))
        .toISOString()
        .slice(0, 10);
      return { day, total: totals.get(day) || 0 };
    });
    const sum = (arr) => arr.reduce((total, d) => total + d.total, 0);
    $("#week-total").textContent = sum(daily.slice(-7));
    $("#previous-total").textContent = sum(daily.slice(-14, -7));
    $("#period-total").textContent = sum(daily);
    const max = Math.max(...daily.map((d) => d.total), 1);
    if (!sum(daily)) {
      chart.innerHTML = '<span style="font-size:0.66rem;color:var(--text-3)">No data yet.</span>';
    } else {
      chart.innerHTML = daily
        .map((d) => {
          const pct = Math.max(Math.round((d.total / max) * 100), 2);
          return (
            '<div class="analytics-bar' +
            (d.total ? "" : " zero") +
            '" style="height:' +
            pct +
            '%" data-tip="' +
            d.day +
            ": " +
            d.total +
            '"></div>'
          );
        })
        .join("");
    }
    const DOTS = {
      received: "var(--gold)",
      reviewing: "var(--reviewing)",
      shortlist: "var(--shortlist-color)",
      accepted: "var(--accepted)",
      declined: "var(--declined)",
      published: "var(--published)",
    };
    if (statusRow) {
      statusRow.replaceChildren();
      for (const [status, count] of Object.entries(data.byStatus || {})) {
        if (!Object.hasOwn(DOTS, status)) continue;
        const button = el(
          "button",
          {
            className: "analytics-chip",
            onclick: () => {
              $("#inbox-view").value = "";
              $("#admin-search").value = "";
              setFilter(status, false);
              showDesk("inbox");
            },
          },
          el("span", { className: "analytics-dot" }),
          status + " · " + count,
        );
        button.firstChild.style.background = DOTS[status];
        statusRow.append(button);
      }
    }
  } catch (err) {
    console.error("[loadAnalytics]");
  }
}

function openNewFeaturedForm() {
  const f = document.getElementById("new-featured-form");
  f.style.display = f.style.display === "none" ? "block" : "none";
  ["nf-series", "nf-photographer", "nf-instagram", "nf-credits", "nf-story"].forEach(function (id) {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
  const iss = document.getElementById("nf-issue");
  if (iss) iss.value = publication.live?.site?.issue || "Issue 01";
  const pub = document.getElementById("nf-publish");
  if (pub) pub.checked = false;
  const st = document.getElementById("nf-status");
  if (st) st.style.display = "none";
  nfImages = [];
  renderImageThumbs("nf-image-thumbs", nfImages, removeNfImage, moveNfImage);
}

let nfImages = [];
let efImages = [];
let efEditingId = null;
let _adminFeaturedCache = {};

function renderImageThumbs(containerId, images, remove, move) {
  const grid=document.getElementById(containerId);
  if(!grid)return;
  grid.replaceChildren(...images.map((img,i)=>{
    const arrows=el("div",{className:"featured-thumb-move"});
    const action=(label,onclick)=>el("button",{type:"button",onclick},label);
    if(i>0)arrows.append(action("‹",()=>move(i,-1)));
    if(i<images.length-1)arrows.append(action("›",()=>move(i,1)));
    const thumb=el("div",{className:"featured-thumb"},el("img",{src:img.url,alt:""}));
    if(!i)thumb.append(el("span",{className:"featured-thumb-cover"},"Cover"));
    thumb.append(el("button",{type:"button",className:"featured-thumb-remove",ariaLabel:"Remove photograph",onclick:()=>remove(i)},"×"),arrows);
    return thumb;
  }));
}

async function uploadFeaturedImage(file) {
  const presignRes = await fetch(`${API}/api/admin/featured/upload-url`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ filename: file.name, contentType: file.type, fileSize: file.size }),
  });
  const presignData = await presignRes.json();
  if (!presignRes.ok) throw new Error(presignData.error || "Failed to get upload URL");
  const putRes = await fetch(presignData.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": file.type },
    body: file,
  });
  if (!putRes.ok) throw new Error("Upload failed");
  return { key: presignData.fileKey, url: URL.createObjectURL(file) };
}

async function handleNfImageUpload(files) {
  const drop = document.getElementById("nf-image-drop-label");
  if (drop) drop.textContent = "Uploading…";
  try {
    for (const file of files) {
      const img = await uploadFeaturedImage(file);
      nfImages.push(img);
    }
  } catch (err) {
    console.error("[handleNfImageUpload]");
    alert("Failed to upload one or more images.");
  }
  if (drop) drop.textContent = "Click to upload images (JPG, PNG, or WEBP)";
  renderImageThumbs("nf-image-thumbs", nfImages, removeNfImage, moveNfImage);
}
function removeNfImage(i) {
  nfImages.splice(i, 1);
  renderImageThumbs("nf-image-thumbs", nfImages, removeNfImage, moveNfImage);
}
function moveNfImage(i, dir) {
  const j = i + dir;
  if (j < 0 || j >= nfImages.length) return;
  const t = nfImages[i];
  nfImages[i] = nfImages[j];
  nfImages[j] = t;
  renderImageThumbs("nf-image-thumbs", nfImages, removeNfImage, moveNfImage);
}

async function handleEfImageUpload(files) {
  const drop = document.getElementById("ef-image-drop-label");
  if (drop) drop.textContent = "Uploading…";
  try {
    for (const file of files) {
      const img = await uploadFeaturedImage(file);
      efImages.push(img);
    }
  } catch (err) {
    console.error("[handleEfImageUpload]");
    alert("Failed to upload one or more images.");
  }
  if (drop) drop.textContent = "Click to upload images (JPG, PNG, or WEBP)";
  renderImageThumbs("ef-image-thumbs", efImages, removeEfImage, moveEfImage);
}
function removeEfImage(i) {
  efImages.splice(i, 1);
  renderImageThumbs("ef-image-thumbs", efImages, removeEfImage, moveEfImage);
}
function moveEfImage(i, dir) {
  const j = i + dir;
  if (j < 0 || j >= efImages.length) return;
  const t = efImages[i];
  efImages[i] = efImages[j];
  efImages[j] = t;
  renderImageThumbs("ef-image-thumbs", efImages, removeEfImage, moveEfImage);
}

function openFeaturedImageEditor(id) {
  const entry = _adminFeaturedCache[id];
  if (!entry) return;
  efEditingId = id;
  efImages = (entry.imageUrls || []).map(function (x) {
    return { key: x.key, url: x.url };
  });
  document.getElementById("modal-content").innerHTML =
    '<div class="eyebrow" style="margin-bottom:14px">Edit story — ' +
    escHtml(entry.series) +
    "</div>" +
    '<div class="featured-image-drop" id="ef-image-drop" data-click="editImage"><span id="ef-image-drop-label">Click to upload images (JPG, PNG, or WEBP)</span></div>' +
    '<input type="file" id="ef-image-input" accept="image/jpeg,image/png,image/webp" multiple style="display:none" data-change="handleEfImageUpload">' +
    '<div class="featured-image-thumbs" id="ef-image-thumbs"></div>' +
    '<div style="margin-top:18px;display:flex;gap:10px"><button class="btn btn-gold" style="font-size:0.6rem" data-click="saveFeaturedImages">Save story</button><button class="btn btn-ghost" style="font-size:0.6rem" data-click="closeEdit">Cancel</button></div>' +
    '<div id="ef-status" style="font-size:0.66rem;margin-top:10px;display:none"></div>';
  const fields=el("div",{id:"story-fields"});
  for(const [name,label] of Object.entries({series:"Series",photographer:"Photographer",issue:"Issue",instagram:"Instagram",credits:"Team credits",story:"Story"})){
    const long=["story","credits"].includes(name);
    const input=el(long?"textarea":"input",{name,value:entry[name]||"",maxLength:long?10000:300});
    if(long)input.rows=name==="story"?9:4;
    fields.append(el("label",{className:"entry"},label,input));
  }
  $("#ef-image-drop").before(fields);
  $("#modal-box").scrollTop=0;
  renderImageThumbs("ef-image-thumbs", efImages, removeEfImage, moveEfImage);
  document.getElementById("modal-overlay").classList.add("open");
}

async function saveFeaturedImages() {
  if (!efEditingId) return;
  const statusEl = document.getElementById("ef-status");
  const fields=Object.fromEntries(Array.from($("#story-fields").querySelectorAll("[name]"),n=>[n.name,n.value.trim()]));
  if (!fields.series || !fields.photographer || !fields.story || !fields.credits){
    statusEl.textContent="Fill in the series, photographer, story and credits.";
    statusEl.style.display="block";
    return;
  }
  try {
    const res = await fetch(`${API}/api/admin/featured/${encodeURIComponent(efEditingId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        ...fields,
        images: efImages.map(function (i) {
          return i.key;
        }),
      }),
    });
    if (res.ok) {
      const result = await res.json();
      say(result.notified === false ? "Saved. Discord delivery unconfirmed." : "Story saved.");
      document.getElementById("modal-overlay").classList.remove("open");
      _featuredLoaded = false;
      loadAdminFeatured();
    } else {
      const d = await res.json();
      if (statusEl) {
        statusEl.textContent = d.error || "Failed to save.";
        statusEl.style.color = "var(--err)";
        statusEl.style.display = "block";
      }
    }
  } catch (err) {
    statusEl.textContent="Could not confirm the change. Check your connection and retry.";
    statusEl.style.display="block";
  }
}

async function createFeaturedEntry() {
  function g(id) {
    return document.getElementById(id);
  }
  const series = g("nf-series").value.trim();
  const photographer = g("nf-photographer").value.trim();
  const instagram = g("nf-instagram").value.trim();
  const issue = g("nf-issue").value.trim();
  const credits = g("nf-credits").value.trim();
  const story = g("nf-story").value.trim();
  const publish = g("nf-publish").checked;
  const statusEl = g("nf-status");
  if (!series || !photographer || !story || !credits) {
    statusEl.textContent = "Please fill in all required fields.";
    statusEl.style.color = "var(--err)";
    statusEl.style.display = "block";
    return;
  }
  try {
    const res = await fetch(`${API}/api/admin/featured`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        series,
        photographer,
        instagram,
        issue,
        credits,
        story,
        status: publish ? "published" : "draft",
        images: nfImages.map(function (i) {
          return i.key;
        }),
      }),
    });
    if (res.ok) {
      const result = await res.json();
      say(result.notified === false ? "Saved. Discord delivery unconfirmed." : "Entry saved.");
      g("new-featured-form").style.display = "none";
      nfImages = [];
      renderImageThumbs("nf-image-thumbs", nfImages, removeNfImage, moveNfImage);
      _featuredLoaded = false;
      loadAdminFeatured();
    } else {
      const d = await res.json();
      statusEl.textContent = d.error || "Failed to save.";
      statusEl.style.color = "var(--err)";
      statusEl.style.display = "block";
    }
  } catch (err) {
    console.error("[createFeaturedEntry]");
  }
}

let featuredRequest = 0;
async function loadAdminFeatured() {
  if (!adminToken) return;
  const container = document.getElementById("admin-featured-list");
  if (!container) return;
  const request = ++featuredRequest;
  const session = adminToken;
  try {
    await window.homePicks?.beginRefresh();
    if (session !== adminToken || request !== featuredRequest) return;
    const res = await fetch(`${API}/api/admin/featured`, {
      cache: "no-store",
      signal: AbortSignal.timeout(30000),
      headers: { Authorization: `Bearer ${session}` },
    });
    const data = await res.json();
    if (session !== adminToken || request !== featuredRequest) return;
    if (!res.ok) throw Error();
    window.homePicks?.edit(data.featured, data.homePicks);
    loadFeaturePicker(data.featured || []);
    _adminFeaturedCache = {};
    const adminSlugs = reveleFeatureLinks.map((data.featured || []).filter(f => f.status === "published"));
    if (data.featured)
      data.featured.forEach(function (f) {
        _adminFeaturedCache[f.id] = f;
      });
    if (!data.featured || data.featured.length === 0) {
      container.innerHTML = '<div class="admin-empty" style="margin-top:0">No featured entries yet.</div>';
      return;
    }
    container.innerHTML =
      '<div class="featured-editor-list">' +
      data.featured
        .map(function (f) {
          const thumb =
            f.imageUrls && f.imageUrls.length
              ? '<img class="featured-editor-thumb" src="' + escHtml(f.imageUrls[0].url) + '">'
              : '<div class="featured-editor-thumb" style="display:flex;align-items:center;justify-content:center;font-size:0.5rem;color:var(--text-3)">No image</div>';
          return (
            '<div class="featured-editor-item">' +
            thumb +
            '<div class="featured-editor-info"><div class="featured-editor-title">' +
            escHtml(f.series) +
            '</div><div class="featured-editor-meta">' +
            escHtml(f.photographer) +
            " · " +
            escHtml(f.issue) +
            '</div></div><div style="display:flex;align-items:center;gap:8px;flex-shrink:0;flex-wrap:wrap"><span class="feat-badge ' +
            f.status +
            '">' +
            f.status +
            '</span><button class="btn btn-ghost" style="font-size:0.5rem;padding:5px 10px" data-fid="' +
            escHtml(f.id) +
            '" data-click="openFeaturedImageEditor">Edit story</button><button class="btn btn-ghost" style="font-size:0.5rem;padding:5px 10px" data-fid="' +
            escHtml(f.id) +
            '" data-fstatus="' +
            f.status +
            '" data-click="toggleFeaturedStatus">' +
            (f.status === "published" ? "Unpublish" : "Publish") +
            '</button>' + (f.status === "published" ? '<a class="btn btn-ghost" target="_blank" rel="noopener" href="/featured/' + encodeURIComponent(adminSlugs.get(String(f.id)) || f.id) + '">View live ↗</a>' : '') +
            '<button class="admin-del-btn" data-fid="' +
            escHtml(f.id) +
            '" data-fname="' +
            escHtml(f.series) +
            '" data-click="deleteFeaturedEntry">Delete</button></div></div>'
          );
        })
        .join("") +
      "</div>";
  } catch (err) {
    if (session !== adminToken || request !== featuredRequest) return;
    window.homePicks?.loadFailed();
    resetFeaturePicker("Could not load features. Refresh to try again.");
    console.error("[loadAdminFeatured]");
  }
}

async function toggleFeaturedStatus(id, currentStatus) {
  try {
    const response = await fetch(`${API}/api/admin/featured/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: currentStatus === "published" ? "draft" : "published" }),
    });
    if (!response.ok) throw Error();
    const result = await response.json();
    if (result.notified === false) say("Saved. Discord delivery unconfirmed.");
    _featuredLoaded = false;
    loadAdminFeatured();
  } catch (err) {
    say("Could not update the featured story.");
  }
}

async function deleteFeaturedEntry(id, name) {
  if (!confirm('Delete featured entry "' + name + '"?')) return;
  try {
    const response = await fetch(`${API}/api/admin/featured/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (!response.ok) throw Error();
    const result = await response.json();
    if (result.notified === false) say("Saved. Discord delivery unconfirmed.");
    _featuredLoaded = false;
    loadAdminFeatured();
  } catch (err) {
    say("Could not update the featured story.");
  }
}

// Selection uses the existing protected promotion endpoint; no public changes until Publish.
let pickerVersion = 0, pickerBusy = false;
function resetFeaturePicker(message = "") {
  pickerVersion++;
  pickerBusy = false;
  $("#feature-source-list").replaceChildren();
  $("#feature-source-add").disabled = true;
  $("#feature-source-list").inert = false;
  $("#feature-source-status").disabled = false;
  $("#feature-source-refresh").disabled = false;
  $("#feature-source-count").textContent = "";
  $("#feature-source-message").textContent = message;
}
const featureNorm = value => String(value || "").normalize("NFKC").trim().toLowerCase();
function existingFeature(sub, features) {
  return features.find(f => f.submissionId === sub.id ||
    (featureNorm(f.series) && featureNorm(f.series) === featureNorm(sub.series) &&
     featureNorm(f.photographer) === featureNorm(sub.name)));
}
async function featureRequest(path, options = {}, token = adminToken) {
  if (!token || token !== adminToken) throw Error("Session expired.");
  const res = await fetch(API + "/api/admin/" + path, {
    ...options, cache:"no-store", headers:{Authorization:"Bearer " + token}
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Request failed.");
  return data;
}
function countFeaturePicks() {
  const n = $("#feature-source-list").querySelectorAll("input:checked:not(:disabled)").length;
  $("#feature-source-count").textContent = n + " selected";
  $("#feature-source-add").disabled = pickerBusy || !n;
}
async function loadFeaturePicker(features) {
  const token = adminToken, version = ++pickerVersion;
  if (!token || pickerBusy) return;
  const list = $("#feature-source-list"), message = $("#feature-source-message");
  list.replaceChildren();
  $("#feature-source-add").disabled = true;
  $("#feature-source-count").textContent = "";
  message.textContent = "Loading submissions…";
  try {
    const status = $("#feature-source-status").value;
    const data = await featureRequest("subs?status=" + encodeURIComponent(status), {}, token);
    if (version !== pickerVersion || token !== adminToken) return;
    const rows = (data.submissions || []).filter(s => s.status === status);
    for (const sub of rows) {
      const existing = existingFeature(sub, features);
      const hasPhotos = (sub.files || []).some(key => /\.(?:jpe?g|png|webp)$/i.test(key));
      const checkbox = el("input", {type:"checkbox", value:sub.id, disabled:!!existing || !hasPhotos, onchange:countFeaturePicks});
      const info = el("span", {}, el("strong", {}, sub.series || "Untitled"), el("small", {}, (sub.name || "Unknown photographer") + " · " +
        (existing ? (existing.status === "published" ? "Already featured" : "Draft exists") : (hasPhotos ? sub.files.length + " photographs" : "No web-ready photographs"))));
      const row = el("label",{className:"feature-source-row"},checkbox,info);
      list.append(row);
    }
    message.textContent = rows.length ? "" : "No " + status + " submissions found.";
    countFeaturePicks();
  } catch (err) {
    if (version === pickerVersion && token === adminToken) message.textContent = err.message || "Unable to load submissions.";
  }
}
async function addFeatureDrafts(ids) {
  if (!ids.length || pickerBusy || !adminToken) return;
  const token = adminToken;
  pickerBusy = true;
  $("#feature-source-add").disabled = true;
  $("#feature-source-list").inert = true;
  $("#feature-source-status").disabled = true;
  $("#feature-source-refresh").disabled = true;
  let added = 0, skipped = 0, failures = [];
  try {
    const [{featured}, {submissions}] = await Promise.all([featureRequest("featured",{},token),featureRequest("subs",{},token)]);
    for (const id of ids) {
      if (token !== adminToken) break;
      const sub = submissions.find(s => s.id === id);
      if (!sub || !["accepted","shortlist","published"].includes(sub.status)) { failures.push("Submission no longer eligible"); continue; }
      if (existingFeature(sub, featured)) { skipped++; continue; }
      $("#feature-source-message").textContent = "Creating draft " + (added + skipped + failures.length + 1) + " of " + ids.length + "…";
      try {
        await featureRequest("subs/" + encodeURIComponent(id) + "/feature",{method:"POST"},token);
        featured.push({submissionId:id,series:sub.series,photographer:sub.name});
        added++;
      } catch (err) { failures.push((sub.series || "Submission") + ": " + err.message); }
    }
  } catch (err) { failures.push(err.message); }
  finally {
    if (token === adminToken) {
      pickerBusy = false;
      $("#feature-source-list").inert = false;
      $("#feature-source-status").disabled = false;
      $("#feature-source-refresh").disabled = false;
      const summary = added + " draft(s) added; " + skipped + " already featured." + (failures.length ? " " + failures.join("; ") : "");
      say(summary);
      if (activeDesk !== "featured") showDesk("featured"); else loadAdminFeatured();
    }
  }
}
$("#feature-source-add").onclick = () => addFeatureDrafts([...$("#feature-source-list").querySelectorAll("input:checked:not(:disabled)")].map(x=>x.value));
$("#feature-source-refresh").onclick = loadAdminFeatured;
$("#feature-source-status").onchange = () => loadFeaturePicker(Object.values(_adminFeaturedCache));
async function promoteToFeatured(subId, name) {
  if (!confirm('Add "' + name + '" to the Featured Editor as a draft?')) return;
  await addFeatureDrafts([subId]);
}
let publicFeatureSlugs = new Map();
function featurePath(f) {
  return "/featured/" + encodeURIComponent(publicFeatureSlugs.get(String(f.id)) || f.id);
}
function featuredCardHtml(f, wide) {
  const urls = f.imageUrls || [];
  if (urls.length === 0) {
    return (
      '<a class="featured-card featured-card--text" href="' +
      escHtml(featurePath(f)) +
      '">' +
      '<div class="featured-card-copy">' +
      '<div class="featured-card-issue">' +
      escHtml(f.issue) +
      "</div>" +
      '<div class="featured-card-series">' +
      escHtml(f.series) +
      "</div>" +
      '<div class="featured-card-by">By <strong>' +
      escHtml(f.photographer) +
      "</strong></div>" +
      '<div class="featured-card-excerpt">' +
      escHtml((f.story || "").substring(0, 220)) +
      "</div>" +
      '<div class="featured-card-read">Read the spread</div>' +
      "</div></a>"
    );
  }
  return (
    '<a class="featured-card' +
    (wide ? " is-wide" : "") +
    '" href="' +
    escHtml(featurePath(f)) +
    '">' +
    '<img src="' +
    escHtml(urls[0]) +
    '" alt="' +
    escHtml(f.series) +
    '" loading="lazy">' +
    '<div class="featured-card-copy">' +
    '<div class="featured-card-issue">' +
    escHtml(f.issue) +
    "</div>" +
    '<div class="featured-card-series">' +
    escHtml(f.series) +
    "</div>" +
    '<div class="featured-card-by">By <strong>' +
    escHtml(f.photographer) +
    "</strong></div>" +
    '<div class="featured-card-read">View the spread</div>' +
    "</div></a>"
  );
}

async function loadFeatured() {
  if (_featuredLoaded) return;
  const container = document.getElementById("featured-grid-container");
  if (!container) return;
  try {
    const res = await fetch(`${API}/api/featured`);
    if (!res.ok) throw Error();
    const data = await res.json();
    _featuredLoaded = true;
    const items = data.featured || [];
    publicFeatureSlugs = reveleFeatureLinks.map(items);
    if (items.length === 0) {
      container.innerHTML =
        '<div class="featured-empty">No features have been published yet.</div>';
      return;
    }

    const heroIndex = items.findIndex(function (f) {
      return (f.imageUrls || []).length > 0;
    });
    const hero = heroIndex >= 0 ? items[heroIndex] : null;
    const rest = hero
      ? items.filter(function (_, i) {
          return i !== heroIndex;
        })
      : items;

    let html = "";
    if (hero) {
      html +=
        '<a class="featured-hero" href="' +
        escHtml(featurePath(hero)) +
        '">' +
        '<img src="' +
        escHtml(hero.imageUrls[0]) +
        '" alt="' +
        escHtml(hero.series) +
        '">' +
        '<div class="featured-hero-copy">' +
        '<div class="featured-hero-kicker">' +
        escHtml(hero.issue) +
        " &nbsp;·&nbsp; Cover story</div>" +
        '<div class="featured-hero-title">' +
        escHtml(hero.series) +
        "</div>" +
        '<div class="featured-hero-by">By <strong>' +
        escHtml(hero.photographer) +
        "</strong>" +
        (hero.instagram ? " &nbsp;·&nbsp; <span>" + escHtml(hero.instagram) + "</span>" : "") +
        "</div>" +
        "</div></a>";
    }
    if (rest.length) {
      html +=
        '<div class="featured-grid">' +
        rest
          .map(function (f, i) {
            return featuredCardHtml(f, i % 5 === 0);
          })
          .join("") +
        "</div>";
    }
    container.innerHTML = html;
  } catch {
    container.innerHTML = '<div class="featured-empty">Could not load featured content.</div>';
    _featuredLoaded = false;
  }
}

async function viewFeatured(id) {
  if (hiddenPages.has("featured")) return go("home");
  const contentEl = document.getElementById("featured-detail-content");
  if (!contentEl) return;
  contentEl.innerHTML =
    '<div style="padding:80px 40px;font-size:0.74rem;color:var(--text-3);text-align:center">Loading…</div>';
  setPath("/featured/" + encodeURIComponent(id));
  go("featured-detail");
  const view = featureView;
  window.scrollTo(0, 0);
  try {
    let resolvedId = id;
    try {
      const list = await fetch(API + "/api/featured", {signal:AbortSignal.timeout(10000)});
      if (list.ok) {
        const items = (await list.json()).featured || [];
        const item = reveleFeatureLinks.find(items,id);
        if (item) resolvedId = item.id;
        publicFeatureSlugs = reveleFeatureLinks.map(items);
      }
    } catch {}
    const res = await fetch(`${API}/api/featured/${encodeURIComponent(resolvedId)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw Error();
    const data = await res.json();
    if (view !== featureView) return;
    if (!data.item) throw Error();
    history.replaceState(null,"",featurePath(data.item));
    document.title = data.item.series + " — " + data.item.photographer + " | Révèle";
    renderFeaturedDetail(data.item);
  } catch (err) {
    if (view !== featureView) return;
    console.error("viewFeatured failed:");
    contentEl.innerHTML =
      '<div style="color:var(--err);font-size:0.74rem;padding:20px">Could not load this feature.</div>';
  }
}

function renderFeaturedDetail(f) {
  const el = document.getElementById("featured-detail-content");
  if (!el || !f) return;
  const urls = f.imageUrls || [];
  const heroUrl = urls[0];
  const galleryUrls = urls.slice(1);
  _currentGallery = urls;

  const backBtn =
    '<button class="featured-detail-back' +
    (heroUrl ? " featured-detail-back-float" : "") +
    '" data-click="go">Back to Featured</button>';

  let html = "";
  if (heroUrl) {
    html +=
      backBtn +
      '<div class="featured-detail-hero">' +
      '<img src="' +
      escHtml(heroUrl) +
      '" alt="' +
      escHtml(f.series) +
      '">' +
      '<div class="featured-detail-hero-copy">' +
      '<div class="featured-detail-issue">' +
      escHtml(f.issue) +
      "</div>" +
      '<div class="featured-detail-title">' +
      escHtml(f.series) +
      "</div>" +
      '<div class="featured-detail-byline">By <strong>' +
      escHtml(f.photographer) +
      "</strong>" +
      (f.instagram
        ? ' &nbsp;·&nbsp; <span style="color:var(--gold-2)">' + escHtml(f.instagram) + "</span>"
        : "") +
      "</div>" +
      "</div></div>";
  } else {
    html += '<div class="featured-detail-wrap" style="padding-top:100px;padding-bottom:0">' + backBtn + "</div>";
  }

  html += '<div class="featured-detail-wrap">';
  if (!heroUrl) {
    html +=
      '<div class="featured-detail-header"><div class="featured-detail-issue">' +
      escHtml(f.issue) +
      '</div><div class="featured-detail-title">' +
      escHtml(f.series) +
      '</div><div class="featured-detail-byline">By <strong>' +
      escHtml(f.photographer) +
      "</strong>" +
      (f.instagram ? ' &nbsp;·&nbsp; <span style="color:var(--gold)">' + escHtml(f.instagram) + "</span>" : "") +
      "</div></div>";
  }
  html += '<div class="featured-detail-story">' + escHtml(f.story) + "</div>";
  html +=
    '<div class="featured-detail-credits-box"><div class="featured-detail-credits-h">Team Credits</div><div class="featured-detail-credits-txt">' +
    escHtml(f.credits) +
    "</div></div>";
  if (galleryUrls.length) {
    html += '<div class="featured-spread-label">The spread</div>';
    html +=
      '<div class="featured-spread-gallery">' +
      galleryUrls
        .map(function (u, i) {
          return '<img src="' + escHtml(u) + '" alt="" loading="lazy">';
        })
        .join("") +
      "</div>";
  }
  html += "</div>";

  el.innerHTML = html;
  el.querySelectorAll(".featured-spread-gallery img").forEach((img, i) => {
    img.tabIndex = 0;
    img.setAttribute("role", "button");
    img.onclick = () => openLightbox(i+1);
    img.alt = f.series + " — " + (i + 2);
    img.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        img.click();
      }
    };
  });
}

$("#fs-lightbox").oncancel = closeLightbox;
let _currentGallery = [];
let _lightboxIndex = 0;
let pinnedIndex = -1;
function unpin() {
  pinnedIndex = -1;
  $("#compare-image").hidden = true;
  $("#compare-image").removeAttribute("src");
  $("#fs-lightbox").classList.remove("comparing");
  $("#compare-toggle").textContent = "Pin for comparison";
  $("#compare-toggle").setAttribute("aria-pressed", "false");
}
$("#compare-toggle").onclick = () => {
  if (pinnedIndex >= 0) {
    unpin();
    return;
  }
  pinnedIndex = _lightboxIndex;
  $("#compare-image").src = _currentGallery[pinnedIndex];
  $("#compare-image").hidden = false;
  $("#fs-lightbox").classList.add("comparing");
  $("#compare-toggle").setAttribute("aria-pressed", "true");
  $("#compare-toggle").textContent = "Unpin frame " + (pinnedIndex + 1);
  lightboxStep(1);
};
function openLightbox(index) {
  if (!_currentGallery.length) return;
  publication.count("photo");
  unpin();
  $("#compare-toggle").hidden = !adminToken || $("#p-admin").hidden || _currentGallery.length < 2;
  _lightboxIndex = index;
  $("#fs-lightbox-img").src = _currentGallery[_lightboxIndex];
  $("#image-count").value = _lightboxIndex + 1 + " / " + _currentGallery.length;
  $("#fs-lightbox").classList.add("open");
  $("#fs-lightbox").showModal();
}
function closeLightbox() {
  unpin();
  $("#fs-lightbox-img").removeAttribute("src");
  $("#fs-lightbox").close();
  $("#fs-lightbox").classList.remove("open");
}
function lightboxStep(dir) {
  if (!_currentGallery.length) return;
  if (pinnedIndex >= 0 && _currentGallery.length === 2) return;
  do {
    _lightboxIndex = (_lightboxIndex + dir + _currentGallery.length) % _currentGallery.length;
  } while (_lightboxIndex === pinnedIndex);
  $("#fs-lightbox-img").src = _currentGallery[_lightboxIndex];
  $("#image-count").value = _lightboxIndex + 1 + " / " + _currentGallery.length;
}
document.addEventListener("keydown", function (e) {
  if (!$("#fs-lightbox").open) {
    if (e.key === "Escape") closeModal();
    if (!$("#p-issue").hidden && !lp.open) {
      if (e.key === "ArrowLeft") turnPage(page - 1);
      if (e.key === "ArrowRight") turnPage(page + 1);
    }
    return;
  }
  if (e.key === "Escape") closeLightbox();
  if (e.key === "ArrowLeft") lightboxStep(-1);
  if (e.key === "ArrowRight") lightboxStep(1);
});

function escHtml(str) {
  if (typeof str !== "string") return "";
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const securityDialog = $("#admin-security");
const securityForm = securityDialog.querySelector("form");
const securityMessage = securityForm.querySelector("[role=status]");
const securityButton = securityForm.querySelector("button[type=submit]");
let securityMode, securityVersion = 0;
function resetSecurity() {
  securityVersion++;
  securityForm.reset();
  securityMessage.textContent = "";
  $("#security-seed").textContent = $("#security-backup").textContent = "";
  securityButton.disabled = false;
}
securityDialog.onclose = resetSecurity;

function openSecurity(mode) {
  resetSecurity();
  securityMode = mode;
  const password = mode === "password";
  $("#security-title").textContent = password ? "Change admin password"
    : mode === "setup" ? "Two-step sign-in" : "Turn off two-step sign-in";
  $("#security-description").textContent = password
    ? "Changing your password signs all editors out. Save your new password before continuing."
    : mode === "setup"
      ? "Pair an authenticator app. Everyone using this editor account will need a code at sign-in."
      : "All editors will be signed out. You’ll need only your password next time.";
  $("#security-new").hidden = $("#security-confirm").hidden = !password;
  securityForm.elements.password.disabled = securityForm.elements.confirm.disabled = !password;
  $("#security-pair").hidden = true;
  securityForm.elements.saved.required = false;
  $("#security-code").hidden = !twoStep;
  securityForm.elements.code.required = twoStep;
  securityButton.textContent = password ? "Save and sign out" : mode === "setup" ? "Get setup key" : "Turn off and sign out";
  securityDialog.showModal();
}
securityForm.onsubmit = async event => {
  event.preventDefault();
  if (securityButton.disabled) return;
  const {current, password, confirm, code} = Object.fromEntries(new FormData(securityForm));
  if (password !== confirm) {
    securityMessage.textContent = "Those passwords don’t match.";
    return;
  }
  if (securityMode !== "setup" && !siteEditor.canSignOut()) return;
  const version = securityVersion;
  securityButton.disabled = true;
  securityMessage.textContent = "Verifying…";
  try {
    const result = await desk.api(securityMode === "password" ? "password" : "security/" + securityMode,
      "POST", {current, password, code});
    if (securityMode === "setup" && result.secret) {
      if (version !== securityVersion || !securityDialog.open) return;
      $("#security-seed").textContent = result.secret;
      $("#security-backup").textContent = result.backup;
      $("#security-pair").hidden = $("#security-code").hidden = false;
      securityForm.elements.code.required = securityForm.elements.saved.required = true;
      securityButton.textContent = "Enable and sign out";
      securityMessage.textContent = "";
      securityMode = "enable";
      return;
    }
    if (!result.success) throw Error("Could not save your settings.");
    adminLogout(true);
    $("#admin-pw-err").textContent = "Security settings saved. Sign in again with a fresh code if enabled.";
  } catch (err) {
    if (version === securityVersion) securityMessage.textContent = err.message;
  } finally {
    if (version === securityVersion) securityButton.disabled = false;
  }
};
// Delegate only actions defined in this bundle. Record IDs stay in DOM data attributes.
const controls = {
  submitForm(event){submitForm()},
  copy(event){copy(document.querySelector('#p-press .big').textContent)},
  exitAdmin(event){if (siteEditor.canSignOut()) adminLogout()},
  loginOnEnter(event){if (event.key === 'Enter') adminLogin();},
  adminLogin(event){adminLogin()},
  showDesk(event){showDesk('inbox')},
  setFilter(event){setFilter(this.dataset.status)},
  selectAll(event){selectAll(this.checked)},
  debounceAdminLoad(event){debounceAdminLoad()},
  filterInbox(event){filterInbox()},
  loadAdmin(event){loadAdmin()},
  clearInbox(event){clearInbox()},
  exportCSV(event){exportCSV()},
  bulkAccepted(event){bulkAction('status', 'accepted')},
  bulkShortlist(event){bulkAction('status', 'shortlist')},
  bulkDeclined(event){bulkAction('status', 'declined')},
  bulkDelete(event){bulkAction('delete')},
  loadAlerts(event){loadAlerts()},
  renderAlerts(event){renderAlerts()},
  openNewFeaturedForm(event){openNewFeaturedForm()},
  newImage(event){document.getElementById('nf-image-input').click()},
  handleNfImageUpload(event){handleNfImageUpload(this.files)},
  createFeaturedEntry(event){createFeaturedEntry()},
  cancelEntry(event){document.getElementById('new-featured-form').style.display = 'none'},
  closeDialog(event){this.closest('dialog').close()},
  overlay(event){closeModal(event)},
  closeModal(event){closeModal()},
  closeBackdrop(event){if (event.target === this) closeLightbox();},
  closeLightbox(event){closeLightbox()},
  previousFrame(event){lightboxStep(-1)},
  nextFrame(event){lightboxStep(1)},
  rateSub(event){rateSub(this.dataset.sid,parseInt(this.dataset.n))},
  toggleBulk(event){toggleBulk(this.dataset.row)},
  updateSubStatus(event){updateSubStatus(this.dataset.row,this.value)},
  markAsRead(event){markAsRead(this.dataset.row,this);viewSubDetail(this.dataset.row)},
  promoteToFeatured(event){promoteToFeatured(this.dataset.sid,this.dataset.sname)},
  deleteSub(event){deleteSub(this.dataset.sid,this.dataset.sname)},
  copyAddress(event){navigator.clipboard.writeText(this.dataset.email).then(()=>{this.textContent='Copied!';setTimeout(()=>{this.textContent='Copy email'},2000)})},
  editSubDetails(event){editSubDetails()},
  deleteSubmissionFiles(event){deleteSubmissionFiles(this.dataset.subid)},
  saveNotes(event){saveNotes(this.dataset.subid)},
  saveSubDetails(event){saveSubDetails()},
  viewSubDetail(event){viewSubDetail(window._editSub.id)},
  editImage(event){document.getElementById('ef-image-input').click()},
  handleEfImageUpload(event){handleEfImageUpload(this.files)},
  saveFeaturedImages(event){saveFeaturedImages()},
  closeEdit(event){document.getElementById('modal-overlay').classList.remove('open')},
  openFeaturedImageEditor(event){openFeaturedImageEditor(this.dataset.fid)},
  toggleFeaturedStatus(event){toggleFeaturedStatus(this.dataset.fid,this.dataset.fstatus)},
  deleteFeaturedEntry(event){deleteFeaturedEntry(this.dataset.fid,this.dataset.fname)},
  viewFeatured(event){viewFeatured(this.dataset.fid)},
  go(event){go('featured')},
  copyDraft(event){navigator.clipboard.writeText(document.getElementById(this.dataset.draft).value).then(()=>{this.textContent="Copied!";setTimeout(()=>{this.textContent="Copy email"},2000)})},
};
for(const eventType of ['click','input','change','keydown']){
  document.addEventListener(eventType,event=>{
    const node=event.target.closest?.('[data-'+eventType+']');
    const action=node?.dataset[eventType];
    if(node&&Object.hasOwn(controls,action))controls[action].call(node,event);
  });
}
document.addEventListener("error",event=>{
  if(event.target.matches?.('img[data-remove-on-error]'))event.target.remove()
},true);

publication.start();
desk.start();
if (location.pathname==="/admin") route();
else document.documentElement.classList.add("booting");
checkBackend();
loadDeadline();
setInterval(updateCountdown, 1000);

