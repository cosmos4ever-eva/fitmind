export function trainingProfile(history = []) {
  const reports = history.filter(r => r?.status === "ready" && r.metrics && Number.isFinite(Date.parse(r.capturedAt)))
    .sort((a,b) => Date.parse(b.capturedAt)-Date.parse(a.capturedAt));
  const latest = reports[0];
  const axes = [
    {label:"动作次数", key:"repCount", unit:"次", max:30},
    {label:"后段幅度保持", key:"amplitudeRetentionPercent", unit:"%", max:100},
    {label:"躯干方向变化", key:"maxTorsoDriftDegrees", unit:"°", max:30},
    {label:"最高点膝角", key:"medianPeakKneeAngle", unit:"°", max:180},
  ].map(a => ({...a, value:Number.isFinite(latest?.metrics[a.key]) ? latest.metrics[a.key] : null}));
  const point = (i, ratio) => { const angle = -Math.PI/2 + i*Math.PI/2; return [210+118*ratio*Math.cos(angle),190+118*ratio*Math.sin(angle)]; };
  const points = ratio => axes.map((a,i) => point(i,ratio).join(",")).join(" ");
  const ready = axes.every(a => a.value !== null);
  const polygon = ready ? `<polygon points="${axes.map((a,i)=>point(i,Math.max(0,Math.min(1,a.value/a.max))).join(",")).join(" ")}" fill="#bafa6350" stroke="#bafa63" stroke-width="2.5"/>` : "";
  const labels = [[210,32],[340,185],[210,340],[80,185]];
  const svg = `<svg viewBox="0 0 420 380" role="img" aria-label="最近一次已保存训练的动作数据雷达图">
    ${[.25,.5,.75,1].map(r=>`<polygon points="${points(r)}" fill="none" stroke="#545b63" stroke-width="1"/>`).join("")}
    ${axes.map((a,i)=>`<line x1="210" y1="190" x2="${point(i,1)[0]}" y2="${point(i,1)[1]}" stroke="#545b63"/>`).join("")}${polygon}
    ${axes.map((a,i)=>`<text x="${labels[i][0]}" y="${labels[i][1]}" text-anchor="middle" fill="#dce2dc" font-size="13">${a.label}<tspan x="${labels[i][0]}" dy="22" fill="#bafa63" font-size="17">${a.value === null ? "—" : Math.round(a.value)+a.unit}</tspan></text>`).join("")}
    ${ready ? "" : '<text x="210" y="195" text-anchor="middle" fill="#a1aaa3" font-size="14">等待训练记录</text>'}</svg>`;
  const m = latest?.metrics;
  const analysis = !ready ? "保存一次训练后，这里会展示你的动作特征与练习建议。"
    : `最近一次记录了 ${m.repCount} 次动作。` + (m.amplitudeRetentionPercent >= 90 ? "后半程幅度基本保持住了。" : "后半程幅度有所下降，可以回看后段，结合当时的感受调整节奏。")
      + (m.maxTorsoDriftDegrees >= 8 ? "当前值得留意的是躯干稳定性：先确认机位没有移动，再观察身体是否随抬腿晃动。" : "躯干方向变化较小，可以用这次记录作为后续比较的参照。")
      + (reports.length === 1 ? "目前只有一次记录，还不能判断长期变化。" : `已保存 ${reports.length} 次训练；图中展示最近一次，不代表长期体能评分。`);
  return {svg,analysis,date:latest?.capturedAt,scale:"刻度：次数 0–30 · 幅度 0–100% · 躯干变化 0–30° · 膝角 0–180°。超出刻度按边界显示，数值保留；面积越大不代表越好。"};
}
