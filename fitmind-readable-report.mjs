import { describeMotionReport } from "./fitmind-review-copy.mjs";

const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
export function readableReport(report, review) {
  const copy = describeMotionReport({ status: report.status, ...report.metrics });
  const paragraph = text => `<p>${escape(text)}</p>`;
  const moments = (report.reviewMoments ?? []).map(moment => `<li>${escape((moment.timestampMs / 1000).toFixed(1))} 秒：${escape(moment.reason ?? moment.label ?? "建议回看动作变化")}</li>`).join("");
  const accuracy = {accurate:"基本符合",partial:"部分不准",uncertain:"无法判断",unconfirmed:"尚未确认"};
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FitMind 训练报告</title>
  <style>
  @page{size:A4;margin:18mm 18mm 20mm}
  *{box-sizing:border-box}body{font:11pt/1.75 "Microsoft YaHei","PingFang SC",sans-serif;color:#27332e;background:#eef1ef;margin:0}
  main{max-width:794px;margin:30px auto;padding:48px;background:#fff}
  header{border-top:5px solid #405f4a;padding-top:16px;border-bottom:1px solid #dce3dd;padding-bottom:20px;margin-bottom:24px}
  .brand{font:700 12pt/1.4 Arial,sans-serif;letter-spacing:3px;color:#405f4a}
  h1{font-size:26pt;line-height:1.35;letter-spacing:1px;margin:14px 0 8px;color:#172b20}
  h2{font-size:13pt;line-height:1.5;margin:26px 0 12px;padding-bottom:7px;border-bottom:1px solid #dce3dd;color:#172b20;break-after:avoid}
  p{margin:8px 0;white-space:pre-wrap;overflow-wrap:anywhere;orphans:3;widows:3}
  .meta{font-size:9pt;color:#64716a}.conclusion{padding:18px 20px;border-left:4px solid #405f4a;background:#f1f5f1;margin-bottom:20px;break-inside:avoid}
  .conclusion h2{font-size:19pt;line-height:1.5;margin:6px 0 0;padding:0;border:0}.eyebrow{font-size:9pt;letter-spacing:1px;color:#405f4a}
  article{padding:12px 0;border-bottom:1px solid #e5eae6;break-inside:avoid}article strong{font-size:11pt;color:#233d2c}article p{font-size:10pt;color:#536057}
  ul{padding-left:22px;margin:8px 0}li{padding:5px 0;break-inside:avoid}
  footer{margin-top:30px;padding-top:12px;border-top:1px solid #cdd7cf;color:#68756c;font-size:8pt}
  @media(max-width:600px){main{margin:0;padding:24px}h1{font-size:23pt}}
  @media print{body{background:#fff}main{max-width:none;margin:0;padding:0}header,footer{break-inside:avoid}.conclusion{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
  </style>
  <main><header><div class="brand">FITMIND / TRAINING REVIEW</div><h1>训练复盘报告</h1><p class="meta">${escape(report.capturedAt ? new Date(report.capturedAt).toLocaleString("zh-CN") : "")}　·　侧卧屈膝抬腿</p></header>
  <section class="conclusion"><span class="eyebrow">本次重点</span><h2>${escape(copy.title)}</h2>${copy.summary ? paragraph(copy.summary) : ""}</section>
  ${copy.takeaways.length ? "<h2>动作表现</h2>" : ""}
  ${copy.takeaways.map(item => `<article><strong>${escape(item.label)}：${escape(item.title)}</strong>${item.evidence ? paragraph("观察依据：" + item.evidence) : ""}${item.suggestion ? paragraph("下次建议：" + item.suggestion) : ""}</article>`).join("")}
  <h2>下次可以怎么做</h2>${paragraph(copy.nextStep)}
  ${moments ? `<h2>建议回看的时间点</h2><ul>${moments}</ul>` : ""}
  ${review && (review.feedback?.note || review.feedback?.accuracy && review.feedback.accuracy !== "unconfirmed" || review.correction?.actualRepCount != null || review.correction?.events?.length) ? `<h2>你的感受，也值得记录</h2>${review.correction?.actualRepCount != null ? paragraph("实际完成次数：" + review.correction.actualRepCount) : ""}${review.feedback?.accuracy && review.feedback.accuracy !== "unconfirmed" ? paragraph("观察是否符合实际：" + (accuracy[review.feedback.accuracy] ?? "尚未确认")) : ""}${review.feedback?.note ? paragraph(review.feedback.note) : ""}${(review.correction?.events ?? []).map(event => paragraph(`${(event.timestampMs / 1000).toFixed(1)} 秒：${event.kind === "missed" ? "漏计一次" : "多计一次"}`)).join("")}` : ""}
  <footer>FITMIND　·　个人训练记录<br>依据视频中可见的动作生成；原始视频不包含在报告中。</footer></main></html>`;
}
