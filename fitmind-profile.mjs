export function trainingProfile(history = []) {
  const reports = history.filter(r => r?.status === "ready" && r.metrics && Number.isFinite(Date.parse(r.capturedAt)))
    .sort((a,b) => Date.parse(b.capturedAt)-Date.parse(a.capturedAt));
  const latest = reports[0];
  const today = Math.floor(Date.now()/86400000);
  const days = [...new Set(reports.map(r=>Math.floor(Date.parse(r.capturedAt)/86400000)))].filter(d=>d<=today && today-d<28).sort((a,b)=>a-b);
  const weeks = new Set(days.map(d=>Math.floor((today-d)/7))).size;
  const gaps = days.slice(1).map((d,i)=>d-days[i]);
  const mean = gaps.reduce((a,b)=>a+b,0)/(gaps.length||1);
  const regular = gaps.length>=3 ? Math.max(0,100*(1-Math.sqrt(gaps.reduce((s,g)=>s+(g-mean)**2,0)/gaps.length)/mean)) : null;
  const comparable = reports.filter(r=>r.userId===latest?.userId && r.exerciseId===latest?.exerciseId && r.provenance?.algorithmVersion===latest?.provenance?.algorithmVersion && Number.isFinite(r.metrics.amplitudeRetentionPercent));
  const growth = new Set(comparable.map(r=>r.capturedAt.slice(0,10))).size>=3 ? comparable[0].metrics.amplitudeRetentionPercent-comparable.at(-1).metrics.amplitudeRetentionPercent : null;
  const axes = [
    {label:"持久性",value:days.length?weeks:null,unit:"/4 周",max:4},
    {label:"规律性",value:regular,unit:"",max:100},
    {label:"强度",value:null,unit:"",max:100},
    {label:"成长性",value:growth===null?null:Math.max(0,Math.min(100,50+growth)),text:growth===null?null:`${growth>0?"+":""}${Math.round(growth)}百分点`,max:100},
  ];
  const point = (i, ratio) => { const angle = -Math.PI/2 + i*Math.PI/2; return [210+118*ratio*Math.cos(angle),190+118*ratio*Math.sin(angle)]; };
  const points = ratio => axes.map((a,i) => point(i,ratio).join(",")).join(" ");
  const known = axes.map((a,i)=>({...a,i})).filter(a=>a.value!==null);
  const ready = known.length>=3;
  const polygon = ready ? `<polygon points="${known.map(a=>point(a.i,Math.max(0,Math.min(1,a.value/a.max))).join(",")).join(" ")}" fill="#bafa6350" stroke="#bafa63" stroke-width="2.5"/>` : "";
  const labels = [[210,32],[340,185],[210,340],[80,185]];
  const svg = `<svg viewBox="0 0 420 380" role="img" aria-label="最近一次已保存训练的动作数据雷达图">
    ${[.25,.5,.75,1].map(r=>`<polygon points="${points(r)}" fill="none" stroke="#545b63" stroke-width="1"/>`).join("")}
    ${axes.map((a,i)=>`<line x1="210" y1="190" x2="${point(i,1)[0]}" y2="${point(i,1)[1]}" stroke="#545b63"/>`).join("")}${polygon}
    ${axes.map((a,i)=>`<text x="${labels[i][0]}" y="${labels[i][1]}" text-anchor="middle" fill="#dce2dc" font-size="13">${a.label}<tspan x="${labels[i][0]}" dy="22" fill="#bafa63" font-size="17">${a.value === null ? "待积累" : a.text ?? Math.round(a.value)+a.unit}</tspan></text>`).join("")}
    ${ready ? "" : '<text x="210" y="195" text-anchor="middle" fill="#a1aaa3" font-size="14">积累训练画像</text>'}</svg>`;
  const analysis = !latest ? "保存训练后，这里会逐步呈现你的训练习惯。" : `最近28天有 ${days.length} 个训练日，覆盖 ${weeks} 周。` + (regular===null ? "规律性需要至少4个训练日。" : regular>=75 ? "训练间隔比较稳定。" : "训练间隔有波动，可以尝试固定练习时间。") + (growth===null ? "成长性需要至少3个不同训练日的同动作、同算法记录。" : `后段幅度保持较早期变化 ${Math.round(growth)} 个百分点，作为成长参考。`) + "强度缺少时长或主观用力数据，暂不评分。缺失维度不参与绿色填充。";
  return {svg,analysis,date:latest?.capturedAt};
}
