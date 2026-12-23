
/* =========================================
   FULL PAGE CHAT
========================================= */

document.addEventListener("DOMContentLoaded", () => {
    const app = document.querySelector(".chat-app");
    if (!app) return;

    const chatMessages = document.getElementById("chatMessages");
    const welcomeContent = document.getElementById("welcomeContent");
    const chatForm = document.getElementById("chatForm");
    const chatInput = document.getElementById("chatInput");
    const sendButton = document.getElementById("sendChatBtn");
    const historyList = document.getElementById("historyList");
    const historyEmpty = document.getElementById("historyEmpty");
    const newChatBtn = document.getElementById("newChatBtn");
    const sidebarToggle = document.getElementById("sidebarToggle");
    const railExpandBtn = document.getElementById("railExpandBtn");
    const openLibraryBtn = document.getElementById("openLibraryBtn");
    const closeLibraryBtn = document.getElementById("closeLibraryBtn");
    const libraryPanel = document.getElementById("chatLibraryPanel");
    const libraryList = document.getElementById("libraryList");
    const libraryStatus = document.getElementById("libraryStatus");
    const librarySearch = document.getElementById("librarySearch");
    const characterCounter = document.getElementById("characterCounter");

    let isSending = false;
    let activeConversationId = null;

    const chat = window.TaySonChat;


    /* ---------- HELPERS ---------- */

    function scrollBottom() {
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    function formatTime(value) {
        return new Date(value || Date.now()).toLocaleTimeString("vi-VN", {
            hour: "2-digit",
            minute: "2-digit"
        });
    }

    function updateInput() {
        sendButton.disabled =
            !chatInput.value.trim() || isSending;

        characterCounter.textContent =
            `${chatInput.value.length}/1000`;
    }

    function showWelcome(show) {
        welcomeContent.style.display = show ? "flex" : "none";
    }

    function safeInline(parent, text) {
        const parts = String(text).split(
            /(\*\*[^*]+\*\*|\*[^*]+\*)/g
        );

        parts.forEach(part => {
            if (!part) return;

            if (part.startsWith("**") && part.endsWith("**")) {
                const strong = document.createElement("strong");
                strong.textContent = part.slice(2, -2);
                parent.appendChild(strong);
            } else if (part.startsWith("*") && part.endsWith("*")) {
                const em = document.createElement("em");
                em.textContent = part.slice(1, -1);
                parent.appendChild(em);
            } else {
                parent.appendChild(document.createTextNode(part));
            }
        });
    }

    function renderText(parent, content) {
        const lines = String(content || "").replace(/\r/g, "").split("\n");
        let paragraph = [];
        let list = null;

        function flushParagraph() {
            if (!paragraph.length) return;
            const p = document.createElement("p");
            safeInline(p, paragraph.join(" "));
            parent.appendChild(p);
            paragraph = [];
        }

        function flushList() {
            if (list) {
                parent.appendChild(list);
                list = null;
            }
        }

        lines.forEach((line, index) => {
            const value = line.trim();

            if (!value) {
                flushParagraph();

                // Giữ cùng một danh sách đánh số qua dòng trống,
                // tránh mỗi mục lại bắt đầu từ số 1.
                const next = (lines[index + 1] || "").trim();
                if (!/^\d+[.)]\s+/.test(next)) flushList();
                return;
            }

            const heading = value.match(/^(#{1,6})\s+(.+)$/);
            if (heading) {
                flushParagraph();
                flushList();
                const level = Math.min(6, heading[1].length);
                const element = document.createElement("h" + level);
                safeInline(element, heading[2].replace(/\s+#+\s*$/, ""));
                parent.appendChild(element);
                return;
            }

            const unordered = value.match(/^[-*]\s+(.+)$/);
            const ordered = value.match(/^\d+[.)]\s+(.+)$/);

            if (unordered || ordered) {
                flushParagraph();
                const tag = unordered ? "ul" : "ol";

                if (!list || list.tagName.toLowerCase() !== tag) {
                    flushList();
                    list = document.createElement(tag);
                }

                const li = document.createElement("li");
                safeInline(li, (unordered || ordered)[1]);
                list.appendChild(li);
                return;
            }

            flushList();
            paragraph.push(value);
        });

        flushParagraph();
        flushList();
    }

    /* ---------- MESSAGE RENDERING ---------- */

    function renderMessage(message) {
        const isUser = message.role === "user";

        const wrapper = document.createElement("article");
        wrapper.className = `chat-message ${isUser ? "user" : "assistant"}`;

        const avatar = document.createElement("div");
        avatar.className = "message-avatar";

        const avatarIcon = document.createElement("i");
        avatarIcon.className = isUser
            ? "bi bi-person-fill"
            : "bi bi-compass";
        avatar.appendChild(avatarIcon);

        const content = document.createElement("div");
        content.className = "message-content";

        const name = document.createElement("div");
        name.className = "message-name";
        name.textContent = isUser ? "Bạn" : "Trợ lý lịch sử Tây Sơn";

        const bubble = document.createElement("div");
        bubble.className = "message-bubble";
        renderText(bubble, message.content);

        const time = document.createElement("div");
        time.className = "message-time";
        time.textContent = formatTime(message.createdAt);

        content.append(name, bubble);

        if (!isUser) {

            if (message.isHistoryRelated !== false && message.sufficient === false) {
                const warning = document.createElement("div");
                warning.className = "context-warning";
                warning.textContent =
                    "Dữ liệu hiện có chưa đủ để đưa ra câu trả lời chắc chắn. " +
                    "Bạn nên đối chiếu thêm với tài liệu lịch sử gốc.";
                content.appendChild(warning);
            }

            const sources = Array.isArray(message.sources) ? message.sources : [];
            if (sources.length) {
                const section = document.createElement("section");
                section.className = "chat-message-sources";

                const heading = document.createElement("strong");
                heading.textContent = "Nguồn tham khảo";
                section.appendChild(heading);

                const list = document.createElement("ol");
                sources.forEach(source => {
                    if (!source || typeof source !== "object") return;

                    const item = document.createElement("li");
                    const title = source.title || source.document_name ||
                        source.name || "Tài liệu tham khảo";
                    const urlValue = source.link || source.url;
                    let safeUrl = null;

                    if (typeof urlValue === "string") {
                        try {
                            const parsed = new URL(urlValue);
                            if (parsed.protocol === "https:" || parsed.protocol === "http:") {
                                safeUrl = parsed.href;
                            }
                        } catch (_) {}
                    }

                    if (safeUrl) {
                        const link = document.createElement("a");
                        link.href = safeUrl;
                        link.target = "_blank";
                        link.rel = "noopener noreferrer";
                        link.textContent = title;
                        item.appendChild(link);
                    } else {
                        const label = document.createElement("span");
                        label.textContent = title;
                        item.appendChild(label);
                    }

                    const details = [];
                    if (source.author) details.push(source.author);
                    if (source.year) details.push(String(source.year));
                    const pages = source.pages?.length
                        ? source.pages
                        : (source.page_number != null ? [source.page_number] : []);
                    if (pages.length) details.push("tr. " + pages.join(", "));
                    if (source.document_names?.length) details.push(source.document_names.join(", "));

                    if (details.length) {
                        const meta = document.createElement("small");
                        meta.textContent = details.join(" · ");
                        item.appendChild(meta);
                    }
                    list.appendChild(item);
                });

                if (list.children.length) {
                    section.appendChild(list);
                    content.appendChild(section);
                }
            } else if (message.role === "assistant" && message.isHistoryRelated !== false) {
                const section = document.createElement("section");
                section.className = "chat-message-sources";
                const heading = document.createElement("strong");
                heading.textContent = "Nguồn tham khảo";
                const note = document.createElement("p");
                note.textContent = "Chưa truy xuất được nguồn có tên để dẫn cho câu trả lời này. Hãy đối chiếu thêm tài liệu gốc.";
                section.append(heading, note);
                content.appendChild(section);
            }
        }

        content.appendChild(time);
        wrapper.append(avatar, content);
        chatMessages.appendChild(wrapper);
    }

    function renderTyping() {
        const wrapper = document.createElement("article");
        wrapper.className = "chat-message assistant";
        wrapper.id = "typingIndicator";

        const avatar = document.createElement("div");
        avatar.className = "message-avatar";
        avatar.innerHTML = '<i class="bi bi-compass"></i>';

        const content = document.createElement("div");
        content.className = "message-content";

        const name = document.createElement("div");
        name.className = "message-name";
        name.textContent = "Trợ lý lịch sử Tây Sơn";

        const bubble = document.createElement("div");
        bubble.className = "typing-bubble";

        for (let i = 0; i < 3; i++) {
            bubble.appendChild(document.createElement("span"));
        }

        content.append(name, bubble);
        wrapper.append(avatar, content);
        chatMessages.appendChild(wrapper);
        scrollBottom();
    }

    function removeTyping() {
        document.getElementById("typingIndicator")?.remove();
    }

    function showError(message, retryHandler = null) {
        const error = document.createElement("div");
        error.className = "chat-error";
        const text = document.createElement("p");
        text.textContent = message;
        error.appendChild(text);

        if (typeof retryHandler === "function") {
            const retry = document.createElement("button");
            retry.type = "button";
            retry.className = "chat-error-retry";
            retry.textContent = "Thử gửi lại";
            retry.addEventListener("click", () => {
                retry.disabled = true;
                retry.textContent = "Đang thử lại...";
                retryHandler().catch(() => {
                    retry.disabled = false;
                    retry.textContent = "Thử gửi lại";
                });
            });
            error.appendChild(retry);
        }

        chatMessages.appendChild(error);
        scrollBottom();
    }

    async function retryAssistantAnswer(question) {
        const result = await chat.ask(question);
        const assistantMessage = {
            role: "assistant",
            content: result.answer,
            sources: result.sources,
            sufficient: result.sufficient,
            isHistoryRelated: result.isHistoryRelated,
            createdAt: new Date().toISOString()
        };
        chat.addMessage(activeConversationId, assistantMessage);
        renderMessage(assistantMessage);
        renderHistory();
        const oldErrors = chatMessages.querySelectorAll(".chat-error");
        oldErrors.forEach(item => item.remove());
        scrollBottom();
    }



    /* ---------- REFERENCE LIBRARY ---------- */

    let librarySources = [];
    let libraryLoaded = false;

    function getSourceTitle(source) {
        return source.name || source.title || source.document_name ||
            source.file || source.filename || source.id || "Tài liệu chưa có tên";
    }

    function getSourceUrl(source) {
        const candidates = [
            source.original_url, source.source_url, source.external_url,
            source.website_url, source.reference_url, source.url, source.link
        ];

        for (const value of candidates) {
            if (typeof value !== "string" || !value.trim()) continue;
            try {
                const url = new URL(value.trim());
                if (url.protocol === "https:" || url.protocol === "http:") return url.href;
            } catch {
                // Không tự suy đoán URL không hợp lệ.
            }
        }
        return null;
    }

    function renderLibrary() {
        if (!libraryList) return;
        const keyword = (librarySearch?.value || "").trim().toLocaleLowerCase("vi");
        const filtered = librarySources.filter(source => {
            const searchable = [
                getSourceTitle(source), source.author, source.publisher,
                source.file, source.filename, source.id, source.description
            ].filter(Boolean).join(" ").toLocaleLowerCase("vi");
            return searchable.includes(keyword);
        });

        libraryList.replaceChildren();
        if (!librarySources.length) {
            libraryStatus.textContent = "Chưa tìm thấy tài liệu trong danh mục nguồn.";
            return;
        }

        libraryStatus.textContent = filtered.length === librarySources.length
            ? `${librarySources.length} tài liệu trong thư viện`
            : `${filtered.length} / ${librarySources.length} tài liệu phù hợp`;

        if (!filtered.length) {
            const empty = document.createElement("div");
            empty.className = "library-empty";
            empty.textContent = "Không tìm thấy tài liệu phù hợp.";
            libraryList.appendChild(empty);
            return;
        }

        filtered.forEach(source => {
            const card = document.createElement("article");
            card.className = "library-document";

            const icon = document.createElement("div");
            icon.className = "library-document-icon";
            icon.innerHTML = '<i class="bi bi-file-earmark-text"></i>';

            const info = document.createElement("div");
            info.className = "library-document-info";

            const title = document.createElement("h3");
            title.textContent = getSourceTitle(source);

            const metadata = document.createElement("p");
            const details = [
                source.author ? `Tác giả: ${source.author}` : null,
                source.publisher ? `NXB: ${source.publisher}` : null,
                source.year || source.publication_year ? `Năm: ${source.year || source.publication_year}` : null,
                source.file || source.filename ? `Tệp: ${source.file || source.filename}` : null
            ].filter(Boolean);
            metadata.textContent = details.join(" · ") ||
                "Tài liệu thuộc danh mục nguồn lịch sử của hệ thống.";

            info.append(title, metadata);

            const action = document.createElement("div");
            action.className = "library-document-action";
            const url = getSourceUrl(source);

            if (url) {
                const link = document.createElement("a");
                link.href = url;
                link.target = "_blank";
                link.rel = "noopener noreferrer";
                link.textContent = "Mở nguồn gốc ";
                const linkIcon = document.createElement("i");
                linkIcon.className = "bi bi-box-arrow-up-right";
                link.appendChild(linkIcon);
                action.appendChild(link);
            } else {
                const missing = document.createElement("span");
                missing.className = "library-no-link";
                missing.textContent = "Chưa có link gốc";
                action.appendChild(missing);
            }

            card.append(icon, info, action);
            libraryList.appendChild(card);
        });
    }

    async function loadLibrary() {
        if (!libraryStatus) return;
        libraryStatus.textContent = "Đang tải danh mục tài liệu...";
        try {
            const firstPage = await window.ApiClient.get("/api/sources/", {
                skip: 0, limit: 100
            });
            const firstPayload = firstPage?.data ?? firstPage;
            librarySources = Array.isArray(firstPayload)
                ? firstPayload
                : Array.isArray(firstPayload?.data) ? firstPayload.data : [];

            const total = Number(firstPage?.total || librarySources.length);
            for (let skip = librarySources.length; skip < total; skip += 100) {
                const page = await window.ApiClient.get("/api/sources/", {
                    skip, limit: 100
                });
                const pagePayload = page?.data ?? page;
                const items = Array.isArray(pagePayload)
                    ? pagePayload
                    : Array.isArray(pagePayload?.data) ? pagePayload.data : [];
                if (!items.length) break;
                librarySources.push(...items);
            }

            libraryLoaded = true;
            renderLibrary();
        } catch (error) {
            libraryStatus.textContent =
                "Không thể tải thư viện. Hãy kiểm tra Backend và API /api/sources/.";
            libraryList.replaceChildren();
            console.error("[TaySonLibrary] Không tải được danh mục nguồn:", error);
        }
    }

    function openLibrary() {
        libraryPanel.hidden = false;
        chatMessages.hidden = true;
        closeLibraryBtn?.focus();
        if (!libraryLoaded) loadLibrary();
        else renderLibrary();
    }

    function closeLibrary() {
        libraryPanel.hidden = true;
        chatMessages.hidden = false;
        openLibraryBtn?.focus();
    }

    /* ---------- HISTORY SIDEBAR ---------- */

    function renderHistory() {
        const conversations = chat.readConversations();

        historyList.replaceChildren();
        historyEmpty.style.display =
            conversations.length ? "none" : "flex";

        conversations.forEach(conversation => {
            const item = document.createElement("div");
            item.className = "history-item" +
                (conversation.id === activeConversationId ? " active" : "");

            const icon = document.createElement("i");
            icon.className = "bi bi-chat-left-text";

            const title = document.createElement("span");
            title.className = "history-item-title";
            title.textContent = conversation.title || "Cuộc trò chuyện mới";

            const remove = document.createElement("button");
            remove.type = "button";
            remove.className = "history-delete";
            remove.title = "Xóa cuộc trò chuyện";
            remove.innerHTML = '<i class="bi bi-trash3"></i>';

            remove.addEventListener("click", event => {
                event.stopPropagation();

                if (!confirm("Bạn có chắc muốn xóa cuộc trò chuyện này?")) {
                    return;
                }

                chat.deleteConversation(conversation.id);

                if (activeConversationId === conversation.id) {
                    activeConversationId = chat.getCurrentId();
                    if (!activeConversationId) {
                        const created = chat.createConversation();
                        activeConversationId = created.id;
                    }
                    loadConversation(activeConversationId);
                }

                renderHistory();
            });

            item.append(icon, title, remove);

            item.addEventListener("click", () => {
                if (isSending) return;

                activeConversationId = conversation.id;
                chat.setCurrentId(conversation.id);
                loadConversation(conversation.id);
                renderHistory();
            });

            historyList.appendChild(item);
        });
    }


    /* ---------- LOAD CONVERSATION ---------- */

    function loadConversation(id) {
        const conversation = chat.getConversation(id);
        if (!conversation) return;

        activeConversationId = id;

        chatMessages.querySelectorAll(
            ".chat-message, .chat-error"
        ).forEach(element => element.remove());

        const messages = conversation.messages || [];

        showWelcome(messages.length === 0);

        messages.forEach(renderMessage);
        renderHistory();
        scrollBottom();
    }

    function startNewConversation() {
        if (isSending) return;

        const conversation = chat.createConversation();
        activeConversationId = conversation.id;

        loadConversation(conversation.id);
        chatInput.value = "";
        updateInput();
        chatInput.focus();
    }


    /* ---------- SEND ---------- */

    async function sendMessage(question) {
        const text = question.trim();

        if (!text || isSending) return;

        if (text.length > 1000) {
            showError("Câu hỏi không được vượt quá 1000 ký tự.");
            return;
        }

        isSending = true;
        updateInput();

        const conversation = chat.getConversation(activeConversationId) ||
            chat.createConversation();

        activeConversationId = conversation.id;
        chat.setCurrentId(activeConversationId);

        showWelcome(false);

        chat.addMessage(activeConversationId, {
            role: "user",
            content: text
        });

        renderMessage({
            role: "user",
            content: text,
            createdAt: new Date().toISOString()
        });

        chatInput.value = "";
        chatInput.style.height = "auto";
        updateInput();
        renderHistory();

        renderTyping();

        try {
            const result = await chat.ask(text);

            removeTyping();

            const assistantMessage = {
                role: "assistant",
                content: result.answer,
                sources: result.sources,
                sufficient: result.sufficient,
                isHistoryRelated: result.isHistoryRelated,
                createdAt: new Date().toISOString()
            };

            chat.addMessage(activeConversationId, assistantMessage);
            renderMessage(assistantMessage);
            renderHistory();

        } catch (error) {
            removeTyping();
            showError(
                error.message || "Không thể kết nối đến hệ thống. Vui lòng thử lại.",
                () => retryAssistantAnswer(text)
            );
        } finally {
            isSending = false;
            updateInput();
            chatInput.focus();
        }
    }


    /* ---------- EVENTS ---------- */

    chatForm.addEventListener("submit", event => {
        event.preventDefault();
        sendMessage(chatInput.value);
    });

    chatInput.addEventListener("input", () => {
        chatInput.style.height = "auto";
        chatInput.style.height =
            `${Math.min(chatInput.scrollHeight, 130)}px`;
        updateInput();
    });

    chatInput.addEventListener("keydown", event => {
        if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();

            if (!sendButton.disabled) {
                chatForm.requestSubmit();
            }
        }
    });

    newChatBtn.addEventListener("click", startNewConversation);

    sidebarToggle.addEventListener("click", () => {
        app.classList.toggle("sidebar-collapsed");
    });

    railExpandBtn?.addEventListener("click", () => {
        app.classList.remove("sidebar-collapsed");
    });

    openLibraryBtn?.addEventListener("click", openLibrary);
    closeLibraryBtn?.addEventListener("click", closeLibrary);
    librarySearch?.addEventListener("input", renderLibrary);

    libraryPanel?.addEventListener("click", event => {
        if (event.target === libraryPanel) closeLibrary();
    });

    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && libraryPanel && !libraryPanel.hidden) {
            closeLibrary();
        }
    });

    document.querySelectorAll(".suggestion-card").forEach(button => {
        button.addEventListener("click", () => {
            if (!isSending) {
                sendMessage(button.dataset.question || "");
            }
        });
    });

    window.addEventListener("tay-son-chat-updated", () => {
        renderHistory();
    });

    window.addEventListener("storage", event => {
        if (event.key === "tay-son-chat-conversations") {
            renderHistory();
        }
    });


    /* ---------- INITIALIZE ---------- */

    let current = chat.getCurrentConversation();

    if (!current) {
        current = chat.createConversation();
    }

    activeConversationId = current.id;

    loadConversation(activeConversationId);
    renderHistory();
    updateInput();
});
