import { describeMotionReport } from "./fitmind-review-copy.mjs";

const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
export function readableReport(report, review) {
  const copy = describeMotionReport({ status: report.status, ...report.metrics });
  const paragraph = text => `<p>${escape(text)}</p>`;
  const moments = (report.reviewMoments ?? []).map(moment => `<li>${escape((moment.timestampMs / 1000).toFixed(1))} 秒：${escape(moment.reason ?? moment.label ?? "建议回看动作变化")}</li>`).join("");
  const accuracy = {accurate:"基本符合",partial:"部分不准",uncertain:"无法判断",unconfirmed:"尚未确认"};
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FitMind 训练报告</title>
  <style>body{font:17px/1.8 system-ui,sans-serif;color:#18231d;background:#f5f7f5;margin:0}main{max-width:800px;margin:32px auto;padding:36px;background:white;border-radius:16px}h1{font-size:30px}h2{font-size:22px;margin-top:30px}article{padding:14px 20px;border:1px solid #dce3dd;border-radius:10px;margin:12px 0}p{white-space:pre-wrap;overflow-wrap:anywhere}.meta{color:#59665d}@media(max-width:600px){main{margin:0;padding:22px}}@media print{body{background:white}main{margin:0;padding:0}article{break-inside:avoid}}</style>
  <main><h1>FitMind · 本次训练报告</h1><p class="meta">${escape(report.capturedAt ? new Date(report.capturedAt).toLocaleString("zh-CN") : "")} · 侧卧屈膝抬腿</p>
  <h2>${escape(copy.title)}</h2>${copy.summary ? paragraph(copy.summary) : ""}
  ${copy.takeaways.map(item => `<article><strong>${escape(item.label)}：${escape(item.title)}</strong>${item.evidence ? paragraph("观察依据：" + item.evidence) : ""}${item.suggestion ? paragraph("下次建议：" + item.suggestion) : ""}</article>`).join("")}
  <h2>下次可以怎么做</h2>${paragraph(copy.nextStep)}
  ${moments ? `<h2>建议回看的时间点</h2><ul>${moments}</ul>` : ""}
  ${review ? `<h2>你的反馈</h2>${paragraph("实际完成次数：" + (review.correction?.actualRepCount ?? "未填写"))}${paragraph("观察是否符合实际：" + (accuracy[review.feedback?.accuracy] ?? "尚未确认"))}${paragraph(review.feedback?.note || "未填写补充感受")}${(review.correction?.events ?? []).map(event => paragraph(`${(event.timestampMs / 1000).toFixed(1)} 秒：${event.kind === "missed" ? "漏计一次" : "多计一次"}`)).join("")}` : ""}
  <p class="meta">报告描述视频中可见的动作变化。原始视频不包含在此文件中。可使用浏览器的打印功能保存为 PDF。</p></main></html>`;
}
