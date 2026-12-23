(() => {
  "use strict";

  const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);

  const plainText = value => {
    const node = document.createElement("div");
    node.innerHTML = String(value || "");
    return (node.textContent || "").replace(/\\s+/g, " ").trim();
  };

  let target = null;
  let selected = null;

  function ensureModal() {
    if (document.getElementById("historyImageModal")) return;
    document.body.insertAdjacentHTML("beforeend", `
      <div class="history-image-backdrop" id="historyImageModal" hidden>
        <section class="history-image-dialog" role="dialog" aria-modal="true" aria-labelledby="historyImageTitle">
          <header class="history-image-header">
            <div><span class="section-kicker">TƯ LIỆU HÌNH ẢNH</span><h2 id="historyImageTitle">Tìm ảnh trên Wikimedia Commons</h2></div>
            <button type="button" class="history-image-close" aria-label="Đóng">×</button>
          </header>
          <div class="history-image-search">
            <input id="historyImageQuery" type="search" placeholder="Nhập tên nhân vật hoặc sự kiện..." autocomplete="off">
            <button type="button" id="historyImageSearchBtn">Tìm ảnh</button>
          </div>
          <p class="history-image-note">Chọn ảnh có thông tin nguồn và giấy phép rõ ràng. Ảnh sẽ được lưu cùng đường dẫn nguồn và thông tin ghi công.</p>
          <div id="historyImageStatus" class="history-image-status" aria-live="polite"></div>
          <div id="historyImageResults" class="history-image-results"></div>
          <footer class="history-image-footer">
            <span id="historyImageAttribution">Chưa chọn ảnh.</span>
            <button type="button" id="historyImageSave" disabled>Lưu ảnh vào hồ sơ</button>
          </footer>
        </section>
      </div>
    `);
    const modal = document.getElementById("historyImageModal");
    modal.querySelector(".history-image-close").addEventListener("click", closeModal);
    modal.addEventListener("click", event => { if (event.target === modal) closeModal(); });
    document.addEventListener("keydown", event => { if (event.key === "Escape" && !modal.hidden) closeModal(); });
    document.getElementById("historyImageSearchBtn").addEventListener("click", searchImages);
    document.getElementById("historyImageQuery").addEventListener("keydown", event => {
      if (event.key === "Enter") searchImages();
    });
    document.getElementById("historyImageSave").addEventListener("click", saveImage);
    document.getElementById("historyImageResults").addEventListener("click", event => {
      const button = event.target.closest("[data-image-index]");
      if (!button) return;
      const index = Number(button.dataset.imageIndex);
      selected = (window.__historyImageResults || [])[index] || null;
      modal.querySelectorAll(".history-image-result").forEach(card => card.classList.toggle("selected", Number(card.dataset.index) === index));
      document.getElementById("historyImageSave").disabled = !selected;
      document.getElementById("historyImageAttribution").textContent = selected
        ? [selected.author || "Chưa rõ tác giả", selected.license || "Chưa rõ giấy phép"].join(" · ")
        : "Chưa chọn ảnh.";
    });
  }

  function closeModal() {
    const modal = document.getElementById("historyImageModal");
    if (modal) modal.hidden = true;
    target = null;
    selected = null;
  }

  async function searchImages() {
    const query = document.getElementById("historyImageQuery").value.trim();
    const status = document.getElementById("historyImageStatus");
    const resultsEl = document.getElementById("historyImageResults");
    const button = document.getElementById("historyImageSearchBtn");
    if (!query) { status.textContent = "Hãy nhập tên cần tìm."; return; }

    button.disabled = true;
    button.textContent = "Đang tìm...";
    status.textContent = "Đang tìm tư liệu hình ảnh...";
    resultsEl.innerHTML = "";
    selected = null;
    document.getElementById("historyImageSave").disabled = true;

    try {
      const params = new URLSearchParams({
        action: "query",
        generator: "search",
        gsrsearch: query + " filetype:bitmap",
        gsrnamespace: "6",
        gsrlimit: "24",
        prop: "imageinfo",
        iiprop: "url|extmetadata",
        iiurlwidth: "900",
        format: "json",
        origin: "*"
      });
      const response = await fetch("https://commons.wikimedia.org/w/api.php?" + params.toString());
      if (!response.ok) throw new Error("Wikimedia Commons không phản hồi.");
      const data = await response.json();
      const pages = Object.values(data?.query?.pages || {});
      const results = pages.map(page => {
        const info = page.imageinfo?.[0] || {};
        const meta = info.extmetadata || {};
        return {
          title: page.title || "",
          image_url: info.thumburl || info.url || "",
          source_url: info.descriptionurl || "",
          author: plainText(meta.Artist?.value || meta.Credit?.value || ""),
          license: plainText(meta.LicenseShortName?.value || meta.UsageTerms?.value || ""),
          license_url: meta.LicenseUrl?.value || "",
          description: plainText(meta.ImageDescription?.value || "")
        };
      }).filter(item => item.image_url.startsWith("https://upload.wikimedia.org/") &&
                         item.source_url.startsWith("https://commons.wikimedia.org/"));
      window.__historyImageResults = results;
      if (!results.length) {
        status.textContent = "Không tìm thấy ảnh phù hợp có trang nguồn Wikimedia Commons.";
        return;
      }
      status.textContent = "Tìm thấy " + results.length + " ảnh. Chọn một ảnh để xem thông tin ghi công.";
      resultsEl.innerHTML = results.map((item, index) => `
        <button type="button" class="history-image-result" data-image-index="${index}" data-index="${index}">
          <img src="${escapeHTML(item.image_url)}" alt="${escapeHTML(item.title)}" loading="lazy">
          <span class="history-image-result-title">${escapeHTML(item.title.replace(/^File:/, ""))}</span>
          <small>${escapeHTML(item.author || "Chưa rõ tác giả")}</small>
          <small>${escapeHTML(item.license || "Chưa rõ giấy phép")}</small>
        </button>
      `).join("");
    } catch (error) {
      status.textContent = error.message || "Không thể tìm ảnh lúc này.";
    } finally {
      button.disabled = false;
      button.textContent = "Tìm ảnh";
    }
  }

  async function saveImage() {
    if (!target || !selected) return;
    const saveButton = document.getElementById("historyImageSave");
    const status = document.getElementById("historyImageStatus");
    saveButton.disabled = true;
    saveButton.textContent = "Đang lưu...";
    try {
      const path = target.type === "person" ? "person" : "event";
      const result = await window.ApiClient.request(
        "/api/media/" + path + "/" + encodeURIComponent(target.id),
        {
          method: "PUT",
          body: JSON.stringify({
            image_url: selected.image_url,
            source_url: selected.source_url,
            title: selected.title,
            author: selected.author,
            license: selected.license,
            license_url: selected.license_url
          })
        }
      );
      status.textContent = "Đã lưu ảnh vào hồ sơ.";
      document.dispatchEvent(new CustomEvent("history-image:saved", {
        detail: { ...target, ...result }
      }));
      const trigger = [...document.querySelectorAll("[data-history-image-type]")].find(item =>
        item.dataset.historyImageType === target.type &&
        item.dataset.historyImageId === target.id
      );
      const portrait = trigger?.closest(".profile-hero-image-wrap")?.querySelector(".profile-hero-portrait");
      if (portrait && target.type === "person") {
        portrait.classList.remove("portrait-unavailable");
        portrait.innerHTML = `<img src="${escapeHTML(result.image_url)}" alt="${escapeHTML(target.name)}"><span class="profile-portrait-caption">TƯ LIỆU HÌNH ẢNH</span>`;
        const wrap = trigger.closest(".profile-hero-image-wrap");
        let credit = wrap.querySelector(".history-image-credit");
        if (!credit) {
          credit = document.createElement("small");
          credit.className = "history-image-credit";
          wrap.appendChild(credit);
        }
        credit.innerHTML = `Ảnh: ${escapeHTML(result.image_author || "Chưa rõ tác giả")} · ${escapeHTML(result.image_license || "Chưa rõ giấy phép")} · <a href="${escapeHTML(result.image_source_url)}" target="_blank" rel="noopener noreferrer">Nguồn ảnh</a>`;
      }
      window.setTimeout(closeModal, 650);
    } catch (error) {
      status.textContent = error.message || "Không thể lưu ảnh.";
      saveButton.disabled = false;
    } finally {
      saveButton.textContent = "Lưu ảnh vào hồ sơ";
    }
  }

  window.HistoryImageManager = {
    buttonMarkup(type, id, name) {
      if (!id) return "";
      return `<button type="button" class="history-image-trigger" data-history-image-type="${escapeHTML(type)}" data-history-image-id="${escapeHTML(id)}" data-history-image-name="${escapeHTML(name)}"><i class="bi bi-image"></i> Tìm ảnh tư liệu</button>`;
    }
  };

  document.addEventListener("click", event => {
    const button = event.target.closest("[data-history-image-type]");
    if (!button) return;
    ensureModal();
    target = {
      type: button.dataset.historyImageType,
      id: button.dataset.historyImageId,
      name: button.dataset.historyImageName || ""
    };
    selected = null;
    const modal = document.getElementById("historyImageModal");
    document.getElementById("historyImageQuery").value = target.name;
    document.getElementById("historyImageStatus").textContent = "";
    document.getElementById("historyImageResults").innerHTML = "";
    document.getElementById("historyImageAttribution").textContent = "Chưa chọn ảnh.";
    document.getElementById("historyImageSave").disabled = true;
    modal.hidden = false;
    searchImages();
  });
})();
