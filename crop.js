"use strict";
const editor = el("editor"),
  frameBox = el("frame");
const fields = {};
let W, H, draft, drag;
for (const [side, label] of Object.entries({
  top: "Сверху",
  bottom: "Снизу",
  left: "Слева",
  right: "Справа",
})) {
  const wrap = document.createElement("label");
  wrap.textContent = label + ", px";
  const input = document.createElement("input");
  input.type = "number";
  input.min = 0;
  input.step = 1;
  fields[side] = input;
  input.oninput = () => {
    draft[side] = input.valueAsNumber;
    showFrame();
  };
  wrap.append(input);
  el("insets").append(wrap);
}
function showFrame(sync = false) {
  const { left, right, top, bottom } = draft;
  if (sync) for (const side in fields) fields[side].value = draft[side];
  const valid =
    Object.values(draft).every((v) => Number.isInteger(v) && v >= 0) &&
    left + right < W &&
    top + bottom < H;
  const h = el("realHeight").valueAsNumber * 10;
  const w = (h * (W - left - right)) / (H - top - bottom);
  const ok = valid && h >= 1 && h <= 30000 && w >= 1 && w <= 30000;
  el("applyCrop").disabled = !ok;
  el("cropError").hidden = ok;
  el("cropError").textContent = valid
    ? "Укажите высоту так, чтобы обе стороны были от 1 мм до 30 м."
    : "Проверьте отступы. Оставьте хотя бы один пиксель по каждой стороне.";
  if (valid)
    Object.assign(frameBox.style, {
      left: (left * 100) / W + "%",
      right: (right * 100) / W + "%",
      top: (top * 100) / H + "%",
      bottom: (bottom * 100) / H + "%",
    });
  return valid;
}
el("realHeight").oninput = () => showFrame();
el("crop").onclick = () => {
  W = art().naturalWidth;
  H = art().naturalHeight;
  const r = region();
  draft = {
    left: r.left,
    top: r.top,
    right: W - r.left - r.w,
    bottom: H - r.top - r.h,
  };
  el("realHeight").value = Number((height / 10).toFixed(3));
  el("original").src = art().src;
  el("photo").style.aspectRatio = W + " / " + H;
  el("photo").style.width = "min(100%, " + (W / H) * 42 + "dvh)";
  el("photo").style.maxWidth = "calc(100% - 24px)";
  editor.showModal();
  showFrame(true);
};
el("cancelCrop").onclick = () => editor.close();
el("resetCrop").onclick = () => {
  draft = { left: 0, right: 0, top: 0, bottom: 0 };
  showFrame(true);
};
el("trim").onclick = () => {
  const canvas = document.createElement("canvas");
  const k = Math.min(1, 2048 / Math.max(W, H));
  const w = (canvas.width = Math.max(1, Math.round(W * k))),
    h = (canvas.height = Math.max(1, Math.round(H * k)));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(art(), 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  let l = w,
    t = h,
    r = -1,
    b = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = 4 * (y * w + x);
      if (Math.min(data[i], data[i + 1], data[i + 2]) > 210) continue;
      l = Math.min(l, x);
      r = Math.max(r, x);
      t = Math.min(t, y);
      b = Math.max(b, y);
    }
  if (r < 0) {
    el("cropError").textContent =
      "Не удалось определить границы. Подвиньте рамку вручную.";
    el("cropError").hidden = false;
    return;
  }
  draft = {
    left: Math.floor((l * W) / w),
    right: Math.floor(((w - r - 1) * W) / w),
    top: Math.floor((t * H) / h),
    bottom: Math.floor(((h - b - 1) * H) / h),
  };
  showFrame(true);
};
for (const edge of ["n", "s", "e", "w", "ne", "nw", "se", "sw"]) {
  const handle = document.createElement("i");
  handle.dataset.edge = edge;
  handle.style.left = edge.includes("w")
    ? "0"
    : edge.includes("e")
      ? "100%"
      : "50%";
  handle.style.top = edge.includes("n")
    ? "0"
    : edge.includes("s")
      ? "100%"
      : "50%";
  handle.style.cursor = edge + "-resize";
  frameBox.append(handle);
}
frameBox.onpointerdown = (e) => {
  if (drag || !showFrame()) return;
  e.preventDefault();
  frameBox.setPointerCapture(e.pointerId);
  drag = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    start: { ...draft },
    edge: e.target.dataset.edge || "",
    bounds: el("photo").getBoundingClientRect(),
  };
};
frameBox.onlostpointercapture = () => (drag = null);
frameBox.onpointermove = (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  const { start, edge, bounds } = drag;
  const dx = Math.round(((e.clientX - drag.x) * W) / bounds.width),
    dy = Math.round(((e.clientY - drag.y) * H) / bounds.height);
  const clamp = (v, max) => Math.max(0, Math.min(v, max));
  if (!edge) {
    draft.left = clamp(start.left + dx, start.left + start.right);
    draft.right = start.left + start.right - draft.left;
    draft.top = clamp(start.top + dy, start.top + start.bottom);
    draft.bottom = start.top + start.bottom - draft.top;
  } else {
    if (edge.includes("n"))
      draft.top = clamp(start.top + dy, H - start.bottom - 1);
    if (edge.includes("s"))
      draft.bottom = clamp(start.bottom - dy, H - start.top - 1);
    if (edge.includes("w"))
      draft.left = clamp(start.left + dx, W - start.right - 1);
    if (edge.includes("e"))
      draft.right = clamp(start.right - dx, W - start.left - 1);
  }
  showFrame(true);
};
el("applyCrop").onclick = () => {
  const { left, right, top, bottom } = draft;
  crop = { left, top, w: W - left - right, h: H - top - bottom };
  height = el("realHeight").valueAsNumber * 10;
  width = (height * crop.w) / crop.h;
  press("lock", true);
  excluded.clear();
  editor.close();
  syncFields();
  update();
  setZoom(1);
};
