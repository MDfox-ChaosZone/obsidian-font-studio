import { Notice, setIcon } from "obsidian";
import type FontStudio from "./main";
import { groupImportedFonts, nameWithoutExtension, runtimeFamily } from "./font-utils";
import { fontFaces, TypographySheet } from "./typography";
import type { ImportedFont } from "./types";
import { referenced } from "./preset";

function formatSize(bytes: number) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(bytes < 10240 ? 1 : 0) + " KB";
    return (bytes / 1024 ** 2).toFixed(bytes < 10 * 1024 ** 2 ? 1 : 0) + " MB";
}

export function renderLibraryRows(
    root: HTMLElement,
    studio: FontStudio,
    selected: Map<string, string>,
    redraw: () => void,
) {
    const tr = studio.tr.bind(studio),
        list = root.createDiv({ cls: "fs-library-list" });
    const registered = new Map<string, TypographySheet>();
    function preview(el: HTMLElement, font: ImportedFont) {
        const family = runtimeFamily(font.id) + "_preview";
        if (!registered.has(family)) {
            const sheet = new TypographySheet(root.ownerDocument);
            sheet.update(fontFaces(font, [], studio.url, family));
            registered.set(family, sheet);
        }
        el.style.fontFamily = family + ", var(--font-interface)";
        el.style.fontStyle = /italic/i.test(font.fontStyle)
            ? "italic"
            : /oblique/i.test(font.fontStyle)
              ? "oblique"
              : "normal";
    }
    const previews = new Map<Element, () => void>();
    const observer = new (root.win as Window & typeof globalThis).IntersectionObserver((entries) => {
        for (const entry of entries)
            if (entry.isIntersecting) {
                previews.get(entry.target)?.();
                observer.unobserve(entry.target);
            }
    });
    const groups = groupImportedFonts(studio.state.fonts);
    const save = () => {
        void studio.changed().catch(() => {});
    };
    function reorder(from: number, to: number) {
        if (from === to || to < 0 || to >= groups.length) return;
        const row = list.children[from];
        list.insertBefore(row, list.children[to + (from < to ? 1 : 0)] ?? null);
        groups.splice(to, 0, ...groups.splice(from, 1));
        const ranks = new Map(groups.flatMap((g, i) => g.fonts.map((f) => [f.id, i] as const)));
        studio.state.fonts.sort((a, b) => ranks.get(a.id)! - ranks.get(b.id)!);
        save();
        row.querySelector<HTMLButtonElement>(".fs-family-handle")?.focus({ preventScroll: true });
    }
    const width = (value: number) => {
        const pct = Math.max(32, Math.min(65, value));
        list.style.setProperty("--fs-library-split", pct + "%");
        list.querySelectorAll(".fs-family-divider").forEach((e) =>
            e.setAttribute("aria-valuenow", String(Math.round(pct))),
        );
        return pct;
    };
    let split = width(studio.state.librarySplit ?? 48);
    for (const group of groups) {
        const row = list.createEl("article", { cls: "fs-family-row" });
        const left = row.createDiv({ cls: "fs-family-left" });
        const handle = left.createEl("button", { cls: "fs-family-handle", type: "button" });
        setIcon(handle, "grip-vertical");
        handle.title = tr("拖动排序；上下方向键移动", "Drag to reorder, or use the arrow keys");
        handle.setAttr("aria-label", group.familyName + " · " + handle.title);
        let destination = -1;
        const targetAt = (x: number, y: number) =>
            root.ownerDocument.elementFromPoint(x, y)?.closest<HTMLElement>(".fs-family-row");
        function dropTarget(e: PointerEvent) {
            const target = targetAt(e.clientX, e.clientY);
            if (!target || target.parentElement !== list) return;
            destination = Array.from(list.children).indexOf(target);
            list.querySelector(".fs-drop-target")?.removeClass("fs-drop-target");
            if (target !== row) target.addClass("fs-drop-target");
        }
        handle.onpointerdown = (e) => {
            if (e.button !== 0) return;
            destination = groups.indexOf(group);
            handle.setPointerCapture(e.pointerId);
        };
        handle.onpointermove = (e) => {
            if (handle.hasPointerCapture(e.pointerId)) dropTarget(e);
        };
        handle.onpointerup = (e) => {
            if (!handle.hasPointerCapture(e.pointerId)) return;
            dropTarget(e);
            handle.releasePointerCapture(e.pointerId);
            list.querySelector(".fs-drop-target")?.removeClass("fs-drop-target");
            reorder(groups.indexOf(group), destination);
        };
        handle.onpointercancel = () => list.querySelector(".fs-drop-target")?.removeClass("fs-drop-target");
        handle.onkeydown = (e) => {
            if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                e.preventDefault();
                const from = groups.indexOf(group);
                reorder(from, from + (e.key === "ArrowUp" ? -1 : 1));
            }
        };
        const name = left.createEl("strong", { cls: "fs-family-name", text: group.familyName });
        name.title = group.familyName;
        const controls = left.createDiv({ cls: "fs-family-controls" });
        const divider = row.createDiv({ cls: "fs-family-divider" });
        divider.tabIndex = 0;
        divider.setAttr("role", "separator");
        divider.setAttr("aria-orientation", "vertical");
        divider.setAttr("aria-label", tr("调整字体库列宽", "Resize library columns"));
        divider.setAttr("aria-valuemin", "32");
        divider.setAttr("aria-valuemax", "65");
        divider.setAttr("aria-valuenow", String(Math.round(split)));
        const commitWidth = () => {
            studio.state.librarySplit = split;
            save();
        };
        let startX = 0,
            startSplit = split;
        divider.onpointerdown = (e) => {
            if (e.button !== 0) return;
            startX = e.clientX;
            startSplit = split;
            divider.setPointerCapture(e.pointerId);
        };
        divider.onpointermove = (e) => {
            if (divider.hasPointerCapture(e.pointerId))
                split = width(startSplit + ((e.clientX - startX) * 100) / row.clientWidth);
        };
        divider.onpointerup = (e) => {
            if (divider.hasPointerCapture(e.pointerId)) {
                divider.releasePointerCapture(e.pointerId);
                commitWidth();
            }
        };
        divider.onpointercancel = () => {
            split = width(startSplit);
        };
        divider.onkeydown = (e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                e.preventDefault();
                split = width(split + (e.key === "ArrowLeft" ? -2 : 2));
                commitWidth();
            }
        };
        const info = row.createDiv({ cls: "fs-family-info" });
        const remove = row.createEl("button", { cls: "fs-family-delete", type: "button" });
        setIcon(remove, "trash-2");
        function show(font: ImportedFont) {
            controls.empty();
            info.empty();
            selected.set(group.key, font.id);
            const axis = font.variationAxes?.wght;
            if (!axis || group.fonts.length > 1) {
                const wrapper = controls.createDiv({ cls: "fs-family-variant" });
                const select = wrapper.createEl("select");
                setIcon(wrapper.createSpan(), "chevron-down");
                select.setAttr("aria-label", group.familyName + " · " + tr("字体款式", "Font face"));
                for (const f of group.fonts)
                    select.createEl("option", { value: f.id, text: f.fontStyle + " · " + f.fontWeight });
                select.value = font.id;
                select.disabled = group.fonts.length === 1;
                select.onchange = () => {
                    const next = group.fonts.find((f) => f.id === select.value)!;
                    show(next);
                    preview(name, next);
                };
            }
            name.style.fontWeight = String(font.defaultWeight ?? axis?.default ?? font.fontWeight ?? 400);
            if (axis) {
                const pair = controls.createDiv({ cls: "fs-family-axis" });
                const slider = pair.createEl("input", { type: "range" }),
                    num = pair.createEl("input", { type: "number" });
                for (const el of [slider, num]) {
                    el.min = String(Math.ceil(axis.min));
                    el.max = String(Math.floor(axis.max));
                    el.step = "1";
                    el.value = name.style.fontWeight;
                    el.setAttr("aria-label", group.familyName + " · " + tr("可变字重", "Variable weight"));
                }
                const apply = (value: number) => {
                    const n = Math.round(
                        Math.max(axis.min, Math.min(axis.max, Number.isFinite(value) ? value : axis.default)),
                    );
                    name.style.fontWeight = num.value = slider.value = String(n);
                    slider.style.setProperty(
                        "--fs-axis-fill",
                        (100 * (n - axis.min)) / Math.max(1, axis.max - axis.min) + "%",
                    );
                    return n;
                };
                apply(slider.valueAsNumber);
                slider.oninput = () => apply(slider.valueAsNumber);
                for (const el of [slider, num])
                    el.onchange = () => {
                        font.defaultWeight = apply(el.valueAsNumber);
                        save();
                    };
            }
            previews.set(row, () => preview(name, font));
            observer.observe(row);
            const basename = nameWithoutExtension(font.originalName);
            info.createEl("strong", { text: basename }).title = font.originalName;
            const meta = [font.fontVersion, font.extension.toUpperCase(), formatSize(font.size)]
                .filter((v) => v && v !== "—")
                .join(" · ");
            info.createEl("small", { text: meta }).title = meta;
            const tags = info.createDiv({ cls: "fs-family-tags" });
            for (const [key, zh, en] of [
                ["chinese", "中文", "Chinese"],
                ["english", "英文", "Latin"],
                ["emoji", "表情", "Emoji"],
                ["math", "数学符号", "Math symbols"],
            ] as const) {
                if (font.coverage?.[key]) tags.createSpan({ text: tr(zh, en) });
            }
            remove.title = tr("移除字体", "Remove font") + " · " + font.originalName;
            remove.setAttr("aria-label", remove.title);
            remove.onclick = async () => {
                if (studio.state.presets.some((p) => referenced(p, studio.state.fonts).includes(font))) {
                    new Notice(
                        tr(
                            "请先从使用此字体的预设中移除它。",
                            "Remove this font from the presets that use it first.",
                        ),
                    );
                    return;
                }
                remove.disabled = true;
                try {
                    await studio.app.vault.adapter.trashLocal(studio.path(font));
                    studio.state.fonts = studio.state.fonts.filter((f) => f.id !== font.id);
                    await studio.changed();
                    redraw();
                } catch (e) {
                    studio.report(e);
                    remove.disabled = false;
                }
            };
        }
        show(
            group.fonts.find((f) => f.id === selected.get(group.key)) ??
                group.fonts.find((f) => f.fontWeight === 400) ??
                group.fonts[0],
        );
    }
    return () => {
        observer.disconnect();
        for (const sheet of registered.values()) sheet.remove();
    };
}
