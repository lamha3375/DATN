(() => {
  "use strict";

  const API = window.ApiClient;
  let network = null;
  let nodeDataSet = null;
  let edgeDataSet = null;
  let controlLayer = null;
  let rootNodeId = null;
  const nodeById = new Map();
  const expandedIds = new Set();
  const expansionHistory = new Map();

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

  function toGraphNode(node) {
    const type = nodeType(node);
    const color = COLORS[type] || { background: "#e5e0d6", border: "#938a7b" };
    return {
      id: String(node.id),
      label: nodeName(node),
      title: `${TYPE_LABELS[type] || "Thực thể"}: ${nodeName(node)}`,
      shape: type === "Person" ? "dot" : "ellipse",
      size: String(node.id) === String(rootNodeId) ? 30 : 22,
      color: {
        background: color.background,
        border: color.border,
        highlight: { background: color.background, border: "#4f3b28" }
      },
      borderWidth: String(node.id) === String(rootNodeId) ? 3 : 1.5,
      font: { face: "Be Vietnam Pro, sans-serif", size: 15, color: "#382d22" },
      business_id: node.business_id || node.properties?.id || node.properties?.person_id ||
        node.properties?.event_id || node.properties?.location_id || "",
      entity_type: type,
      properties: node.properties || {}
    };
  }

  const RELATION_LABELS = {
    PARTICIPATED_IN: "Tham gia sự kiện",
    COMMANDS: "Chỉ huy",
    BELONGS_TO: "Thuộc về",
    SOURCED_FROM: "Có dẫn nguồn từ",
    OCCURRED_AT: "Diễn ra tại",
    PARENT_OF: "Cha/mẹ của",
    SIBLING_OF: "Anh/chị/em ruột với",
    SPOUSE_OF: "Vợ/chồng với",
    SERVES: "Phụng sự",
    ALLIED_WITH: "Liên minh với",
    OPPOSED_TO: "Đối địch với",
    DEFEATED: "Đánh bại",
    PART_OF_CAMPAIGN: "Thuộc chiến dịch",
    ISSUED: "Ban hành",
    KILLED: "Giết",
    TEACHER_OF: "Dạy học cho",
    STUDENT_OF: "Là học trò của",
    ADVISED: "Cố vấn cho",
    APPOINTED_TO: "Được bổ nhiệm vào"
  };

  function relationName(edge) {
    const raw = String(edge?.display_type || edge?.type || "Quan hệ");
    return RELATION_LABELS[raw.toUpperCase()] || raw.replace(/_/g, " ").toLocaleLowerCase("vi");
  }

  function toGraphEdge(edge) {
    return {
      id: String(edge.id),
      from: String(edge.source),
      to: String(edge.target),
      label: relationName(edge),
      title: relationName(edge),
      arrows: "to",
      color: { color: "#a99a83", highlight: "#6d5438" },
      font: { face: "Be Vietnam Pro, sans-serif", size: 10, color: "#655746", align: "middle", strokeWidth: 3, strokeColor: "#fbf8f1" },
      smooth: { type: "dynamic" }
    };
  }

  function renderProfileNodeControls() {
    if (!network || !controlLayer) return;
    const controls = [];
    nodeById.forEach((node, id) => {
      const position = network.getPositions([id])[id];
      if (!position) return;
      const point = network.canvasToDOM(position);
      const expanded = expandedIds.has(id);
      controls.push(`<button type="button" class="profile-node-toggle ${expanded ? "is-expanded" : ""}" data-node-id="${id}" style="left:${point.x + 14}px;top:${point.y - 13}px" aria-label="${expanded ? "Thu gọn nhánh" : "Mở rộng nhánh"}" title="${expanded ? "Thu gọn nhánh" : "Mở rộng nhánh"}">${expanded ? "−" : "+"}</button>`);
    });
    controlLayer.innerHTML = controls.join("");
    controlLayer.querySelectorAll(".profile-node-toggle").forEach(button => {
      button.addEventListener("click", async event => {
        event.preventDefault();
        event.stopPropagation();
        const id = String(button.dataset.nodeId);
        button.disabled = true;
        try {
          if (expandedIds.has(id)) collapseProfileNode(id);
          else await expandProfileNode(id);
        } catch (error) {
          console.error("[ProfileGraph] Expand failed:", error);
          setStatus("Không thể mở rộng nhánh này. Vui lòng thử lại.");
        } finally {
          renderProfileNodeControls();
        }
      });
    });
  }

  async function expandProfileNode(nodeId) {
    if (!API || !nodeDataSet || !edgeDataSet) return;
    const response = await API.get(`/api/graph/node/${encodeURIComponent(nodeId)}`, { limit: 12 });
    const rawNodes = Array.isArray(response?.nodes) ? [...response.nodes] : [];
    if (response?.center && !rawNodes.some(node => String(node.id) === String(response.center.id))) {
      rawNodes.push(response.center);
    }
    const rawEdges = Array.isArray(response?.edges) ? response.edges : [];
    const nodeIds = [];
    const edgeIds = [];

    rawNodes.forEach(node => {
      const id = String(node.id);
      nodeById.set(id, node);
      nodeDataSet.update(toGraphNode(node));
      nodeIds.push(id);
    });
    rawEdges.forEach(edge => {
      const id = String(edge.id);
      edgeDataSet.update(toGraphEdge(edge));
      edgeIds.push(id);
    });

    expansionHistory.set(nodeId, { nodeIds, edgeIds });
    expandedIds.add(nodeId);
    network.once("stabilizationIterationsDone", renderProfileNodeControls);
    network.stabilize(80);
    setStatus(`Đang hiển thị ${nodeDataSet.getIds().length} nút; có thể tiếp tục mở rộng từng nhánh.`);
  }

  function collapseProfileNode(nodeId) {
    const snapshot = expansionHistory.get(nodeId);
    expandedIds.delete(nodeId);
    expansionHistory.delete(nodeId);
    if (!snapshot) return;

    snapshot.edgeIds.forEach(edgeId => {
      const usedElsewhere = [...expansionHistory.values()].some(item => item.edgeIds.includes(edgeId));
      if (!usedElsewhere) edgeDataSet.remove(edgeId);
    });
    snapshot.nodeIds.forEach(id => {
      if (id === rootNodeId) return;
      const usedElsewhere = [...expansionHistory.values()].some(item => item.nodeIds.includes(id));
      const connected = edgeDataSet.get().some(edge => edge.from === id || edge.to === id);
      if (!usedElsewhere && !connected) {
        nodeDataSet.remove(id);
        nodeById.delete(id);
      }
    });
    setStatus(`Đã thu gọn nhánh; đang hiển thị ${nodeDataSet.getIds().length} nút.`);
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

      rootNodeId = String(rootId);
      nodeById.clear();
      expandedIds.clear();
      expansionHistory.clear();

      const nodes = rawNodes.map(node => {
        nodeById.set(String(node.id), node);
        return toGraphNode(node);
      });
      const edges = rawEdges.map(toGraphEdge);

      if (network) network.destroy();
      nodeDataSet = new vis.DataSet(nodes);
      edgeDataSet = new vis.DataSet(edges);
      network = new vis.Network(canvas, {
        nodes: nodeDataSet,
        edges: edgeDataSet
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

      expandedIds.add(rootNodeId);
      expansionHistory.set(rootNodeId, {
        nodeIds: nodes.map(node => node.id),
        edgeIds: edges.map(edge => edge.id)
      });

      const wrapper = canvas.parentElement;
      if (wrapper) {
        wrapper.style.position = "relative";
        controlLayer = wrapper.querySelector(".profile-graph-node-controls");
        if (!controlLayer) {
          controlLayer = document.createElement("div");
          controlLayer.className = "profile-graph-node-controls";
          controlLayer.setAttribute("aria-label", "Điều khiển mở rộng các nút");
          wrapper.appendChild(controlLayer);
        }
      }

      network.once("stabilizationIterationsDone", () => {
        network.setOptions({ physics: { enabled: false } });
        network.fit({ animation: { duration: 350, easingFunction: "easeInOutQuad" } });
        renderProfileNodeControls();
      });
      network.on("zoom", renderProfileNodeControls);
      network.on("dragEnd", renderProfileNodeControls);

      network.on("click", params => {
        if (!params.nodes?.length) return;
        const selected = nodeById.get(String(params.nodes[0]));
        if (!selected) return;
        const type = nodeType(selected);
        const businessId = selected.business_id || selected.properties?.id ||
          selected.properties?.person_id || selected.properties?.event_id;
        if (type === "Person" && businessId && businessId !== detail?.id) {
          window.location.href = `characters.html?id=${encodeURIComponent(businessId)}`;
        } else if (type === "Event" && businessId) {
          window.location.href = `timeline.html?eventId=${encodeURIComponent(businessId)}`;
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
