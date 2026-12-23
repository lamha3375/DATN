/* Dòng thời gian đa lăng kính — event time × record time */
document.addEventListener("DOMContentLoaded", () => {
  const root=document.getElementById("historicalLens");
  if(!root || !window.ApiClient) return;
  const $=id=>root.querySelector("#"+id);
  const state={events:[],eventYear:1785,recordYear:1785,lens:"all"};
  const minYear=1700,maxYear=1900;
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const yearOf=v=>{const m=String(v??"").match(/-?\d{1,4}/);return m?Number(m[0]):null};
  const eventYear=e=>yearOf(e.start_date??e.startDate??e.start_year??e.year??e.date);
  const sources=e=>Array.isArray(e.sources)?e.sources:[];
  const sourceYear=s=>yearOf(s.publication_year??s.year??s.published_year??s.date);
  const sourceName=s=>s.title??s.name??s.source_name??"Tư liệu chưa rõ tên";
  const eventName=e=>e.event_name??e.name??e.title??"Sự kiện lịch sử";
  const people=e=>(Array.isArray(e.people)?e.people:Array.isArray(e.characters)?e.characters:[]).map(p=>typeof p==="string"?p:p?.name??p?.person_name??"").filter(Boolean);
  const colors={all:{ink:"#604b34",paper:"#f8f4ed",label:"Toàn cảnh"},tay_son:{ink:"#9b5739",paper:"#fbf0e8",label:"Tây Sơn"},nguyen:{ink:"#426b78",paper:"#edf4f5",label:"Thế lực Nguyễn"},trinh:{ink:"#78638d",paper:"#f3eff7",label:"Thế lực Trịnh"},le:{ink:"#8a7441",paper:"#f7f3e7",label:"Triều Lê"},qing:{ink:"#9b7651",paper:"#f7f0e7",label:"Nhà Thanh"}};
  function sync(changed){
    const eventInput=$("eventYear"),recordInput=$("recordYear");
    let event=Number(eventInput.value),record=Number(recordInput.value);
    // Invariant: event year must never be later than record year.
    if(event>record){
      if(changed==="event") record=event;
      else event=record;
    }
    event=Math.max(minYear,Math.min(maxYear,event));
    record=Math.max(minYear,Math.min(maxYear,record));
    eventInput.value=String(event);recordInput.value=String(record);
    state.eventYear=event;state.recordYear=record;state.lens=$("lensPerspective").value;
    $("eventYearValue").textContent=event;
    $("recordYearValue").textContent=record;
    $("pastYear").textContent=Math.max(minYear,event-1);
    $("currentYear").textContent=event;
    $("futureYear").textContent=Math.min(maxYear,event+1);
    $("lensSwatch").style.background=colors[state.lens].ink;
    $("lensSwatchLive").style.background=colors[state.lens].ink;
    $("lensName").textContent=colors[state.lens].label;
    render();
  }
  function render(){
    const selected=state.events.filter(e=>eventYear(e)!==null && eventYear(e)<=state.eventYear);
    const current=state.events.filter(e=>eventYear(e)===state.eventYear);
    const future=state.events.filter(e=>eventYear(e)!==null && eventYear(e)>state.eventYear);
    const lens=colors[state.lens];
    $("pastCount").textContent=selected.filter(e=>eventYear(e)<state.eventYear).length+" sự kiện";
    $("currentCount").textContent=current.length+" sự kiện";
    $("futureCount").textContent=future.length+" sự kiện";
    $("pastEvents").innerHTML=selected.filter(e=>eventYear(e)<state.eventYear).sort((a,b)=>eventYear(b)-eventYear(a)).slice(0,5).map(e=>card(e,"past",lens)).join("")||'<p class="lens-empty">Chưa có dấu mốc trước thời điểm này.</p>';
    $("currentEvents").innerHTML=current.map(e=>card(e,"current",lens)).join("")||'<p class="lens-empty">Không có sự kiện được ghi nhận đúng năm này. Thử dịch chuyển trục thời gian.</p>';
    $("futureEvents").innerHTML=future.sort((a,b)=>eventYear(a)-eventYear(b)).slice(0,5).map(e=>card(e,"future",lens)).join("")||'<p class="lens-empty">Không còn sự kiện phía trước trong phạm vi dữ liệu.</p>';
    $("lensPerspectiveNote").textContent="Lăng kính "+lens.label+" chỉ đổi cách nhấn màu và nhóm trình bày. Nội dung sự kiện và dữ kiện nguồn không bị viết lại theo phe phái.";
  }
  function card(e,status,lens){
    const name=eventName(e),year=eventYear(e),p=people(e);
    return '<article class="lens-event lens-'+status+'" style="--lens-ink:'+lens.ink+';--lens-paper:'+lens.paper+'"><time>'+year+'</time><div><strong>'+esc(name)+'</strong><p>'+esc(e.description??e.result??"Chưa có mô tả chi tiết trong dữ liệu sự kiện.")+'</p><small class="lens-people">'+(p.length?p.map(person=>"<span>"+esc(person)+"</span>").join(""):"Chưa liên kết nhân vật")+'</small></div></article>';
  }
  $("eventYear").addEventListener("input",()=>sync("event"));\n  $("recordYear").addEventListener("input",()=>sync("record"));\n  $("lensPerspective").addEventListener("change",()=>sync("lens"));
  $("eventYear").addEventListener("change",sync);
  $("recordYear").addEventListener("change",sync);
  $("lensReset").addEventListener("click",()=>{$("eventYear").value=1785;$("recordYear").value=1785;$("lensPerspective").value="all";sync();});
  window.ApiClient.get("/api/timeline/").then(data=>{
    const raw=Array.isArray(data)?data:(data?.events??data?.items??data?.results??data?.timeline??data?.data??[]);
    state.events=raw.flatMap(item=>Array.isArray(item?.events)?item.events.map(e=>({...e,year:e.year??item.year})):[item]).filter(e=>eventYear(e)!==null);
    const years=state.events.map(eventYear);
    if(years.length){$("eventYear").min=String(minYear);$("eventYear").max=String(maxYear);$("eventYear").value=1785;}
    const recordYears=state.events.flatMap(e=>sources(e).map(sourceYear).filter(y=>y!==null));
    $("recordYear").min=String(minYear);$("recordYear").max=String(maxYear);$("recordYear").value=1785;
    sync();
  }).catch(()=>{$("pastEvents").innerHTML='<p class="lens-empty">Không thể tải dữ liệu dòng thời gian. Hãy kiểm tra kết nối máy chủ.</p>';});
});
