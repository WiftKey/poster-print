"use strict";
const el = (id) => document.getElementById(id);
const viewport = el("viewport"),
  board = el("board");
const pressed = (id) => el(id).getAttribute("aria-pressed") === "true";
const press = (id, state) => el(id).setAttribute("aria-pressed", String(state));
const art = () => el("art");
let crop = null;
function region() {
  return (
    crop ?? { left: 0, top: 0, w: art().naturalWidth, h: art().naturalHeight }
  );
}
const excluded = new Set();
let gridShape = "";
function updateSelection() {
  const count = plan.count - excluded.size;
  const word = { one: "лист", few: "листа", many: "листов" }[
    plural.select(count)
  ];
  el("total").textContent = count + " " + word + " А4";
  el("save").disabled = !count || saving || loading || !art().naturalWidth;
  el("restore").hidden = !excluded.size;
  el("hint").textContent = !count
    ? "Выберите хотя бы один лист для печати."
    : excluded.size
      ? "В PDF попадёт " +
        count +
        " из " +
        plan.count +
        ". Штриховка — пропуск."
      : pressed("grid")
        ? "Нажмите на лист, чтобы исключить его из PDF."
        : "Включите сетку для выбора листов.";
}
el("restore").onclick = () => {
  excluded.clear();
  update();
};
function setCellState(cell, index) {
  const included = !excluded.has(index);
  cell.setAttribute("aria-pressed", String(included));
  cell.title = (included ? "Исключить лист " : "Вернуть лист ") + (index + 1);
}
let unit = 10,
  width = 540,
  height = 810,
  zoom = 1,
  plan,
  loading = true,
  saving = false;
let uploadURL = "",
  ticket = 0,
  timer;
const plural = new Intl.PluralRules("ru");
const fmt = (v) =>
  v.toLocaleString("ru-RU", { maximumFractionDigits: unit === 10 ? 2 : 4 });
const dimension = (v) => fmt(v / unit) + (unit === 10 ? " см" : " м");
function toast(message) {
  clearTimeout(timer);
  el("toast").textContent = message;
  el("toast").hidden = false;
  timer = setTimeout(() => (el("toast").hidden = true), 5000);
}
function syncFields(except) {
  for (const [id, v] of [
    ["width", width],
    ["height", height],
  ]) {
    if (id !== except)
      el(id).value = Number((v / unit).toFixed(unit === 10 ? 3 : 5));
  }
}
function setUnits(value) {
  unit = value;
  press("cm", unit === 10);
  press("m", unit === 1000);
  syncFields();
  update();
}
el("m").onclick = () => setUnits(1000);
el("cm").onclick = () => setUnits(10);
function resizePoster(id) {
  const value = el(id).valueAsNumber * unit;
  const ratio = region().w / region().h || 2 / 3;
  if (id === "width") width = value;
  else height = value;
  if (pressed("lock") && ratio && value > 0) {
    if (id === "width") height = value / ratio;
    else width = value * ratio;
    syncFields(id);
  }
  update();
}
for (const id of ["width", "height"]) el(id).oninput = () => resizePoster(id);
el("lock").onclick = () => {
  press("lock", !pressed("lock"));
  if (pressed("lock")) resizePoster("width");
  else update();
};
for (const id of ["portrait", "landscape"])
  el(id).onclick = () => {
    press("portrait", id === "portrait");
    press("landscape", id === "landscape");
    update();
  };
for (const id of ["margin", "overlap", "marks", "numbers"])
  el(id).oninput = update;
function update() {
  el("crop").disabled = loading || saving || !art().naturalWidth;
  const margin = el("margin").valueAsNumber,
    overlap = el("overlap").valueAsNumber;
  const marks = el("marks").checked,
    numbers = el("numbers").checked;
  let reason = "";
  if (!(width >= 1 && height >= 1 && width <= 30000 && height <= 30000))
    reason = "Укажите обе стороны от 1 мм до 30 м.";
  else if (!(margin >= 0 && margin <= 40))
    reason = "Укажите поля от 0 до 40 мм.";
  else if (!(overlap >= 0 && overlap <= 50))
    reason = "Укажите нахлёст от 0 до 50 мм.";
  const next = layoutPoster(
    width,
    height,
    pressed("landscape"),
    margin,
    overlap,
  );
  if (!reason && next.count > 1000)
    reason = "Получается более 1 000 листов. Уменьшите размер плаката.";
  if (!reason && numbers && next.y.padding < 3.5)
    reason = "Для номеров увеличьте поля до 4 мм или отключите нумерацию.";
  if (!reason && marks && Math.min(next.x.padding, next.y.padding) < 1)
    reason = "Для меток нужен отступ хотя бы 1 мм.";
  el("error").hidden = !reason;
  el("error").textContent = reason;
  el("save").disabled = !!reason || saving || loading || !art().naturalWidth;
  el("distortion").hidden =
    !!reason ||
    pressed("lock") ||
    Math.abs(width / height / (region().w / region().h) - 1) < 0.001;
  plan = null;
  el("hint").parentElement.hidden = !!reason;
  if (reason) {
    el("total").textContent = "—";
    el("matrix").textContent = "";
    board.hidden = true;
    return;
  }
  board.hidden = false;
  plan = { ...next, marks, numbers };
  const { x, y } = plan;
  const shape = x.count + "x" + y.count;
  if (gridShape !== shape) excluded.clear();
  gridShape = shape;
  el("matrix").textContent = x.count + " × " + y.count;
  el("matrix").title = "Столбцы × ряды";
  el("horizontal").textContent = dimension(width);
  el("vertical").textContent = dimension(height);
  el("details").textContent = art().naturalWidth
    ? region().w +
      " × " +
      region().h +
      " px · " +
      Math.round(25.4 * Math.min(region().w / width, region().h / height)) +
      " PPI"
    : "Загрузка…";
  render();
}
function render() {
  if (!plan) return;
  const area = region();
  if (area.w && area.h)
    Object.assign(art().style, {
      width: (100 * art().naturalWidth) / area.w + "%",
      height: (100 * art().naturalHeight) / area.h + "%",
      left: (-100 * area.left) / area.w + "%",
      top: (-100 * area.top) / area.h + "%",
    });
  updateSelection();
  const { x, y, overlap } = plan;
  const vw = viewport.clientWidth,
    vh = viewport.clientHeight;
  const scale = Math.min((vw - 82) / width, (vh - 82) / height) * zoom;
  const w = width * scale,
    h = height * scale;
  Object.assign(board.style, {
    width: w + "px",
    height: h + "px",
    left: Math.max(49, (vw - w) / 2 + 7) + "px",
    top: Math.max(46, (vh - h) / 2 + 6) + "px",
  });
  el("vertical").style.width = h + "px";
  const cells = el("cells");
  cells.style.setProperty("--strip", overlap * scale + "px");
  cells.hidden = !pressed("grid");
  cells.replaceChildren();
  if (cells.hidden) return;
  // The visible seam is at the midpoint of each shared strip.
  function tracks(axis) {
    if (axis.count === 1) return "1fr";
    return Array.from(
      { length: axis.count },
      (_, i) =>
        axis.step + (i === 0 || i === axis.count - 1 ? overlap / 2 : 0) + "fr",
    ).join(" ");
  }
  cells.style.gridTemplateColumns = tracks(x);
  cells.style.gridTemplateRows = tracks(y);
  const rowCells = document.createDocumentFragment();
  for (let i = 0; i < plan.count; i++) {
    const cell = document.createElement("button");
    cell.setAttribute("aria-label", "Лист " + (i + 1));
    setCellState(cell, i);
    cell.onclick = () => {
      if (excluded.has(i)) excluded.delete(i);
      else excluded.add(i);
      setCellState(cell, i);
      updateSelection();
    };
    cell.className =
      "cell" + (i % x.count ? " left" : "") + (i >= x.count ? " top" : "");
    if (plan.numbers && w / x.count > 44 && h / y.count > 34) {
      const number = document.createElement("span");
      number.textContent = i + 1;
      cell.append(number);
    }
    rowCells.append(cell);
  }
  cells.append(rowCells);
}
new ResizeObserver(render).observe(viewport);
function setZoom(value) {
  zoom = Math.min(4, Math.max(0.5, value));
  el("zoom").textContent = Math.round(zoom * 100) + "%";
  el("minus").disabled = zoom <= 0.5;
  el("plus").disabled = zoom >= 4;
  render();
  viewport.scrollLeft = (viewport.scrollWidth - viewport.clientWidth) / 2;
  viewport.scrollTop = (viewport.scrollHeight - viewport.clientHeight) / 2;
}
el("grid").onclick = () => {
  press("grid", !pressed("grid"));
  render();
};
el("minus").onclick = () => setZoom(zoom - 0.25);
el("plus").onclick = () => setZoom(zoom + 0.25);
el("zoom").onclick = () => setZoom(1);
el("expand").onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.querySelector(".preview").requestFullscreen();
  } catch {
    toast("Браузер не поддерживает полноэкранный режим.");
  }
};
el("help").onclick = () => el("guide").showModal();
el("close").onclick = () => el("guide").close();
el("upload").onclick = el("replace").onclick = () => el("file").click();
el("file").onchange = (e) => {
  openImage(e.target.files[0]);
  e.target.value = "";
};
async function openImage(file) {
  if (!file || saving || el("editor").open) return;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    return toast("Выберите изображение JPG, PNG или WebP.");
  const current = ++ticket;
  const url = URL.createObjectURL(file);
  loading = true;
  update();
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (current !== ticket) return;
    img.id = "art";
    img.alt = "Предпросмотр плаката";
    img.draggable = false;
    art().replaceWith(img);
    crop = null;
    excluded.clear();
    if (uploadURL) URL.revokeObjectURL(uploadURL);
    uploadURL = url;
    el("thumb").src = url;
    el("name").textContent = file.name;
    if (!Number.isFinite(width) || width <= 0) width = 540;
    if (pressed("lock")) {
      height = (width * img.naturalHeight) / img.naturalWidth;
      if (height > 30000) {
        width *= 30000 / height;
        height = 30000;
      }
    }
    syncFields();
    setZoom(1);
  } catch {
    if (current === ticket)
      toast(
        "Не удалось открыть изображение. Проверьте файл и попробуйте ещё раз.",
      );
  } finally {
    if (uploadURL !== url) URL.revokeObjectURL(url);
    if (current === ticket) {
      loading = false;
      update();
    }
  }
}
window.addEventListener("dragover", (e) => {
  e.preventDefault();
  if (e.dataTransfer.types.includes("Files")) el("drop").hidden = false;
});
window.addEventListener("dragleave", (e) => {
  if (!e.relatedTarget) el("drop").hidden = true;
});
window.addEventListener("drop", (e) => {
  e.preventDefault();
  el("drop").hidden = true;
  openImage(e.dataTransfer.files[0]);
});
window.addEventListener("paste", (e) => {
  if (e.clipboardData.files.length) openImage(e.clipboardData.files[0]);
});
el("save").onclick = async () => {
  if (!plan || loading || saving) return;
  const selected = Array.from({ length: plan.count }, (_, i) => i).filter(
    (i) => !excluded.has(i),
  );
  if (!selected.length) return;
  const snapshot = { ...plan, selected, area: region() };
  el("crop").disabled = true;
  const save = el("save"),
    original = save.innerHTML;
  saving = true;
  save.disabled = true;
  try {
    const pdf = await makePDF(art(), snapshot, (done, total) => {
      save.textContent =
        total > 1
          ? "Подготовка PDF " + (done + 1) + " / " + total
          : "Подготовка PDF…";
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(pdf);
    link.download =
      el("name").textContent.replace(/\.[^.]+$/, "") +
      "-A4-" +
      snapshot.selected.length +
      ".pdf";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  } catch (error) {
    console.error(error);
    toast(
      "Не удалось собрать PDF. Попробуйте открыть изображение меньшего разрешения.",
    );
  } finally {
    saving = false;
    save.innerHTML = original;
    update();
  }
};
update();
art()
  .decode()
  .catch(() => {
    if (!ticket) toast("Загрузите своё изображение, чтобы начать.");
  })
  .finally(() => {
    if (!ticket) {
      loading = false;
      update();
    }
  });
