(() => {
"use strict";
const branches=[
{id:"origin",number:"01",title:"Bối cảnh và khởi nguồn",subtitle:"Nguyên nhân · Mầm mống phong trào",slots:[
{id:"origin-crisis",title:"Khủng hoảng chính quyền Đàng Trong",hint:"Bối cảnh chính trị – xã hội",detail:"Nội bộ chính quyền họ Nguyễn suy yếu, bộ máy cai trị bộc lộ nhiều bất cập."},
{id:"origin-tax",title:"Sưu thuế và đời sống nhân dân",hint:"Nguyên nhân xã hội",detail:"Gánh nặng tô thuế, lao dịch cùng tình trạng bất công làm gia tăng bất mãn."},
{id:"origin-leaders",title:"Ba anh em Tây Sơn",hint:"Lực lượng khởi xướng",detail:"Nguyễn Nhạc, Nguyễn Huệ và Nguyễn Lữ trở thành những thủ lĩnh tiêu biểu của phong trào."},
{id:"origin-1771",title:"Khởi nghĩa Tây Sơn (1771)",hint:"Mốc mở đầu",detail:"Phong trào khởi nghĩa bùng nổ tại Tây Sơn, Bình Định ngày nay."}]},
{id:"military",number:"02",title:"Quân sự và bảo vệ độc lập",subtitle:"Khởi nghĩa · Thống nhất · Chống ngoại xâm",slots:[
{id:"military-quynhon",title:"Kiểm soát thành Quy Nhơn (1773)",hint:"Mở rộng lực lượng",detail:"Nghĩa quân chiếm thành Quy Nhơn, tạo bước phát triển quan trọng ở Đàng Trong."},
{id:"military-rg",title:"Chiến thắng Rạch Gầm – Xoài Mút (1785)",hint:"Đánh bại quân Xiêm",detail:"Quân Tây Sơn dưới sự chỉ huy của Nguyễn Huệ đánh tan lực lượng Xiêm tại khu vực sông Tiền."},
{id:"military-thanglong",title:"Tiến quân ra Bắc, lật đổ họ Trịnh (1786)",hint:"Biến chuyển Đàng Ngoài",detail:"Quân Tây Sơn tiến ra Bắc Hà, chấm dứt chính quyền chúa Trịnh."},
{id:"military-ngoc",title:"Ngọc Hồi – Đống Đa (1789)",hint:"Bảo vệ độc lập",detail:"Quang Trung chỉ huy chiến dịch đánh bại quân Thanh, bảo vệ nền độc lập."}]},
{id:"politics",number:"03",title:"Chính trị và thể chế",subtitle:"Tổ chức quyền lực · Đối nội · Ngoại giao",slots:[
{id:"politics-emperor",title:"Quang Trung lên ngôi hoàng đế (1788)",hint:"Thiết lập vương triều",detail:"Nguyễn Huệ lên ngôi hoàng đế tại Phú Xuân, lấy niên hiệu Quang Trung."},
{id:"politics-capital",title:"Phú Xuân trở thành trung tâm triều đình",hint:"Tổ chức nhà nước",detail:"Triều đình Tây Sơn đặt trung tâm chính trị ở Phú Xuân."},
{id:"politics-diplomacy",title:"Ngoại giao với nhà Thanh",hint:"Giữ môi trường hòa bình",detail:"Sau chiến thắng năm 1789, triều Tây Sơn triển khai bang giao với nhà Thanh."},
{id:"politics-crisis",title:"Khủng hoảng triều chính cuối thời Tây Sơn",hint:"Hạn chế và suy yếu",detail:"Sau khi Quang Trung qua đời, triều đình đối mặt bất ổn và khó khăn trong điều hành."}]},
{id:"society",number:"04",title:"Xã hội và dân cư",subtitle:"Nông dân · Cộng đồng · Trật tự xã hội",slots:[
{id:"society-support",title:"Sự tham gia của đông đảo nông dân",hint:"Nền tảng xã hội",detail:"Phong trào thu hút nhiều tầng lớp nhân dân, trong đó nông dân là lực lượng quan trọng."},
{id:"society-mobilize",title:"Tổ chức lực lượng và huy động nhân lực",hint:"Xây dựng sức mạnh",detail:"Quá trình phát triển phong trào gắn với việc tập hợp, tổ chức lực lượng ở nhiều địa phương."},
{id:"society-unify",title:"Chấm dứt tình trạng chia cắt kéo dài",hint:"Tác động chính trị – xã hội",detail:"Những thắng lợi quân sự góp phần xóa bỏ các chính quyền cát cứ lớn cuối thế kỷ XVIII."},
{id:"society-limit",title:"Biến động và bất ổn cuối triều",hint:"Thách thức xã hội",detail:"Chiến tranh và khủng hoảng quyền lực tác động đến đời sống và trật tự xã hội."}]},
{id:"economy",number:"05",title:"Kinh tế",subtitle:"Nông nghiệp · Thương mại · Phục hồi",slots:[
{id:"economy-recover",title:"Khôi phục sản xuất sau chiến tranh",hint:"Nông nghiệp",detail:"Ổn định đời sống và phục hồi sản xuất là yêu cầu cấp thiết của chính quyền."},
{id:"economy-land",title:"Chăm lo ruộng đất và sức sản xuất",hint:"Nguồn lực nông thôn",detail:"Các chủ trương hướng tới khôi phục nông nghiệp và tạo điều kiện cho dân trở về sản xuất."},
{id:"economy-trade",title:"Duy trì lưu thông và trao đổi hàng hóa",hint:"Thương mại",detail:"Ổn định các tuyến giao thương và trao đổi là một yêu cầu trong quản lý đất nước."},
{id:"economy-limit",title:"Chiến tranh và thời gian trị vì ngắn",hint:"Giới hạn cải cách",detail:"Chiến sự kéo dài và thời gian củng cố chính quyền hạn chế kết quả phục hồi kinh tế."}]},
{id:"culture",number:"06",title:"Văn hóa và giáo dục",subtitle:"Giáo dục · Chữ viết · Nhân tài",slots:[
{id:"culture-nom",title:"Đề cao việc sử dụng chữ Nôm",hint:"Ngôn ngữ và văn hóa",detail:"Triều Quang Trung có chủ trương nâng cao vị thế chữ Nôm trong hoạt động văn hóa và hành chính."},
{id:"culture-school",title:"Chấn chỉnh học tập và thi cử",hint:"Giáo dục",detail:"Việc học và tuyển chọn người có năng lực được đặt trong chương trình xây dựng đất nước."},
{id:"culture-sy",title:"La Sơn phu tử Nguyễn Thiếp",hint:"Trọng dụng hiền tài",detail:"Nguyễn Thiếp được Quang Trung trọng dụng, gắn với tư vấn giáo dục và chính sự."},
{id:"culture-legacy",title:"Di sản và ký ức về phong trào Tây Sơn",hint:"Giá trị lịch sử",detail:"Phong trào để lại dấu ấn sâu đậm về tinh thần độc lập, thống nhất và vai trò quần chúng."}]}
];
const $=id=>document.getElementById(id);
const allSlots=branches.flatMap(b=>b.slots.map(s=>({...s,branchId:b.id,branchTitle:b.title})));
const state={placed:new Set(),selected:null,dragged:null};
const cards=allSlots.map((s,i)=>({id:s.id,branchId:s.branchId,branchTitle:s.branchTitle,title:s.title,detail:s.detail,tag:s.hint,serial:i+1}));
const shuffle=a=>{const x=[...a];for(let i=x.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[x[i],x[j]]=[x[j],x[i]];}return x;};
const escapeHTML=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function renderMap(){ $("mindmapBranches").innerHTML=branches.map(b=>`<section class="mindmap-branch" aria-labelledby="branch-${b.id}"><header class="mindmap-branch-head"><span class="mindmap-branch-number">${b.number}</span><div><h3 id="branch-${b.id}">${b.title}</h3><p>${b.subtitle}</p></div></header><div class="mindmap-slots">${b.slots.map((s,i)=>`<button type="button" class="mindmap-slot" data-slot="${s.id}" aria-label="Vị trí trống: ${escapeHTML(s.title)}"><span class="mindmap-slot-index">${String(i+1).padStart(2,"0")}</span><span class="mindmap-slot-copy"><strong>Vị trí còn trống</strong><small>Di chuột để xem gợi ý</small><span class="mindmap-slot-detail">${escapeHTML(s.detail)}</span></span></button>`).join("")}</div></section>`).join("");}
function renderCards(){const pile=$("paperPile");pile.innerHTML="";shuffle(cards.filter(c=>!state.placed.has(c.id))).forEach((card,i)=>{const el=document.createElement("button");el.type="button";el.className="paper-card";el.draggable=true;el.dataset.card=card.id;el.style.setProperty("--tilt",((Math.random()*3.4)-1.7).toFixed(1)+"deg");el.innerHTML=`<small>${escapeHTML(card.tag)}</small><strong>${escapeHTML(card.title)}</strong><p>${escapeHTML(card.detail)}</p>`;el.title=card.detail;el.addEventListener("click",()=>selectCard(card.id));el.addEventListener("dragstart",e=>{state.dragged=card.id;state.selected=card.id;el.classList.add("is-dragging");e.dataTransfer.setData("text/plain",card.id);e.dataTransfer.effectAllowed="move";});el.addEventListener("dragend",()=>{state.dragged=null;el.classList.remove("is-dragging");});pile.appendChild(el);});$("paperCount").textContent=pile.children.length+" mảnh";if(!pile.children.length)pile.innerHTML='<p class="text-muted small">Bàn tư liệu đã trống. Bạn đã dùng hết các mảnh giấy.</p>';}
function selectCard(id){state.selected=id;document.querySelectorAll(".paper-card").forEach(el=>el.classList.toggle("is-selected",el.dataset.card===id));const card=cards.find(c=>c.id===id);setFeedback("Đã chọn: "+card.title+". Bây giờ hãy chọn vị trí phù hợp trên bản đồ.");}
function setFeedback(msg,kind=""){const el=$("mindmapFeedback");el.textContent=msg;el.className="mindmap-feedback"+(kind?" is-"+kind:"");}
function placeCard(cardId,slotId){if(!cardId)return;const card=cards.find(c=>c.id===cardId),slot=allSlots.find(s=>s.id===slotId),target=document.querySelector('[data-slot="'+slotId+'"]');if(!card||!slot||state.placed.has(slotId))return;if(card.id!==slot.id){target.classList.remove("is-wrong");void target.offsetWidth;target.classList.add("is-wrong");setFeedback("Chưa đúng vị trí. Hãy đọc lại gợi ý và thử một nhánh khác nhé.","error");window.setTimeout(()=>target.classList.remove("is-wrong"),350);return;}state.placed.add(cardId);target.classList.add("is-correct");target.innerHTML=`<span class="mindmap-slot-index"><i class="bi bi-check-circle-fill"></i></span><span class="mindmap-slot-copy"><strong>${escapeHTML(card.title)}</strong><small>${escapeHTML(card.tag)}</small><span class="mindmap-slot-detail">${escapeHTML(card.detail)}</span></span>`;target.title=card.detail;target.setAttribute("aria-label",card.title+". "+card.detail);target.disabled=true;state.selected=null;renderCards();updateProgress();setFeedback("Chính xác! "+card.title+" đã được đặt vào nhánh "+slot.branchTitle+".","success");if(state.placed.size===cards.length){$("mindmapCompletion").hidden=false;$("mindmapCompletion").scrollIntoView({behavior:"smooth",block:"center"});setFeedback("Tuyệt vời! Bạn đã hoàn thiện toàn bộ bản đồ tư duy.","success");}}
function updateProgress(){$("mindmapProgress").textContent=state.placed.size+" / "+cards.length+" mảnh tư liệu";$("mindmapProgressHint").textContent=state.placed.size===cards.length?"Đã hoàn thiện toàn bộ bản đồ.":state.placed.size?"Còn "+(cards.length-state.placed.size)+" mảnh đang chờ được kết nối.":"Bản đồ đang chờ bạn hoàn thiện.";}
$("mindmapBranches").addEventListener("click",e=>{const slot=e.target.closest("[data-slot]");if(slot&&state.selected)placeCard(state.selected,slot.dataset.slot);});
$("mindmapBranches").addEventListener("dragover",e=>{const slot=e.target.closest("[data-slot]");if(slot&&!slot.disabled){e.preventDefault();slot.classList.add("is-target");}});
$("mindmapBranches").addEventListener("dragleave",e=>{const slot=e.target.closest("[data-slot]");if(slot)slot.classList.remove("is-target");});
$("mindmapBranches").addEventListener("drop",e=>{const slot=e.target.closest("[data-slot]");if(!slot)return;e.preventDefault();slot.classList.remove("is-target");placeCard(e.dataTransfer.getData("text/plain")||state.dragged,slot.dataset.slot);});
function reset(){state.placed.clear();state.selected=null;state.dragged=null;renderMap();renderCards();updateProgress();$("mindmapCompletion").hidden=true;setFeedback("Bản đồ đã được làm mới. Các mảnh giấy đã xáo trộn lại.");}
$("mindmapShuffle").addEventListener("click",()=>{state.selected=null;renderCards();setFeedback("Đã xáo trộn lại các mảnh tư liệu chưa sử dụng.");});
$("mindmapReset").addEventListener("click",reset);$("mindmapPlayAgain").addEventListener("click",reset);
renderMap();renderCards();updateProgress();
})();