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
  let analysis;
  if (!latest) {
    analysis = "从一次练习开始，留下你的训练记录。之后可以在这里回顾自己的节奏和变化。";
  } else if (!days.length) {
    analysis = "最近还没有新的训练记录。可以从一次熟悉的练习重新开始，慢慢找回自己的节奏。";
  } else {
    const habit = regular === null
      ? "你已经开始记录训练，习惯还在建立中。接下来可以先固定练习时间，让训练逐渐成为日常的一部分。"
      : regular >= 75
        ? "从已保存的记录看，你的训练间隔比较稳定。可以继续保持这个节奏，关注每次练习是否完成得更从容。"
        : "从已保存的记录看，你的训练节奏还有些起伏。可以先安排容易坚持的固定时段，逐步建立规律。";
    const progress = growth === null
      ? "目前还不急于判断进步，继续记录同类练习后再看变化。"
      : growth > 3
        ? "与早期记录相比，你在后半程保持动作幅度方面有所改善，可以继续观察这种变化是否持续。"
        : growth < -3
          ? "最近一次后半程的动作幅度保持不如早期，可以结合当时的体感回看，留意是否需要调整练习节奏。"
          : "前后记录中的动作幅度保持比较接近，可以先把稳定表现延续下去。";
    analysis = habit + progress;
  }
  return {svg,analysis,date:latest?.capturedAt};
}
