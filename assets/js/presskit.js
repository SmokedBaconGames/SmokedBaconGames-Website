// Press kit: "Download as ZIP" buttons build the zip in the browser from the
// images on the page, so nobody has to make zip files by hand.
// <button data-zip='["/a.png","/b.png"]' data-zip-name="morang-screenshots"> ... <span data-zip-size></span>
(function () {
  const buttons = document.querySelectorAll("[data-zip]");
  if (!buttons.length) return;

  const fmt = (b) => b >= 1048576 ? (b / 1048576).toFixed(2) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB";
  const fileName = (url) => decodeURIComponent(url.split("?")[0].split("/").pop());

  // Show the total size next to each button.
  buttons.forEach(async (btn) => {
    const label = btn.querySelector("[data-zip-size]");
    if (!label) return;
    try {
      const urls = JSON.parse(btn.dataset.zip);
      const sizes = await Promise.all(urls.map((u) =>
        fetch(u, { method: "HEAD" }).then((r) => +r.headers.get("content-length") || 0).catch(() => 0)));
      const total = sizes.reduce((a, b) => a + b, 0);
      if (total) label.textContent = "(" + fmt(total) + ")";
    } catch (e) { /* size is optional */ }
  });

  buttons.forEach((btn) => btn.addEventListener("click", async () => {
    if (btn.disabled) return;
    const urls = JSON.parse(btn.dataset.zip);
    const text = btn.querySelector("[data-zip-text]");
    const original = text.textContent;
    btn.disabled = true;
    try {
      const zip = new JSZip();
      const used = {};
      let done = 0;
      for (const url of urls) {
        text.textContent = "Preparing " + (++done) + " / " + urls.length + "…";
        const res = await fetch(url);
        if (!res.ok) continue;
        let name = fileName(url);
        if (used[name]) name = used[name]++ + "-" + name; else used[name] = 1;
        zip.file(name, await res.blob());
      }
      text.textContent = "Zipping…";
      const blob = await zip.generateAsync({ type: "blob" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = (btn.dataset.zipName || "presskit") + ".zip";
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    } catch (e) {
      alert("Sorry, the download failed. Please try again or contact us.");
    } finally {
      text.textContent = original;
      btn.disabled = false;
    }
  }));
})();
