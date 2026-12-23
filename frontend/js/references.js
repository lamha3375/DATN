(() => {
  const list = document.getElementById("referencesList");
  const count = document.getElementById("referencesCount");
  const search = document.getElementById("referencesSearch");
  const error = document.getElementById("referencesError");
  let sources = [];

  const text = value => value == null ? "" : String(value).trim();
  const escapeHTML = value => text(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);

  function render() {
    const keyword = text(search.value).toLocaleLowerCase("vi");
    const filtered = sources.filter(source => [
      source.title, source.author, source.publication_year,
      source.source_type, source.edition_type, source.relevance_note
    ].some(value => text(value).toLocaleLowerCase("vi").includes(keyword)));

    count.textContent = keyword
      ? `${filtered.length} / ${sources.length} tài liệu`
      : `${sources.length} tài liệu tham khảo`;

    if (!filtered.length) {
      list.innerHTML = '<p class="references-state">Không tìm thấy tài liệu phù hợp.</p>';
      return;
    }

    list.innerHTML = filtered.map((source, index) => {
      const title = text(source.title) || text(source.source_id) || "Tài liệu chưa có tiêu đề";
      const author = text(source.author);
      const year = text(source.publication_year);
      const type = text(source.source_type);
      const edition = text(source.edition_type);
      const note = text(source.relevance_note);
      const url = text(source.link);
      const validUrl = /^https?:\/\//i.test(url);
      const link = validUrl
        ? `<a class="reference-open" href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">Mở tài liệu <i class="bi bi-box-arrow-up-right"></i></a>`
        : "";
      return `
        <article class="reference-entry">
          <div class="reference-index">${String(index + 1).padStart(2, "0")}</div>
          <div class="reference-main">
            <div class="reference-meta">${type ? `<span>${escapeHTML(type)}</span>` : ""}${year ? `<span>${escapeHTML(year)}</span>` : ""}</div>
            <h2>${escapeHTML(title)}</h2>
            ${author ? `<p class="reference-author">${escapeHTML(author)}</p>` : ""}
            ${edition ? `<p class="reference-edition">${escapeHTML(edition)}</p>` : ""}
            ${note ? `<p class="reference-note">${escapeHTML(note)}</p>` : ""}
            ${link}
          </div>
        </article>
      `;
    }).join("");
  }

  async function load() {
    try {
      const result = await ApiClient.get("/api/sources/", { skip: 0, limit: 100 });
      sources = Array.isArray(result) ? result : (Array.isArray(result?.data) ? result.data : []);
      sources.sort((a, b) => text(a.title).localeCompare(text(b.title), "vi"));
      render();
    } catch (err) {
      count.textContent = "Chưa thể tải danh mục";
      list.innerHTML = "";
      error.hidden = false;
      error.textContent = "Không tải được tài liệu tham khảo. Vui lòng kiểm tra kết nối Backend và thử tải lại trang.";
      console.error("Load references failed:", err);
    }
  }

  search.addEventListener("input", render);
  load();
})();