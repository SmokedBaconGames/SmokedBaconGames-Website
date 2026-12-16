/* Smoked Bacon Games — visual site editor.
 *
 * Runs entirely in the browser. Reads and writes the site's files in the
 * GitHub repo using a fine-grained token that only lives in this browser.
 * Every Save is one git commit on main; GitHub Pages then rebuilds the site.
 *
 * Previews are rendered with the site's real Jekyll templates (via liquidjs),
 * so what you see here is what the live page will look like.
 */
(() => {
  "use strict";

  // ---------------------------------------------------------------- config
  const REPO = "SmokedBaconGames/SmokedBaconGames-Website";
  const BRANCH = "main";
  const SITE_URL = "https://smokedbacongames.com";
  const TOKEN_KEY = "sbg-editor-token";
  const DEV = ["localhost", "127.0.0.1"].includes(location.hostname) && new URLSearchParams(location.search).has("dev");
  const MAX_UPLOAD_MB = 50;

  const PLATFORM_SUGGESTIONS = ["Steam", "itch.io", "Google Play", "App Store", "Epic Games", "GOG", "Nintendo Switch", "PlayStation", "Xbox", "Web browser"];
  const SOCIAL_SUGGESTIONS = ["Discord", "Reddit", "Twitch", "YouTube", "X / Twitter", "Instagram", "TikTok", "Bluesky", "Facebook", "Threads", "Patreon", "Kickstarter"];

  // ---------------------------------------------------------------- schemas
  // Field types: string, text (markdown), bool, select, image, file, strings, list, gallery, color, kitlink
  const KV = (a, b, c) => [
    { key: a[0], label: a[1], type: "string", placeholder: a[2] },
    { key: b[0], label: b[1], type: "string", placeholder: b[2] },
    ...(c ? [{ key: c[0], label: c[1], type: c[3] || "string", placeholder: c[2] }] : []),
  ];

  const TRAILERS = { key: "trailers", label: "Trailers", type: "list", item: "trailer", wide: true,
    hint: "Paste a YouTube link, or upload a video file (under 50 MB — use YouTube for bigger ones).",
    fields: [
      { key: "title", label: "Title", type: "string", placeholder: "Release date trailer" },
      { key: "url", label: "YouTube / link", type: "string", placeholder: "https://www.youtube.com/watch?v=…" },
      { key: "file", label: "Or upload video", type: "file", accept: "video/mp4,video/webm" },
      { key: "poster", label: "Thumbnail", type: "image" },
    ] };
  const ACCOLADES = [
    { key: "awards", label: "Awards & recognition", type: "list", item: "award",
      fields: KV(["title", "Award", "Best Puzzle Game"], ["detail", "Event / year", "Indie Fest 2027"]) },
    { key: "quotes", label: "Pullquotes", type: "list", item: "quote", wide: true,
      fields: [
        { key: "quote", label: "Quote", type: "text", rows: 2, placeholder: "One of the coziest games this year" },
        { key: "outlet", label: "Outlet", type: "string", placeholder: "IGN" },
        { key: "author", label: "Author (optional)", type: "string" },
        { key: "url", label: "Article link", type: "string", placeholder: "https://…" },
      ] },
  ];
  const TEAM = [
    { key: "credits", label: "Team", type: "list", item: "person", fields: KV(["name", "Name"], ["role", "Role", "Art & animation"], ["url", "Link", "https://…"]) },
    { key: "links", label: "Additional links", type: "list", item: "link", fields: KV(["title", "Title", "Devlog"], ["url", "Link", "https://…"], ["description", "Short description"]) },
    { key: "contacts", label: "Contact", type: "list", item: "contact", hint: "Leave empty on a game to use the studio contacts.",
      fields: KV(["label", "Label", "Press"], ["email", "Email", "press@…"], ["url", "Or link", "https://…"]) },
  ];
  const MEDIA_SECTIONS = [
    { title: "Trailers", icon: "🎬", fields: [TRAILERS, { key: "monetization", label: "Video monetization statement", type: "text", rows: 3 }] },
    { title: "Screenshots", icon: "🖼️", fields: [{ key: "screenshots", label: "Screenshots", type: "gallery", hint: "Drop several at once. Drag to reorder. A “Download all as ZIP” button is made automatically." }] },
    { title: "Logos & key art", icon: "✨", fields: [
      { key: "logos", label: "Logos", type: "gallery", hint: "Transparent PNGs work best." },
      { key: "key_art", label: "Key art / wallpapers", type: "gallery" },
      { key: "press_zip", label: "Custom press kit .zip (optional)", type: "file", accept: ".zip", hint: "Leave empty — the Download images button zips everything automatically." },
    ] },
    { title: "Accolades", icon: "🏆", fields: ACCOLADES },
  ];
  const TEXT_FIELDS = [
    { key: "pitch", label: "Pitch", type: "text", rows: 3, hint: "2–3 punchy sentences." },
    { key: "description_heading", label: "Description hook line", type: "string", placeholder: "The coziest toy-sorting game ever made" },
    { key: "description", label: "Description", type: "text", rows: 8 },
    { key: "features", label: "Features", type: "strings", item: "feature", placeholder: "Over 2300 toys to sort" },
    { key: "history", label: "History (optional)", type: "text", rows: 4 },
  ];

  const KIT_SCHEMA = [
    { title: "Basics", icon: "🎮", open: true, fields: [
      { key: "title", label: "Game name", type: "string", required: true },
      { key: "listed", label: "Show in the press kit library", type: "bool", hint: "Off = hidden from the library; the page still works by direct link (good for embargoes)." },
      { key: "theme", label: "Page theme", type: "select", options: ["light", "dark"] },
    ] },
    { title: "Artwork", icon: "🎨", open: true, fields: [
      { key: "cover_image", label: "Cover (portrait, 2:3)", type: "image", hint: "Your Steam library capsule (600×900) is perfect." },
      { key: "header_image", label: "Banner (wide)", type: "image" },
    ] },
    { title: "Factsheet", icon: "📋", fields: [
      { key: "developer", label: "Developer", type: "string", placeholder: "Smoked Bacon Games (leave empty)" },
      { key: "developer_location", label: "Developer based in", type: "string", placeholder: "India" },
      { key: "publisher", label: "Publisher", type: "string" },
      { key: "publisher_location", label: "Publisher based in", type: "string" },
      { key: "release_status", label: "Release status", type: "select", options: ["", "Announced", "In development", "Pre-release", "Early Access", "Released"] },
      { key: "release_dates", label: "Release dates", type: "list", item: "date", fields: KV(["platform", "Platform", "Steam"], ["date", "Date", "26 February 2027 / TBA"]) },
      { key: "prices", label: "Price", type: "list", item: "price", fields: KV(["price", "Price", "$6.99"], ["platform", "Platform", "Steam"]) },
      { key: "genres", label: "Genres", type: "strings", item: "genre", placeholder: "Casual" },
      { key: "languages", label: "Languages", type: "string", placeholder: "English, French, German…" },
    ] },
    { title: "Stores & social", icon: "🔗", fields: [
      { key: "platforms", label: "Platforms / stores", type: "list", item: "platform", badges: PLATFORM_SUGGESTIONS,
        fields: KV(["name", "Platform", "Steam"], ["url", "Store link", "https://store.steampowered.com/app/…"]) },
      { key: "social", label: "Social media", type: "list", item: "social link", badges: SOCIAL_SUGGESTIONS, hint: "Leave empty to use the studio's social links.",
        fields: KV(["name", "Name", "Discord"], ["url", "Link", "https://…"]) },
      { key: "website", label: "Website", type: "string", placeholder: "https://…" },
    ] },
    { title: "Pitch & description", icon: "✍️", fields: TEXT_FIELDS },
    ...MEDIA_SECTIONS,
    { title: "About & team", icon: "👥", fields: [
      { key: "about_developer", label: "About the developer", type: "text", rows: 3, hint: "Leave empty to use the studio boilerplate." },
      ...TEAM,
    ] },
  ];

  const STUDIO_SCHEMA = [
    { title: "Studio", icon: "🥓", open: true, fields: [
      { key: "name", label: "Studio name", type: "string" },
      { key: "tagline", label: "Tagline", type: "string" },
      { key: "based_in", label: "Based in", type: "string" },
      { key: "founded", label: "Founding date", type: "string" },
      { key: "press_contact", label: "Press contact email", type: "string" },
      { key: "website", label: "Website", type: "string" },
      { key: "theme", label: "Page theme", type: "select", options: ["light", "dark"] },
      { key: "boilerplate", label: "Boilerplate", type: "text", rows: 3, hint: "Short “About us” paragraph shown on every game's press kit." },
    ] },
    { title: "Artwork", icon: "🎨", fields: [
      { key: "cover_image", label: "Cover / logo", type: "image" },
      { key: "header_image", label: "Banner (wide)", type: "image" },
    ] },
    { title: "Social", icon: "🔗", fields: [
      { key: "social", label: "Social media", type: "list", item: "social link", badges: SOCIAL_SUGGESTIONS, fields: KV(["name", "Name", "Discord"], ["url", "Link", "https://…"]) },
    ] },
    { title: "Description", icon: "✍️", fields: TEXT_FIELDS },
    ...MEDIA_SECTIONS,
    { title: "Team & contact", icon: "👥", fields: TEAM },
  ];

  const CARD_SCHEMA = [
    { title: "Card", icon: "🃏", open: true, fields: [
      { key: "name", label: "Name", type: "string", required: true },
      { key: "tag", label: "Tag", type: "string", placeholder: "In development", suggestions: ["Play now", "Out now", "Coming soon", "In development", "Prototype", "Unannounced"] },
      { key: "tag_style", label: "Tag colour", type: "select", options: ["highlight", "muted"], labels: ["Orange", "Beige"] },
      { key: "description", label: "Description", type: "text", rows: 3 },
      { key: "presskit", label: "Clicking the card opens", type: "kitlink" },
    ] },
    { title: "Picture", icon: "🖼️", open: true, fields: [
      { key: "image", label: "Picture", type: "image", hint: "Leave empty to show the emoji icon instead." },
      { key: "icon", label: "Emoji icon", type: "string", placeholder: "🎮", suggestions: ["🎮", "🐛", "🔒", "🧸", "🍩", "👾", "🚀", "🧩"] },
      { key: "background", label: "Background", type: "color" },
      { key: "image_fit", label: "Picture fit", type: "select", options: ["contain", "cover"], labels: ["Show whole picture", "Fill the box (may crop)"] },
    ] },
    { title: "Button (optional)", icon: "🔘", open: true, fields: [
      { key: "button_label", label: "Button text", type: "string", placeholder: "Play in browser" },
      { key: "button_url", label: "Button link", type: "string", placeholder: "/play/" },
    ] },
  ];

  // ---------------------------------------------------------------- state
  const S = {
    token: null,
    files: {},          // path -> blob sha at load (for conflict detection)
    kits: [],           // {slug, path, data, body, dirty, isNew, deleted}
    studio: null,       // {path, data, dirty}
    games: null,        // {path, data, dirty}
    tpl: {},            // template sources
    data: {},           // brands, icons
    uploads: new Map(), // repo path -> {file, url}
    committed: new Set(), // uploads already saved to GitHub
    tab: "kits",
    kitSlug: null,
    card: 0,
    device: "desktop",
    saving: false,
  };

  // ---------------------------------------------------------------- helpers
  const $ = (sel, root = document) => root.querySelector(sel);
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "html") el.innerHTML = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : String(kid));
    return el;
  }
  const slugify = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const fileSafe = (name) => { const m = name.match(/^(.*?)(\.[a-z0-9]+)?$/i); return (slugify(m[1]) || "file") + (m[2] || "").toLowerCase(); };
  const clone = (o) => JSON.parse(JSON.stringify(o ?? null));
  const isBlank = (v) => v == null || v === "" || (Array.isArray(v) && v.length === 0);
  let toastTimer;
  function toast(msg, kind = "info", ms = 4000) {
    const t = $("#toast");
    t.className = "toast toast--" + kind;
    t.innerHTML = "";
    t.append(...(Array.isArray(msg) ? msg : [msg]));
    t.hidden = false;
    clearTimeout(toastTimer);
    if (ms) toastTimer = setTimeout(() => (t.hidden = true), ms);
  }
  const b64ToText = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, "")), (c) => c.charCodeAt(0)));
  const fileToB64 = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(file); });
  function brandFor(name) {
    const n = String(name || "").toLowerCase();
    for (const b of S.data.brands || []) if (n.includes(b.match)) return b;
    return null;
  }

  // ---------------------------------------------------------------- backends
  const GitHub = {
    async api(path, opts = {}) {
      const res = await fetch("https://api.github.com/repos/" + REPO + path, {
        ...opts,
        headers: { Authorization: "Bearer " + S.token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(opts.headers || {}) },
        cache: "no-store",
      });
      if (!res.ok) {
        let msg = res.status + " " + res.statusText;
        try { msg = (await res.json()).message || msg; } catch (e) {}
        const err = new Error(msg); err.status = res.status; throw err;
      }
      return res.status === 204 ? null : res.json();
    },
    async check() {
      const repo = await this.api("");
      return repo;
    },
    async tree() {
      const ref = await this.api("/git/ref/heads/" + BRANCH);
      const commit = await this.api("/git/commits/" + ref.object.sha);
      const tree = await this.api("/git/trees/" + commit.tree.sha + "?recursive=1");
      const files = {};
      for (const e of tree.tree) if (e.type === "blob") files[e.path] = e.sha;
      return { head: ref.object.sha, tree: commit.tree.sha, files };
    },
    async read(path) {
      const sha = S.files[path];
      if (!sha) throw new Error("Missing file: " + path);
      const blob = await this.api("/git/blobs/" + sha);
      return b64ToText(blob.content);
    },
    async commit(changes, message) {
      // changes: [{path, text} | {path, file} | {path, delete:true}]
      const now = await this.tree();
      const conflicts = changes.filter((c) => S.files[c.path] && now.files[c.path] && S.files[c.path] !== now.files[c.path]);
      if (conflicts.length && !confirm(
        "These files were changed somewhere else (maybe Pages CMS) since you opened the editor:\n\n" +
        conflicts.map((c) => "• " + c.path).join("\n") +
        "\n\nOK = overwrite them with your version.  Cancel = stop, so you can reload and redo your changes.")) {
        throw new Error("Save cancelled. Reload the editor to get the latest version.");
      }
      const entries = [];
      const newShas = {};
      for (const c of changes) {
        if (c.delete) { if (now.files[c.path]) entries.push({ path: c.path, mode: "100644", type: "blob", sha: null }); continue; }
        const body = c.file
          ? { content: await fileToB64(c.file), encoding: "base64" }
          : { content: c.text, encoding: "utf-8" };
        const blob = await this.api("/git/blobs", { method: "POST", body: JSON.stringify(body) });
        entries.push({ path: c.path, mode: "100644", type: "blob", sha: blob.sha });
        newShas[c.path] = blob.sha;
      }
      const tree = await this.api("/git/trees", { method: "POST", body: JSON.stringify({ base_tree: now.tree, tree: entries }) });
      const commit = await this.api("/git/commits", { method: "POST", body: JSON.stringify({ message, tree: tree.sha, parents: [now.head] }) });
      await this.api("/git/refs/heads/" + BRANCH, { method: "PATCH", body: JSON.stringify({ sha: commit.sha }) });
      // Remember the new state so the next save's conflict check is accurate.
      Object.assign(S.files, now.files, newShas);
      for (const c of changes) if (c.delete) delete S.files[c.path];
      return commit;
    },
  };

  // Local testing only (http://localhost:PORT/admin/?dev): reads files from a
  // plain static server at the repo root and never writes anything.
  const Dev = {
    async check() { return { full_name: REPO + " (local test mode)" }; },
    async tree() {
      const files = {};
      const index = await (await fetch("/_presskit/")).text();
      for (const m of index.matchAll(/href="([^"]+\.md)"/g)) files["_presskit/" + decodeURIComponent(m[1])] = "dev";
      for (const p of ["_data/studio.yml", "_data/games.yml", "_data/brands.yml", "_data/icons.yml", "_layouts/base.html", "_includes/presskit-body.html", "_includes/badge.html", "_includes/zip-button.html", "index.html"]) files[p] = "dev";
      return { files };
    },
    async read(path) { const r = await fetch("/" + path, { cache: "no-store" }); if (!r.ok) throw new Error("Missing " + path); return r.text(); },
    async commit(changes, message) {
      window.__lastCommit = { message, changes: changes.map((c) => ({ path: c.path, delete: !!c.delete, size: c.file ? c.file.size : (c.text || "").length, text: c.text })) };
      console.log("DEV commit", window.__lastCommit);
      return { sha: "dev" };
    },
  };
  const backend = DEV ? Dev : GitHub;

  // ---------------------------------------------------------------- loading
  function splitFrontMatter(text) {
    const m = text.replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n?---\n?([\s\S]*)$/);
    return m ? { fm: m[1], body: m[2] } : { fm: "", body: text };
  }
  async function loadAll() {
    const t = await backend.tree();
    S.files = t.files;
    const read = (p) => backend.read(p);
    const [base, body, badge, zip, index, studio, games, brands, icons] = await Promise.all([
      "_layouts/base.html", "_includes/presskit-body.html", "_includes/badge.html", "_includes/zip-button.html", "index.html",
      "_data/studio.yml", "_data/games.yml", "_data/brands.yml", "_data/icons.yml",
    ].map(read));
    S.tpl = { base, index: splitFrontMatter(index).body, "presskit-body.html": body, "badge.html": badge, "zip-button.html": zip };
    S.data = { brands: jsyaml.load(brands) || [], icons: jsyaml.load(icons) || {} };
    S.studio = { path: "_data/studio.yml", data: jsyaml.load(studio) || {}, dirty: false };
    S.games = { path: "_data/games.yml", data: jsyaml.load(games) || { games: [] }, dirty: false };
    if (!Array.isArray(S.games.data.games)) S.games.data.games = [];
    const kitPaths = Object.keys(S.files).filter((p) => /^_presskit\/[^/]+\.md$/.test(p)).sort();
    S.kits = await Promise.all(kitPaths.map(async (path) => {
      const { fm, body } = splitFrontMatter(await read(path));
      return { slug: path.slice(10, -3), path, data: jsyaml.load(fm) || {}, body, dirty: false };
    }));
    S.kitSlug = S.kits[0] ? S.kits[0].slug : null;
  }

  // ---------------------------------------------------------------- preview rendering
  let liquid;
  function setupLiquid() {
    liquid = new liquidjs.Liquid({
      jekyllInclude: true, dynamicPartials: false, extname: "", cache: false,
      templates: { "presskit-body.html": S.tpl["presskit-body.html"], "badge.html": S.tpl["badge.html"], "zip-button.html": S.tpl["zip-button.html"] },
    });
    liquid.registerFilter("markdownify", (v) => (v == null ? "" : marked.parse(String(v))));
    liquid.registerFilter("slugify", (v) => slugify(v));
    liquid.registerFilter("jsonify", (v) => JSON.stringify(v ?? null));
    liquid.registerFilter("absolute_url", (v) => (/^https?:/.test(v || "") ? v : SITE_URL + (v || "")));
    liquid.registerFilter("relative_url", (v) => v || "");
  }
  function siteObject() {
    const kits = S.kits.filter((k) => !k.deleted).map((k) => ({ ...k.data, slug: k.slug, url: "/presskit/" + k.slug + "/" }));
    return {
      title: "Smoked Bacon Games", url: SITE_URL, time: new Date(),
      data: { studio: S.studio.data, games: S.games.data, brands: S.data.brands, icons: S.data.icons },
      presskit: kits,
    };
  }
  async function renderPreviewHtml() {
    const site = siteObject();
    if (S.tab === "home") {
      return liquid.parseAndRender(S.tpl.index, { site, page: {}, jekyll: { environment: "production" } });
    }
    let page, kind;
    if (S.tab === "studio") { page = { ...S.studio.data, title: "Studio Press Kit", url: "/presskit/studio/" }; kind = "studio"; }
    else {
      const kit = currentKit();
      if (!kit) return "<!doctype html><html><body style='font-family:sans-serif;padding:40px;color:#6e625b'>No press kit selected.</body></html>";
      page = { ...kit.data, url: "/presskit/" + kit.slug + "/" }; kind = "game";
    }
    const content = await liquid.parseAndRender('{% include presskit-body.html kit=page kind="' + kind + '" %}', { site, page });
    return liquid.parseAndRender(S.tpl.base, { site, page: { ...page, nav: "presskit" }, content });
  }
  function withUploads(html) {
    for (const [path, up] of S.uploads) {
      const p = "/" + path;
      html = html.split(p).join(up.url).split(encodeURI(p)).join(up.url);
    }
    return html;
  }
  let previewKey = null, previewTimer = null, previewBusy = false, previewAgain = false;
  function schedulePreview(now) {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(updatePreview, now ? 0 : 300);
  }
  async function updatePreview() {
    const frame = $("#preview");
    if (!frame) return;
    if (previewBusy) { previewAgain = true; return; }
    previewBusy = true;
    try {
      // <base href="/"> so relative links in the templates (e.g. "styles.css") resolve like on the live site.
      const html = withUploads(await renderPreviewHtml()).replace(/<head([^>]*)>/i, '<head$1><base href="/">');
      const key = S.tab + ":" + (S.tab === "kits" ? S.kitSlug : "");
      const doc = frame.contentDocument;
      if (key === previewKey && doc && doc.body && doc.readyState === "complete") {
        const parsed = new DOMParser().parseFromString(html, "text/html");
        doc.body.className = parsed.body.className;
        doc.body.innerHTML = parsed.body.innerHTML;
      } else {
        previewKey = key;
        frame.onload = () => {
          const d = frame.contentDocument;
          d.addEventListener("click", (e) => {
            const a = e.target.closest("a");
            if (!a) return;
            e.preventDefault();
            const href = a.getAttribute("href") || "";
            if (href.startsWith("#")) { const t = d.getElementById(href.slice(1)); if (t) t.scrollIntoView({ behavior: "smooth" }); }
          });
          if (S.tab === "home") setTimeout(() => { const g = d.getElementById("games"); if (g) d.documentElement.scrollTop = g.offsetTop - 70; }, 400);
        };
        frame.srcdoc = html;
      }
      $("#preview-error").hidden = true;
    } catch (e) {
      console.error(e);
      const box = $("#preview-error");
      box.textContent = "Preview error: " + e.message;
      box.hidden = false;
    } finally {
      previewBusy = false;
      if (previewAgain) { previewAgain = false; schedulePreview(true); }
    }
  }

  // ---------------------------------------------------------------- dirty tracking
  function markDirty(doc) {
    doc.dirty = true;
    updateSaveButton();
    schedulePreview();
  }
  function pendingChanges() {
    const list = [];
    for (const k of S.kits) if (k.dirty || k.deleted || k.isNew) list.push(k);
    if (S.studio.dirty) list.push(S.studio);
    if (S.games.dirty) list.push(S.games);
    return list;
  }
  function updateSaveButton() {
    const btn = $("#save");
    if (!btn) return;
    const n = pendingChanges().length;
    btn.disabled = n === 0 || S.saving;
    btn.textContent = S.saving ? "Saving…" : n ? "Save changes (" + n + ")" : "All saved";
    btn.classList.toggle("btn--pulse", n > 0 && !S.saving);
  }
  window.addEventListener("beforeunload", (e) => { if (pendingChanges().length) { e.preventDefault(); e.returnValue = ""; } });

  // ---------------------------------------------------------------- uploads
  function uploadFolder() {
    if (S.tab === "home") return "assets/games";
    if (S.tab === "studio") return "assets/presskit/studio";
    return "assets/presskit/" + (S.kitSlug || "misc");
  }
  function addUpload(file) {
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
      toast(file.name + " is " + (file.size / 1048576).toFixed(0) + " MB — the limit is " + MAX_UPLOAD_MB + " MB. Use YouTube for big videos.", "error", 7000);
      return null;
    }
    const folder = uploadFolder();
    let name = fileSafe(file.name), path = folder + "/" + name, i = 2;
    while (S.uploads.has(path) || S.files[path]) { path = folder + "/" + name.replace(/(\.[a-z0-9]+)?$/, "-" + i++ + "$1"); }
    S.uploads.set(path, { file, url: URL.createObjectURL(file) });
    return "/" + path;
  }
  const srcFor = (v) => { if (!v) return ""; const up = S.uploads.get(String(v).replace(/^\//, "")); return up ? up.url : v; };
  // Uploads still referenced by some document (unused ones are not committed).
  function usedUploads(texts) {
    const all = texts.join("\n");
    return [...S.uploads.keys()].filter((p) => !S.committed.has(p) && all.includes("/" + p));
  }

  // ---------------------------------------------------------------- form widgets
  function fieldWrap(f, control, extra) {
    return h("div", { class: "field" + (f.type === "bool" ? " field--bool" : "") },
      h("label", { class: "field__label" }, f.label, f.required ? h("span", { class: "req" }, " *") : null),
      control,
      f.hint ? h("p", { class: "field__hint" }, f.hint) : null,
      extra || null);
  }
  function datalist(values) {
    const id = "dl-" + Math.random().toString(36).slice(2);
    return { id, el: h("datalist", { id }, values.map((v) => h("option", { value: v }))) };
  }

  function renderField(f, obj, doc, rerender) {
    const set = (v) => { obj[f.key] = v; markDirty(doc); };
    const val = obj[f.key];
    switch (f.type) {
      case "string": {
        const dl = f.suggestions ? datalist(f.suggestions) : null;
        const input = h("input", { type: "text", value: val ?? "", placeholder: f.placeholder || "", list: dl ? dl.id : null,
          oninput: (e) => set(e.target.value) });
        return fieldWrap(f, input, dl ? dl.el : null);
      }
      case "text": {
        const ta = h("textarea", { rows: f.rows || 4, placeholder: f.placeholder || "", oninput: (e) => { set(e.target.value); autoGrow(e.target); } });
        ta.value = val ?? "";
        requestAnimationFrame(() => autoGrow(ta));
        return fieldWrap(f, h("div", { class: "md" }, ta, f.rows > 2 ? h("span", { class: "md__hint" }, "**bold**  *italic*  - list") : null));
      }
      case "bool": {
        const input = h("input", { type: "checkbox", class: "switch", onchange: (e) => set(e.target.checked) });
        input.checked = !!val;
        return fieldWrap(f, input);
      }
      case "select": {
        const sel = h("select", { onchange: (e) => set(e.target.value) },
          f.options.map((o, i) => h("option", { value: o, selected: (val ?? "") === o }, (f.labels && f.labels[i]) || o || "—")));
        return fieldWrap(f, sel);
      }
      case "color": {
        const isHex = /^#[0-9a-f]{6}$/i.test(val || "");
        const text = h("input", { type: "text", value: val ?? "", placeholder: "#fbeee2 or a CSS gradient", oninput: (e) => { set(e.target.value); swatch.style.background = e.target.value; if (/^#[0-9a-f]{6}$/i.test(e.target.value)) picker.value = e.target.value; } });
        const picker = h("input", { type: "color", value: isHex ? val : "#fbeee2", oninput: (e) => { text.value = e.target.value; set(e.target.value); swatch.style.background = e.target.value; } });
        const swatch = h("span", { class: "swatch", style: { background: val || "#fbeee2" } });
        const presets = ["#fbeee2", "#f7fdda", "#c9a8f0", "#bfe3ff", "#ffd6e0", "linear-gradient(135deg, #2a201b, #3b2c24)"];
        return fieldWrap(f, h("div", { class: "color" }, picker, text,
          h("div", { class: "color__presets" }, presets.map((p) => h("button", { type: "button", class: "chip-swatch", title: p, style: { background: p },
            onclick: () => { text.value = p; set(p); swatch.style.background = p; } })))));
      }
      case "kitlink": {
        const opts = [["", "Nothing (card not clickable)"], ...S.kits.filter((k) => !k.deleted).map((k) => ["/presskit/" + k.slug + "/", "Press kit: " + (k.data.title || k.slug)])];
        if (val && !opts.some((o) => o[0] === val)) opts.push([val, val]);
        return fieldWrap(f, h("select", { onchange: (e) => set(e.target.value) }, opts.map(([v, l]) => h("option", { value: v, selected: (val || "") === v }, l))));
      }
      case "image":
      case "file":
        return fieldWrap(f, fileBox(f, val, (v) => { set(v); rerender(); }));
      case "strings": {
        const arr = Array.isArray(val) ? val : (obj[f.key] = []);
        const list = h("div", { class: "rows" });
        const draw = () => {
          list.innerHTML = "";
          arr.forEach((s, i) => list.append(sortableRow(arr, i, doc, draw,
            h("input", { type: "text", value: s ?? "", placeholder: f.placeholder || "", oninput: (e) => { arr[i] = e.target.value; markDirty(doc); } }))));
          list.append(h("button", { type: "button", class: "add", onclick: () => { arr.push(""); markDirty(doc); draw(); focusLast(list); } }, "+ Add " + (f.item || "item")));
        };
        draw();
        return fieldWrap(f, list);
      }
      case "list": {
        const arr = Array.isArray(val) ? val : (obj[f.key] = []);
        const list = h("div", { class: "rows" });
        const draw = () => {
          list.innerHTML = "";
          arr.forEach((item, i) => {
            const inner = h("div", { class: "item" + (f.wide ? " item--wide" : "") });
            if (f.badges) {
              const icon = h("span", { class: "item__icon" });
              const paint = () => { const b = brandFor(item.name); icon.innerHTML = (S.data.icons[(b && b.icon) || "link"] || ""); icon.style.background = (b && b.color) || "#b9aca2"; };
              paint();
              inner.append(icon);
              inner.addEventListener("input", paint);
            }
            const dl = f.badges ? datalist(f.badges) : null;
            for (const sub of f.fields) {
              if (sub.type === "string") {
                inner.append(h("input", { type: "text", value: item[sub.key] ?? "", placeholder: sub.placeholder || sub.label, title: sub.label,
                  list: dl && sub.key === "name" ? dl.id : null,
                  oninput: (e) => { item[sub.key] = e.target.value; markDirty(doc); } }));
              } else if (sub.type === "text") {
                const ta = h("textarea", { rows: sub.rows || 2, placeholder: sub.placeholder || sub.label, oninput: (e) => { item[sub.key] = e.target.value; markDirty(doc); autoGrow(e.target); } });
                ta.value = item[sub.key] ?? "";
                inner.append(ta);
              } else if (sub.type === "image" || sub.type === "file") {
                inner.append(h("div", { class: "item__file" }, h("span", { class: "mini-label" }, sub.label),
                  fileBox(sub, item[sub.key], (v) => { item[sub.key] = v; markDirty(doc); draw(); }, true)));
              }
            }
            if (dl) inner.append(dl.el);
            list.append(sortableRow(arr, i, doc, draw, inner));
          });
          list.append(h("button", { type: "button", class: "add", onclick: () => { arr.push({}); markDirty(doc); draw(); focusLast(list); } }, "+ Add " + (f.item || "item")));
        };
        draw();
        return fieldWrap(f, list);
      }
      case "gallery": {
        const arr = Array.isArray(val) ? val : (obj[f.key] = []);
        const grid = h("div", { class: "gallery" });
        const draw = () => {
          grid.innerHTML = "";
          arr.forEach((item, i) => {
            const tile = h("div", { class: "tile", draggable: "true" },
              h("img", { src: srcFor(item.image), alt: "" }),
              h("input", { type: "text", value: item.caption ?? "", placeholder: "Caption (optional)", oninput: (e) => { item.caption = e.target.value; markDirty(doc); } }),
              h("button", { type: "button", class: "tile__x", title: "Remove", onclick: () => { arr.splice(i, 1); markDirty(doc); draw(); } }, "×"));
            makeSortable(tile, arr, i, doc, draw);
            grid.append(tile);
          });
          grid.append(dropZone(true, "image/*", (files) => { for (const file of files) { const p = addUpload(file); if (p) arr.push({ image: p }); } markDirty(doc); draw(); }, "Drop images here or click to add"));
        };
        draw();
        return fieldWrap(f, grid);
      }
    }
    return h("div");
  }
  function autoGrow(ta) { ta.style.height = "auto"; ta.style.height = Math.min(600, ta.scrollHeight + 2) + "px"; }
  function focusLast(container) { const inputs = container.querySelectorAll("input, textarea"); if (inputs.length) inputs[inputs.length - 1].focus(); }

  function fileBox(f, val, onChange, compact) {
    const isImage = f.type === "image";
    const accept = f.accept || (isImage ? "image/*" : "");
    if (val) {
      const name = decodeURIComponent(String(val).split("/").pop());
      const pending = S.uploads.has(String(val).replace(/^\//, "")) && !S.committed.has(String(val).replace(/^\//, ""));
      return h("div", { class: "filebox" + (compact ? " filebox--compact" : "") },
        isImage ? h("img", { src: srcFor(val), alt: "" })
          : /\.(mp4|webm)$/i.test(val) ? h("span", { class: "filebox__icon" }, "🎬") : h("span", { class: "filebox__icon" }, "📦"),
        h("div", { class: "filebox__meta" },
          h("span", { class: "filebox__name", title: val }, name),
          pending ? h("span", { class: "badge-new" }, "new — uploads on save") : null,
          h("div", { class: "filebox__actions" },
            h("label", { class: "linkbtn" }, "Replace", h("input", { type: "file", accept, hidden: true, onchange: (e) => { const p = e.target.files[0] && addUpload(e.target.files[0]); if (p) onChange(p); } })),
            h("button", { type: "button", class: "linkbtn linkbtn--danger", onclick: () => onChange("") }, "Remove"))));
    }
    return dropZone(false, accept, (files) => { const p = addUpload(files[0]); if (p) onChange(p); },
      compact ? "Add" : isImage ? "Drop an image or click to upload" : "Drop a file or click to upload", compact);
  }
  function dropZone(multiple, accept, onFiles, text, compact) {
    const input = h("input", { type: "file", accept, multiple, hidden: true, onchange: (e) => e.target.files.length && onFiles([...e.target.files]) });
    const zone = h("label", { class: "drop" + (compact ? " drop--compact" : "") }, h("span", { class: "drop__plus" }, "+"), h("span", {}, text), input);
    zone.addEventListener("dragover", (e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); zone.classList.add("drop--over"); } });
    zone.addEventListener("dragleave", () => zone.classList.remove("drop--over"));
    zone.addEventListener("drop", (e) => { e.preventDefault(); zone.classList.remove("drop--over"); if (e.dataTransfer.files.length) onFiles([...e.dataTransfer.files]); });
    return zone;
  }

  // Drag-to-reorder for list rows, gallery tiles and homepage cards.
  let dragState = null;
  function makeSortable(el, arr, i, doc, redraw, handle) {
    el.draggable = true;
    if (handle) { el.draggable = false; handle.addEventListener("mousedown", () => (el.draggable = true)); el.addEventListener("dragend", () => (el.draggable = false)); }
    el.addEventListener("dragstart", (e) => { dragState = { arr, from: i }; el.classList.add("dragging"); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", ""); });
    el.addEventListener("dragend", () => { el.classList.remove("dragging"); dragState = null; });
    el.addEventListener("dragover", (e) => { if (dragState && dragState.arr === arr) { e.preventDefault(); el.classList.add("dragover"); } });
    el.addEventListener("dragleave", () => el.classList.remove("dragover"));
    el.addEventListener("drop", (e) => {
      el.classList.remove("dragover");
      if (!dragState || dragState.arr !== arr) return;
      e.preventDefault();
      const [moved] = arr.splice(dragState.from, 1);
      arr.splice(i, 0, moved);
      dragState = null;
      markDirty(doc);
      redraw();
    });
  }
  function sortableRow(arr, i, doc, redraw, content) {
    const handle = h("span", { class: "row__handle", title: "Drag to reorder" }, "⋮⋮");
    const row = h("div", { class: "row" }, handle, content,
      h("button", { type: "button", class: "row__x", title: "Remove", onclick: () => { arr.splice(i, 1); markDirty(doc); redraw(); } }, "×"));
    makeSortable(row, arr, i, doc, redraw, handle);
    return row;
  }

  function renderForm(schema, obj, doc) {
    const form = h("div", { class: "form" });
    const draw = () => {
      const open = new Set([...form.querySelectorAll("details[open]")].map((d) => d.dataset.title));
      form.innerHTML = "";
      for (const sec of schema) {
        const details = h("details", { class: "section", "data-title": sec.title, open: open.size ? open.has(sec.title) : !!sec.open },
          h("summary", {}, h("span", { class: "section__icon" }, sec.icon), sec.title, sectionCount(sec, obj)));
        for (const f of sec.fields) details.append(renderField(f, obj, doc, draw));
        form.append(details);
      }
    };
    draw();
    return form;
  }
  function sectionCount(sec, obj) {
    const filled = sec.fields.filter((f) => !isBlank(obj[f.key])).length;
    return h("span", { class: "section__count" }, filled + "/" + sec.fields.length);
  }

  // ---------------------------------------------------------------- screens
  function currentKit() { return S.kits.find((k) => k.slug === S.kitSlug && !k.deleted) || null; }

  function renderLogin(error) {
    const app = $("#app");
    app.innerHTML = "";
    const input = h("input", { type: "password", placeholder: "github_pat_…", autocomplete: "off", spellcheck: "false" });
    const remember = h("input", { type: "checkbox", id: "remember" });
    const go = async () => {
      const token = input.value.trim();
      if (!token) return input.focus();
      S.token = token;
      btn.disabled = true; btn.textContent = "Connecting…";
      try {
        await GitHub.check();
        (remember.checked ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
        await start();
      } catch (e) {
        S.token = null;
        renderLogin(e.status === 401 ? "That key didn't work. Check you copied all of it, and that it hasn't expired." :
          e.status === 404 ? "That key can't see the website repo. When creating it, choose “Only select repositories” → SmokedBaconGames-Website." :
          "Couldn't connect: " + e.message);
      }
    };
    const btn = h("button", { class: "btn", onclick: go }, "Open editor");
    input.addEventListener("keydown", (e) => e.key === "Enter" && go());
    app.append(h("div", { class: "login" },
      h("div", { class: "login__card" },
        h("img", { src: "/assets/logo.png", alt: "", class: "login__logo" }),
        h("h1", {}, "Website editor"),
        h("p", { class: "muted" }, "Edit press kits and homepage games with a live preview. Saving publishes to smokedbacongames.com in about a minute."),
        error ? h("p", { class: "login__error" }, error) : null,
        h("label", { class: "field__label" }, "Your GitHub editor key"),
        input,
        h("label", { class: "remember" }, remember, " Remember on this computer (only tick on your own computer)"),
        btn,
        h("details", { class: "howto" },
          h("summary", {}, "First time? How to get a key (2 minutes)"),
          h("ol", {},
            h("li", {}, "Open ", h("a", { href: "https://github.com/settings/personal-access-tokens/new", target: "_blank", rel: "noopener" }, "GitHub → New fine-grained token"), " (sign in if asked)."),
            h("li", {}, "Token name: ", h("b", {}, "Website editor"), ". Expiration: ", h("b", {}, "90 days"), "."),
            h("li", {}, "Resource owner: ", h("b", {}, "SmokedBaconGames"), "."),
            h("li", {}, "Repository access: ", h("b", {}, "Only select repositories"), " → ", h("b", {}, "SmokedBaconGames-Website"), "."),
            h("li", {}, "Permissions → Repository permissions → ", h("b", {}, "Contents: Read and write"), ". Leave everything else as is."),
            h("li", {}, "Click ", h("b", {}, "Generate token"), ", copy it, paste it above.")),
          h("p", { class: "muted small" }, "The key can only change files in the website repo — nothing else in your account. It stays in this browser and is only ever sent to GitHub. You can revoke it any time on that same GitHub page.")))));
    input.focus();
  }

  function renderApp() {
    const app = $("#app");
    app.innerHTML = "";
    const tabs = [["kits", "📰 Press kits"], ["home", "🏠 Homepage games"], ["studio", "🥓 Studio press kit"]];
    app.append(
      h("header", { class: "top" },
        h("a", { class: "top__brand", href: "/", target: "_blank", title: "Open the live site" }, h("img", { src: "/assets/logo.png", alt: "" }), h("span", {}, "Editor")),
        h("nav", { class: "top__tabs" }, tabs.map(([id, label]) =>
          h("button", { class: "tab" + (S.tab === id ? " tab--on" : ""), onclick: () => { S.tab = id; previewKey = null; renderApp(); } }, label))),
        h("div", { class: "top__right" },
          DEV ? h("span", { class: "devflag" }, "LOCAL TEST — nothing is saved") : null,
          h("button", { id: "save", class: "btn", onclick: save }, "All saved"),
          h("button", { class: "btn btn--ghost", title: "Forget the key on this browser", onclick: logout }, "Log out"))),
      h("div", { class: "main" },
        S.tab === "kits" ? kitSidebar() : S.tab === "home" ? cardSidebar() : null,
        h("section", { class: "editor" }, editorPane()),
        h("section", { class: "preview-pane" },
          h("div", { class: "preview-bar" },
            h("span", { class: "muted small" }, "Live preview"),
            h("div", { class: "seg" }, ["desktop", "mobile"].map((d) => h("button", { class: S.device === d ? "on" : "", onclick: () => { S.device = d; $(".preview-frame").dataset.device = d; renderApp(); } }, d === "desktop" ? "🖥 Desktop" : "📱 Mobile"))),
            S.tab === "kits" && currentKit() ? h("a", { class: "linkbtn", href: "/presskit/" + S.kitSlug + "/", target: "_blank" }, "Open live page ↗") :
            S.tab === "home" ? h("a", { class: "linkbtn", href: "/#games", target: "_blank" }, "Open live page ↗") :
            h("a", { class: "linkbtn", href: "/presskit/studio/", target: "_blank" }, "Open live page ↗")),
          h("p", { id: "preview-error", class: "preview-error", hidden: true }),
          h("div", { class: "preview-frame", "data-device": S.device },
            h("iframe", { id: "preview", title: "Preview", sandbox: "allow-same-origin" })))));
    updateSaveButton();
    fitPreview();
    schedulePreview(true);
  }

  // Desktop preview renders at a real laptop width (1280px) and is scaled to fit.
  let fitObserver;
  function fitPreview() {
    const box = $(".preview-frame"), frame = $("#preview");
    if (!box || !frame) return;
    const apply = () => {
      if (S.device === "mobile") { frame.style.cssText = ""; return; }
      const W = 1280, avail = box.clientWidth - 28, scale = Math.min(1, avail / W);
      frame.style.width = W + "px";
      frame.style.height = (box.clientHeight - 28) / scale + "px";
      frame.style.transform = "scale(" + scale + ")";
      frame.style.transformOrigin = "top left";
      frame.style.flex = "none";
      frame.style.marginRight = -(W - W * scale) + "px";
    };
    if (fitObserver) fitObserver.disconnect();
    fitObserver = new ResizeObserver(apply);
    fitObserver.observe(box);
    apply();
  }

  function kitSidebar() {
    const live = S.kits.filter((k) => !k.deleted);
    return h("aside", { class: "side" },
      h("div", { class: "side__title" }, "Press kits"),
      live.map((k) => h("button", { class: "kit" + (k.slug === S.kitSlug ? " kit--on" : ""), onclick: () => { S.kitSlug = k.slug; previewKey = null; renderApp(); } },
        k.data.cover_image ? h("img", { src: srcFor(k.data.cover_image), alt: "" }) : h("span", { class: "kit__ph" }, (k.data.title || "?")[0]),
        h("span", { class: "kit__text" },
          h("strong", {}, k.data.title || k.slug),
          h("span", { class: "kit__state " + (k.data.listed ? "is-on" : "") }, k.data.listed ? "● Listed" : "○ Hidden"),
          k.dirty || k.isNew ? h("span", { class: "kit__dirty" }, "unsaved") : null))),
      h("button", { class: "add add--big", onclick: newKit }, "+ New press kit"));
  }
  function cardSidebar() {
    const cards = S.games.data.games;
    const box = h("aside", { class: "side side--cards" }, h("div", { class: "side__title" }, "Homepage cards"), h("p", { class: "muted small" }, "Drag to reorder."));
    const redraw = () => renderApp();
    cards.forEach((c, i) => {
      const art = h("div", { class: "mini__art", style: { background: c.background || "#fbeee2" } },
        c.image ? h("img", { src: srcFor(c.image), alt: "", style: { objectFit: c.image_fit === "cover" ? "cover" : "contain" } }) : h("span", {}, c.icon || "🎮"));
      const el = h("div", { class: "mini" + (i === S.card ? " mini--on" : ""), onclick: () => { S.card = i; renderApp(); } },
        art, h("div", { class: "mini__body" },
          c.tag ? h("span", { class: "mini__tag" + (c.tag_style === "muted" ? " mini__tag--muted" : "") }, c.tag) : null,
          h("strong", {}, c.name || "Untitled"),
          c.presskit ? h("span", { class: "mini__kit" }, "→ press kit") : null));
      makeSortable(el, cards, i, S.games, () => { S.card = Math.min(S.card, cards.length - 1); redraw(); });
      box.append(el);
    });
    box.append(h("button", { class: "add add--big", onclick: () => {
      cards.push({ name: "New game", image: "", icon: "🎮", background: "#fbeee2", image_fit: "contain", tag: "Coming soon", tag_style: "muted", description: "", presskit: "", button_label: "", button_url: "" });
      S.card = cards.length - 1; markDirty(S.games); renderApp();
    } }, "+ Add card"));
    return box;
  }

  function editorPane() {
    if (S.tab === "studio") {
      return [h("div", { class: "editor__head" }, h("h2", {}, "Studio press kit"), h("p", { class: "muted small" }, "smokedbacongames.com/presskit/studio/")),
        renderForm(STUDIO_SCHEMA, S.studio.data, S.studio)];
    }
    if (S.tab === "home") {
      const cards = S.games.data.games;
      if (!cards.length) return h("p", { class: "empty" }, "No cards yet — add one on the left.");
      S.card = Math.max(0, Math.min(S.card, cards.length - 1));
      const c = cards[S.card];
      return [h("div", { class: "editor__head" },
          h("h2", {}, c.name || "Untitled card"),
          h("button", { class: "linkbtn linkbtn--danger", onclick: () => {
            if (!confirm("Remove the “" + (c.name || "Untitled") + "” card from the homepage?")) return;
            cards.splice(S.card, 1); S.card = Math.max(0, S.card - 1); markDirty(S.games); renderApp();
          } }, "Remove card")),
        renderForm(CARD_SCHEMA, c, S.games)];
    }
    const kit = currentKit();
    if (!kit) return h("p", { class: "empty" }, "No press kits yet — click “+ New press kit”.");
    return [h("div", { class: "editor__head" },
        h("h2", {}, kit.data.title || kit.slug),
        h("p", { class: "muted small" }, "smokedbacongames.com/presskit/" + kit.slug + "/"),
        h("button", { class: "linkbtn linkbtn--danger", onclick: () => deleteKit(kit) }, "Delete press kit")),
      renderForm(KIT_SCHEMA, kit.data, kit)];
  }

  // ---------------------------------------------------------------- actions
  function newKit() {
    const name = prompt("Game name?");
    if (!name || !name.trim()) return;
    let slug = slugify(name) || "game", n = 2;
    while (S.kits.some((k) => k.slug === slug) || S.files["_presskit/" + slug + ".md"]) slug = slugify(name) + "-" + n++;
    const kit = {
      slug, path: "_presskit/" + slug + ".md", body: "", dirty: true, isNew: true,
      data: {
        layout: "presskit", title: name.trim(), listed: false, theme: "light", cover_image: "", header_image: "",
        developer: "", developer_location: "", publisher: "", publisher_location: "",
        platforms: [], social: [], website: "", release_status: "In development", release_dates: [], prices: [], genres: [], languages: "",
        pitch: "", description_heading: "", description: "", features: [], history: "",
        trailers: [], monetization: S.studio.data.name
          ? S.studio.data.name + " allows the contents of " + name.trim() + " to be published through video broadcasting services for any commercial or non-commercial purposes. Monetization of videos created containing assets from " + name.trim() + " is legally and explicitly allowed by " + S.studio.data.name + "."
          : "",
        screenshots: [], logos: [], key_art: [], press_zip: "", awards: [], quotes: [], about_developer: "", credits: [], links: [], contacts: [],
      },
    };
    S.kits.push(kit);
    S.kitSlug = slug;
    previewKey = null;
    renderApp();
    updateSaveButton();
  }
  function deleteKit(kit) {
    if (!confirm("Delete the “" + (kit.data.title || kit.slug) + "” press kit?\n\nIt disappears from the site when you Save. (It stays in the git history, so it can be recovered.)")) return;
    if (kit.isNew) S.kits.splice(S.kits.indexOf(kit), 1); else kit.deleted = true;
    const next = S.kits.find((k) => !k.deleted);
    S.kitSlug = next ? next.slug : null;
    previewKey = null;
    renderApp();
  }
  function logout() {
    if (pendingChanges().length && !confirm("You have unsaved changes. Log out anyway?")) return;
    sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY);
    S.token = null;
    window.onbeforeunload = null;
    location.reload();
  }

  function serialize(doc) {
    const yaml = jsyaml.dump(doc.data, { lineWidth: -1, noRefs: true, quotingType: '"' });
    if (doc.path.endsWith(".md")) return "---\n" + yaml + "---\n" + (doc.body || "");
    return yaml;
  }
  async function save() {
    const docs = pendingChanges();
    if (!docs.length || S.saving) return;
    const missing = S.kits.filter((k) => !k.deleted && (k.dirty || k.isNew) && !String(k.data.title || "").trim());
    if (missing.length) return toast("Every press kit needs a game name.", "error");
    S.saving = true; updateSaveButton();
    try {
      const changes = [];
      const texts = [];
      for (const d of docs) {
        if (d.deleted) { if (!d.isNew) changes.push({ path: d.path, delete: true }); continue; }
        const text = serialize(d);
        texts.push(text);
        changes.push({ path: d.path, text });
      }
      // Include uploads referenced by any saved or unchanged document.
      const allTexts = texts.concat(S.kits.filter((k) => !k.deleted).map(serialize), serialize(S.studio), serialize(S.games));
      const ups = usedUploads(allTexts);
      for (const p of ups) changes.push({ path: p, file: S.uploads.get(p).file });
      const names = docs.map((d) => d === S.studio ? "studio press kit" : d === S.games ? "homepage games" : (d.deleted ? "delete " : "") + (d.data.title || d.slug));
      const msg = "Update " + names.join(", ") + (ups.length ? " (+" + ups.length + " file" + (ups.length > 1 ? "s" : "") + ")" : "") + " via website editor";
      await backend.commit(changes, msg);
      for (const d of docs) { d.dirty = false; d.isNew = false; }
      S.kits = S.kits.filter((k) => !k.deleted);
      for (const p of ups) S.committed.add(p);
      toast(["✅ Saved! Your changes will be live in about a minute. ",
        h("a", { href: "https://github.com/" + REPO + "/actions", target: "_blank", rel: "noopener" }, "Watch the build ↗")], "ok", 9000);
    } catch (e) {
      console.error(e);
      toast("❌ Save failed: " + e.message + (e.status === 403 ? " — the key may not have “Contents: Read and write” permission." : e.status === 401 ? " — the key expired or was revoked. Log out and use a new one." : ""), "error", 0);
    } finally {
      S.saving = false;
      if ($(".main")) renderApp(); else updateSaveButton();
    }
  }

  // ---------------------------------------------------------------- boot
  async function start() {
    $("#app").innerHTML = '<p class="boot">Loading your site…</p>';
    try {
      await loadAll();
      setupLiquid();
      renderApp();
    } catch (e) {
      console.error(e);
      if (e.status === 401) { sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY); return renderLogin("Your key expired or was revoked. Paste a new one."); }
      $("#app").innerHTML = "";
      $("#app").append(h("div", { class: "login" }, h("div", { class: "login__card" }, h("h1", {}, "Couldn't load the site"), h("p", { class: "login__error" }, e.message),
        h("button", { class: "btn", onclick: () => location.reload() }, "Try again"))));
    }
  }

  if (DEV) { start(); }
  else {
    S.token = sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY);
    if (S.token) start(); else renderLogin();
  }
  if (DEV) window.__editorState = S; // debugging in local test mode only
})();
