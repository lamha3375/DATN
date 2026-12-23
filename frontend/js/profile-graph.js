(() => {
  "use strict";

  const API = window.ApiClient;
  let network = null;

  const TYPE_LABELS = {
    Person: "Nhân vật",
    Event: "Sự kiện",
    Battle: "Trận đánh",
    Campaign: "Chiến dịch",
    Location: "Địa điểm",
    Faction: "Phe phái",
    Source: "Nguồn tư liệu",
    Document: "Văn kiện",
    Policy: "Chính sách",
    Unit: "Đơn vị",
    Tactics: "Chiến thuật"
  };

  const COLORS = {
    Person: { background: "#ead2b4", border: "#987044" },
    Event: { background: "#d7e1cc", border: "#71865e" },
    Location: { background: "#d0e0e8", border: "#6f8e9e" },
    Faction: { background: "#ead3dc", border: "#a9788b" },
    Source: { background: "#dedbd2", border: "#898477" }
  };

  function nodeType(node) {
    const labels = Array.isArray(node?.labels) ? node.labels : [node?.labels];
    const raw = labels.find(Boolean) || "Unknown";
    return ({
      NhanVat: "Person",
      SuKien: "Event",
      DiaDiem: "Location",
      TheLuc: "Faction",
      NguonTaiLieu: "Source"
    })[raw] || raw;
  }

  function nodeName(node) {
    const p = node?.properties || {};
    return p.name || p.full_name || p.event_name || p.title ||
      p.source_name || p.modern_name || p.historical_name || "Thực thể";
  }

  function setStatus(message) {
    const status = document.getElementById("profileGraphStatus");
    if (status) status.textContent = message;
  }

  async function loadProfileGraph(detail) {
    const canvas = document.getElementById("profile-relationship-graph");
    if (!canvas) return;

    if (typeof vis === "undefined") {
      setStatus("Không tải được thư viện hiển thị sơ đồ.");
      return;
    }
    if (!API) {
      setStatus("Không kết nối được API đồ thị.");
      return;
    }

    const name = detail?.name || canvas.dataset.personName || "";
    if (!name) {
      setStatus("Không xác định được nhân vật trung tâm.");
      return;
    }

    setStatus("Đang truy xuất các quan hệ từ Neo4j...");

    try {
      let search = await API.get("/api/graph/search", {
        keyword: detail?.id || name,
        entity_type: "Person",
        limit: 10
      });
      let results = Array.isArray(search?.results) ? search.results : [];
      let root = results.find(item =>
        String(item.business_id || item.properties?.id || "") === String(detail?.id || "")
      );
      if (!root) {
        root = results.find(item =>
          String(item.properties?.name || item.properties?.full_name || "")
            .trim().toLocaleLowerCase("vi") === name.trim().toLocaleLowerCase("vi")
        );
      }
      if (!root && detail?.id) {
        search = await API.get("/api/graph/search", { keyword: name, entity_type: "Person", limit: 10 });
        results = Array.isArray(search?.results) ? search.results : [];
        root = results.find(item =>
          String(item.properties?.name || item.properties?.full_name || "")
            .trim().toLocaleLowerCase("vi") === name.trim().toLocaleLowerCase("vi")
        ) || results[0];
      }
      root = root || results[0];

      if (!root) {
        setStatus("Chưa tìm thấy nút nhân vật trong đồ thị Neo4j.");
        return;
      }

      const rootId = root.node_id || root.id;
      const graph = await API.get(`/api/graph/node/${encodeURIComponent(rootId)}`, { limit: 50 });
      const rawNodes = Array.isArray(graph?.nodes) ? [...graph.nodes] : [];
      if (graph?.center && !rawNodes.some(node => String(node.id) === String(graph.center.id))) {
        rawNodes.push(graph.center);
      }
      const rawEdges = Array.isArray(graph?.edges) ? graph.edges : [];

      if (!rawNodes.length) {
        setStatus("Nhân vật hiện chưa có các quan hệ được trả về từ Neo4j.");
        return;
      }

      const nodes = rawNodes.map(node => {
        const type = nodeType(node);
        const color = COLORS[type] || { background: "#e5e0d6", border: "#938a7b" };
        return {
          id: String(node.id),
          label: nodeName(node),
          title: `${TYPE_LABELS[type] || "Thực thể"}: ${nodeName(node)}`,
          shape: type === "Person" ? "dot" : "ellipse",
          size: String(node.id) === String(rootId) ? 30 : 22,
          color: {
            background: color.background,
            border: color.border,
            highlight: { background: color.background, border: "#4f3b28" }
          },
          borderWidth: String(node.id) === String(rootId) ? 3 : 1.5,
          font: { face: "Be Vietnam Pro, sans-serif", size: 15, color: "#382d22" },
          business_id: node.business_id || node.properties?.id || node.properties?.person_id ||
            node.properties?.event_id || node.properties?.location_id || "",
          entity_type: type,
          properties: node.properties || {}
        };
      });

      const edges = rawEdges.map(edge => ({
        id: String(edge.id),
        from: String(edge.source),
        to: String(edge.target),
        label: edge.display_type || edge.type || "",
        title: edge.display_type || edge.type || "Quan hệ",
        arrows: "to",
        color: { color: "#a99a83", highlight: "#6d5438" },
        font: { face: "Be Vietnam Pro, sans-serif", size: 10, color: "#655746", align: "middle", strokeWidth: 3, strokeColor: "#fbf8f1" },
        smooth: { type: "dynamic" }
      }));

      if (network) network.destroy();
      network = new vis.Network(canvas, {
        nodes: new vis.DataSet(nodes),
        edges: new vis.DataSet(edges)
      }, {
        autoResize: true,
        interaction: { hover: true, tooltipDelay: 120, navigationButtons: true, keyboard: true },
        physics: {
          enabled: true,
          solver: "forceAtlas2Based",
          forceAtlas2Based: {
            gravitationalConstant: -95,
            centralGravity: 0.012,
            springLength: 155,
            springConstant: 0.045,
            damping: 0.82,
            avoidOverlap: 0.9
          },
          stabilization: { enabled: true, iterations: 180 }
        },
        nodes: { shadow: { enabled: true, size: 7, x: 1, y: 2 } },
        edges: { width: 1.5, selectionWidth: 2 }
      });

      network.once("stabilizationIterationsDone", () => {
        network.setOptions({ physics: { enabled: false } });
        network.fit({ animation: { duration: 350, easingFunction: "easeInOutQuad" } });
      });

      network.on("click", params => {
        if (!params.nodes?.length) return;
        const selected = nodes.find(node => node.id === String(params.nodes[0]));
        if (!selected) return;
        if (selected.entity_type === "Person" && selected.business_id && selected.business_id !== detail?.id) {
          window.location.href = `characters.html?id=${encodeURIComponent(selected.business_id)}`;
        } else if (selected.entity_type === "Event" && selected.business_id) {
          window.location.href = `timeline.html?eventId=${encodeURIComponent(selected.business_id)}`;
        }
      });

      setStatus(`Đang hiển thị ${nodes.length} thực thể và ${edges.length} mối quan hệ trực tiếp.`);
    } catch (error) {
      console.error("[ProfileGraph] Load error:", error);
      setStatus(error.message || "Không thể tải sơ đồ quan hệ.");
    }
  }

  document.addEventListener("character:profile-loaded", event => {
    loadProfileGraph(event.detail || {});
  });
})();
