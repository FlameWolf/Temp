"use strict";

const $ = id => document.getElementById(id);
const iconPaths = {
	book: '<path d="M3 5c3-1 6-.5 9 1.5C15 4.5 18 4 21 5v14c-3-1-6-.5-9 1.5C9 18.5 6 18 3 19zM12 6.5v14"/>',
	moon: '<path d="M20.5 14A8.5 8.5 0 0 1 10 3.5a9 9 0 1 0 10.5 10.5z"/>',
	sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4m0-14.2-1.4 1.4M6.3 17.7l-1.4 1.4"/>',
	reset: '<path d="M3.4 9A8.5 8.5 0 1 1 4 16M3 4v5h5"/>',
	scan: '<path d="M8 3H4v4m12-4h4v4M4 16v4h4m12-4v4h-4M7 12h2l2-4 2 8 2-4h2"/>',
	waves: '<path d="M2 6c4 4 7-4 12 0s7 1 8 0M2 12c4 4 7-4 12 0s7 1 8 0M2 18c4 4 7-4 12 0s7 1 8 0"/>',
	filings: '<path d="m4 5 3 2m5-3 1 2m5 1 2-2M3 12l3 1m4-2 3 2m4 0 3-1M5 19l2-2m5 2 1-2m5 1 2 1"/>',
	move: '<path d="M12 2v20M2 12h20M9 5l3-3 3 3m-6 14 3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3"/>',
	compass: '<circle cx="12" cy="12" r="9.2"/><path d="m15.8 8.2-2 5.6-5.6 2 2-5.6z"/>',
	target: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
	settings: '<path d="M3 6h6m4 0h8M3 12h12m4 0h2M3 18h3m4 0h11"/><circle cx="11" cy="6" r="2"/><circle cx="17" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
	magnet: '<g transform="rotate(38 12 12)"><path d="M4 4h5v10a3 3 0 0 0 6 0V4h5v10a8 8 0 0 1-16 0zM4 9h5m6 0h5"/></g>',
	globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
	layers: '<path d="m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
	chevron: '<path d="m6 9 6 6 6-6"/>',
	close: '<path d="m6 6 12 12M18 6 6 18"/>'
};
function icon(name) {
	return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + iconPaths[name] + "</svg>";
}
document.querySelectorAll("[data-icon]").forEach(e => (e.innerHTML = icon(e.dataset.icon)));
const defaults = { mode: "flux", strength: 70, length: 10, direction: -90, earth: true, earthStrength: 40, density: 6, arrows: true, highlight: true, grains: 6, grainLength: 3, showCompass: true, compassSize: 52, trace: true, seed: 751 };
let s = { ...defaults },
	model,
	roots = [],
	metrics,
	colors,
	compass;
let backgroundDirty = true,
	frame = 0,
	drag = false,
	dragOffset,
	noticeTimer;
const field = $("field").getContext("2d"),
	overlay = $("probe").getContext("2d");
const themeMedia = window.matchMedia("(prefers-color-scheme: dark)");
function themePreference() {
	try {
		return localStorage.getItem("fieldwork-theme");
	} catch {
		return null;
	}
}
function applyTheme(theme) {
	document.documentElement.dataset.theme = theme;
	const action = "Switch to " + (theme === "dark" ? "light" : "dark") + " mode";
	$("theme").setAttribute("aria-label", action);
	$("theme").title = action;
	$("theme").innerHTML = '<span class="icon">' + icon(theme === "dark" ? "sun" : "moon") + "</span>";
	const styles = getComputedStyle(document.documentElement);
	colors = Object.fromEntries(["plot", "grid", "major", "axis", "flux", "flow", "earthline", "null", "quiet", "ink", "card", "strong"].map(k => [k, styles.getPropertyValue("--" + k).trim()]));
	invalidate();
}
function notify(message) {
	clearTimeout(noticeTimer);
	$("notice").textContent = message;
	$("notice").classList.add("visible");
	noticeTimer = setTimeout(() => $("notice").classList.remove("visible"), 2200);
}
function invalidate(repaint = true) {
	backgroundDirty ||= repaint;
	if (!frame) {
		frame = requestAnimationFrame(paint);
	}
}
function setModel() {
	model = new PoleField(s);
	roots = model.nullPoints();
}
function resize() {
	const w = $("plot").clientWidth,
		h = $("plot").clientHeight;
	const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
	for (const ctx of [field, overlay]) {
		const cw = Math.round(w * dpr),
			ch = Math.round(h * dpr);
		if (ctx.canvas.width !== cw || ctx.canvas.height !== ch) {
			ctx.canvas.width = cw;
			ctx.canvas.height = ch;
		}
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	}
	const rootX = Math.max(0, ...roots.map(p => Math.abs(p.x))),
		rootY = Math.max(0, ...roots.map(p => Math.abs(p.y)));
	const scale = Math.min(w / (w < 540 ? 42 : 59), h / 32, (w * 0.5 - 25) / (rootX + 1), (h * 0.5 - 27) / (rootY + 1));
	metrics = { w, h, scale, cx: w / 2, cy: h / 2, bounds: { x: w / (2 * scale) + 0.3, y: h / (2 * scale) + 0.3 } };
	if (!compass) {
		compass = defaultPosition();
	}
	clampPosition();
	invalidate();
}
function defaultPosition() {
	return { x: (metrics.w * 0.285) / metrics.scale, y: (-metrics.h * 0.218) / metrics.scale };
}
function clampPosition() {
	const { bounds, scale } = metrics;
	compass.x = Math.max(-bounds.x + 1 / scale + 0.3, Math.min(bounds.x - 1 / scale - 0.3, compass.x));
	compass.y = Math.max(-bounds.y + 1 / scale + 0.3, Math.min(bounds.y - 1 / scale - 0.3, compass.y));
}
function screenPos(x, y) {
	return [metrics.cx + x * metrics.scale, metrics.cy + y * metrics.scale];
}
function worldPos(x, y) {
	return { x: (x - metrics.cx) / metrics.scale, y: (y - metrics.cy) / metrics.scale };
}
function segment(ctx, x1, y1, x2, y2) {
	ctx.beginPath();
	ctx.moveTo(x1, y1);
	ctx.lineTo(x2, y2);
	ctx.stroke();
}
function circle(ctx, x, y, r, fill, stroke) {
	ctx.beginPath();
	ctx.arc(x, y, r, 0, Math.PI * 2);
	if (fill) {
		ctx.fillStyle = fill;
		ctx.fill();
	}
	if (stroke) {
		ctx.strokeStyle = stroke;
		ctx.stroke();
	}
}
function round(ctx, x, y, w, h, r, fill, stroke) {
	ctx.beginPath();
	ctx.roundRect(x, y, w, h, r);
	if (fill) {
		ctx.fillStyle = fill;
		ctx.fill();
	}
	if (stroke) {
		ctx.strokeStyle = stroke;
		ctx.stroke();
	}
}
function grid(ctx) {
	const { w, h, scale, cx, cy, bounds } = metrics;
	ctx.fillStyle = colors.plot;
	ctx.fillRect(0, 0, w, h);
	ctx.lineWidth = 0.7;
	for (const axis of ["x", "y"]) {
		const horizontal = axis === "y",
			max = Math.ceil(bounds[axis]);
		for (let i = -max; i <= max; i++) {
			const p = Math.round((horizontal ? cy : cx) + i * scale) + 0.5;
			ctx.strokeStyle = i === 0 ? colors.axis : i % 5 === 0 ? colors.major : colors.grid;
			if (horizontal) {
				segment(ctx, 0, p, w, p);
			} else {
				segment(ctx, p, 0, p, h);
			}
		}
	}
}
function rulers(ctx) {
	const { w, h, scale, cx, cy, bounds } = metrics;
	ctx.save();
	ctx.fillStyle = colors.plot;
	ctx.globalAlpha = 0.94;
	ctx.fillRect(0, 0, w, 15);
	ctx.fillRect(0, 0, 16, h);
	ctx.globalAlpha = 1;
	ctx.font = "9px monospace";
	ctx.fillStyle = colors.quiet;
	ctx.strokeStyle = colors.axis;
	ctx.lineWidth = 0.85;
	for (let i = -Math.ceil(bounds.x); i <= bounds.x; i++) {
		const x = cx + i * scale;
		segment(ctx, x, 0, x, i % 5 === 0 ? 6 : 3);
		if (i % 5 === 0 && x > 21 && x < w - 8) {
			ctx.textAlign = "center";
			ctx.fillText(i, x, 14);
		}
	}
	for (let i = -Math.ceil(bounds.y); i <= bounds.y; i++) {
		const y = cy + i * scale;
		segment(ctx, 0, y, i % 5 === 0 ? 6 : 3, y);
		if (i % 5 === 0 && y > 24 && y < h - 10) {
			ctx.save();
			ctx.translate(13, y);
			ctx.rotate(-Math.PI / 2);
			ctx.textAlign = "center";
			ctx.fillText(-i, 0, 0);
			ctx.restore();
		}
	}
	ctx.restore();
}
function plotPath(ctx, points) {
	if (points.length < 2) {
		return;
	}
	ctx.beginPath();
	points.forEach(([x, y], i) => {
		const p = screenPos(x, y);
		if (i === 0) {
			ctx.moveTo(...p);
		} else {
			ctx.lineTo(...p);
		}
	});
	ctx.stroke();
}
function arrow(ctx, x, y, angle, size) {
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(angle);
	ctx.beginPath();
	ctx.moveTo(size * 0.68, 0);
	ctx.lineTo(-size * 0.51, -size * 0.39);
	ctx.lineTo(-size * 0.3, 0);
	ctx.lineTo(-size * 0.51, size * 0.39);
	ctx.closePath();
	ctx.fill();
	ctx.restore();
}
function drawStream(ctx, path, source, index) {
	const { scale, w, h } = metrics;
	ctx.lineWidth = source ? 1.15 : 1.0;
	ctx.strokeStyle = colors.flux;
	ctx.globalAlpha = source ? 0.94 : 0.68;
	plotPath(ctx, path);
	if (!s.arrows || path.length < 15) {
		ctx.globalAlpha = 1;
		return;
	}
	// Space the directional marks by arc length, staggered across neighboring lines.
	let length = 0,
		next = source ? 43 + (index % 4) * 14 : 70 + (index % 5) * 25;
	ctx.fillStyle = colors.flow;
	ctx.globalAlpha = 0.94;
	for (let j = 1; j < path.length; j++) {
		const [x, y] = path[j],
			dx = x - path[j - 1][0],
			dy = y - path[j - 1][1];
		length += Math.hypot(dx, dy) * scale;
		if (length < next) {
			continue;
		}
		next += source ? 165 : 205;
		const [sx, sy] = screenPos(x, y);
		if (sx < 20 || sy < 18 || sx > w - 9 || sy > h - 9 || model.inside(x, y)) {
			continue;
		}
		if (Math.min(Math.hypot(x - model.px, y - model.py), Math.hypot(x + model.px, y + model.py)) * scale < 31) {
			continue;
		}
		arrow(ctx, sx, sy, Math.atan2(dy, dx), 6.8);
	}
	ctx.globalAlpha = 1;
}
function fluxLines(ctx) {
	const { w, h, scale, bounds } = metrics;
	const step = Math.min(2.9 / scale, 0.23),
		count = 18 + 6 * s.density;
	if (s.earth && s.highlight) {
		ctx.strokeStyle = colors.earthline;
		ctx.lineWidth = 1;
		ctx.globalAlpha = 0.65;
		ctx.setLineDash([4, 6]);
		const spacing = Math.max(47, scale * 5);
		for (let x = metrics.cx % spacing; x < w; x += spacing) {
			segment(ctx, x, 0, x, h);
		}
		ctx.setLineDash([]);
		ctx.globalAlpha = 1;
	}
	if (s.earth) {
		// Seed incoming flux on every edge that the field crosses into the viewport.
		const gap = Math.max(22, w / (9 + s.density * 1.5)),
			edges = [
				[0, h, w, h, 0, -1],
				[0, 0, 0, h, 1, 0],
				[w, 0, w, h, -1, 0],
				[0, 0, w, 0, 0, 1]
			];
		let n = 0;
		for (const [x0, y0, x1, y1, nx, ny] of edges) {
			const count = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / gap);
			for (let i = 0; i < count; i++) {
				const t = (i + 0.5) / count,
					p = worldPos(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t),
					v = model.vector(p.x, p.y);
				if (v[0] * nx + v[1] * ny < Math.hypot(...v) * 0.12) {
					continue;
				}
				const path = model.stream(p.x, p.y, 1, step, bounds);
				const [endX, endY] = path[path.length - 1];
				if (Math.hypot(endX + model.px, endY + model.py) > step * 2) {
					drawStream(ctx, path, false, n++);
				}
			}
		}
	}
	for (let i = 0; i < count; i++) {
		const a = ((i + 0.5) * 2 * Math.PI) / count;
		const x = model.px + 0.46 * Math.cos(a),
			y = model.py + 0.46 * Math.sin(a);
		const path = model.stream(x, y, 1, step, bounds);
		path.unshift([model.px, model.py]);
		drawStream(ctx, path, true, i);
		const [endX, endY] = path[path.length - 1];
		if (Math.abs(endX) > bounds.x || Math.abs(endY) > bounds.y) {
			// Central inversion maps escaping north-pole flux to incoming south-pole flux.
			const incoming = path.map(([px, py]) => [-px, -py]).reverse();
			drawStream(ctx, incoming, true, i);
		}
	}
}
function filings(ctx) {
	const { w, h } = metrics;
	let state = s.seed >>> 0;
	const random = () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state / 4294967296;
	};
	const count = Math.round(w * h * (0.006 + s.grains * 0.0034));
	ctx.strokeStyle = colors.flow;
	ctx.lineCap = "round";
	for (let i = 0; i < count; i++) {
		const x = random() * w,
			y = random() * h,
			p = worldPos(x, y),
			v = model.vector(p.x, p.y);
		const j = random(),
			angle = Math.atan2(v[1], v[0]) + (j - 0.5) * 0.1,
			len = s.grainLength * (0.55 + random() * 0.8);
		ctx.globalAlpha = 0.29 + j * 0.55;
		ctx.lineWidth = 0.65 + j * 0.6;
		const dx = (Math.cos(angle) * len) / 2,
			dy = (Math.sin(angle) * len) / 2;
		segment(ctx, x - dx, y - dy, x + dx, y + dy);
	}
	ctx.globalAlpha = 1;
	ctx.lineCap = "butt";
}
function magnet(ctx) {
	const { scale, cx, cy } = metrics,
		w = s.length * scale,
		h = w * 0.212;
	ctx.save();
	ctx.translate(cx, cy);
	ctx.rotate((s.direction * Math.PI) / 180 - Math.PI);
	ctx.shadowColor = "#21372e38";
	ctx.shadowBlur = 6;
	ctx.shadowOffsetY = 3;
	round(ctx, -w / 2, -h / 2, w, h, 4, "#d47a66");
	ctx.shadowBlur = 0;
	ctx.shadowOffsetY = 0;
	ctx.save();
	ctx.clip();
	const gradient = (top, mid, bottom) => {
		const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
		g.addColorStop(0, top);
		g.addColorStop(0.16, mid);
		g.addColorStop(0.83, mid);
		g.addColorStop(1, bottom);
		return g;
	};
	ctx.fillStyle = gradient("#e99380", "#d67563", "#ba6253");
	ctx.fillRect(-w / 2, -h / 2, w / 2, h);
	ctx.fillStyle = gradient("#91adbb", "#7799aa", "#688a99");
	ctx.fillRect(0, -h / 2, w / 2, h);
	ctx.fillStyle = "#fff9";
	ctx.fillRect(-0.7, -h / 2, 1.4, h);
	ctx.lineWidth = 1;
	ctx.strokeStyle = "#ffffff70";
	segment(ctx, -w / 2 + 3, -h / 2 + 2, w / 2 - 3, -h / 2 + 2);
	ctx.restore();
	ctx.lineWidth = 1;
	round(ctx, -w / 2, -h / 2, w, h, 4, null, "#394c4366");
	for (const [letter, offset] of [
		["N", -0.35],
		["S", 0.35]
	]) {
		ctx.save();
		ctx.translate(w * offset, 0);
		ctx.rotate(Math.PI - (s.direction * Math.PI) / 180);
		ctx.font = "bold " + Math.min(22, Math.max(13, h * 0.52)) + "px Arial";
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillStyle = "#fff";
		ctx.fillText(letter, 0, 1);
		ctx.restore();
	}
	ctx.restore();
}
function nullMarkers(ctx) {
	ctx.save();
	ctx.font = "11px monospace";
	ctx.textBaseline = "middle";
	ctx.lineWidth = 1.4;
	for (const p of roots) {
		const [x, y] = screenPos(p.x, p.y);
		circle(ctx, x, y, 6, colors.plot, colors.null);
		circle(ctx, x, y, 1.9, colors.null);
		const left = x > metrics.w - 83,
			lx = left ? x - 76 : x + 11;
		ctx.lineWidth = 0.8;
		round(ctx, lx, y - 9.5, 65, 19, 3.5, colors.plot, colors.axis);
		ctx.fillStyle = colors.null;
		ctx.fillText("Null point", lx + 4.5, y + 0.3);
	}
	ctx.restore();
}
function mapFurniture(ctx) {
	const { w, h, scale } = metrics;
	ctx.save();
	const x = w - 24,
		y = 29;
	ctx.strokeStyle = colors.quiet;
	ctx.fillStyle = colors.quiet;
	ctx.lineWidth = 1.2;
	segment(ctx, x, y + 6, x, y + 27);
	ctx.beginPath();
	ctx.moveTo(x, y + 6);
	ctx.lineTo(x - 3.3, y + 15);
	ctx.lineTo(x + 3.3, y + 15);
	ctx.closePath();
	ctx.fill();
	ctx.textAlign = "center";
	ctx.font = "bold 10px monospace";
	ctx.fillText("N", x, y + 1);
	const cm = 5,
		bar = scale * cm,
		bx = 26,
		by = h - 17;
	ctx.save();
	ctx.globalAlpha = 0.9;
	round(ctx, bx - 5, by - 19, bar + 10, 24, 3, colors.plot);
	ctx.restore();
	ctx.font = "10px monospace";
	ctx.textAlign = "center";
	ctx.fillText("5 cm", bx + bar / 2, by - 6);
	segment(ctx, bx, by, bx + bar, by);
	segment(ctx, bx, by - 4, bx, by);
	segment(ctx, bx + bar, by - 4, bx + bar, by);
	ctx.restore();
}
function drawCompass(ctx, x, y, diameter, angle, atNull) {
	const r = diameter / 2;
	ctx.save();
	ctx.translate(x, y);
	ctx.scale(r / 42, r / 42);
	ctx.shadowColor = "#192c2642";
	ctx.shadowOffsetY = 2;
	ctx.shadowBlur = 5;
	ctx.lineWidth = 1.4;
	circle(ctx, 0, 0, 40.5, "#b8b9a8", "#526153");
	ctx.shadowBlur = 0;
	ctx.shadowOffsetY = 0;
	circle(ctx, 0, 0, 38.4, "#ecebdc", "#fcfcf0");
	circle(ctx, 0, 0, 36.9, "#faf9ef", "#7c8271");
	for (let i = 0; i < 72; i++) {
		const a = (i * Math.PI) / 36;
		ctx.lineWidth = i % 6 === 0 ? 1.3 : 0.7;
		ctx.strokeStyle = i % 6 === 0 ? "#455046" : "#899184";
		const inner = i % 6 === 0 ? 30.6 : 33.7;
		segment(ctx, Math.cos(a) * inner, Math.sin(a) * inner, Math.cos(a) * 35.5, Math.sin(a) * 35.5);
	}
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.font = "bold 9px Arial";
	for (const [letter, px, py] of [
		["N", 0, -24],
		["S", 0, 25],
		["E", 25, 0],
		["W", -25, 0]
	]) {
		ctx.fillStyle = letter === "N" ? "#a55144" : "#4f584f";
		ctx.fillText(letter, px, py);
	}
	ctx.strokeStyle = "#c0c2ae";
	ctx.lineWidth = 0.7;
	segment(ctx, -18, 0, 18, 0);
	segment(ctx, 0, -18, 0, 18);
	if (atNull) {
		circle(ctx, 0, 0, 8, null, "#aa8541");
		circle(ctx, 0, 0, 2.5, "#aa8541");
	} else {
		ctx.rotate(angle);
		const tri = (a, b, c, fill) => {
			ctx.beginPath();
			ctx.moveTo(...a);
			ctx.lineTo(...b);
			ctx.lineTo(...c);
			ctx.closePath();
			ctx.fillStyle = fill;
			ctx.fill();
		};
		tri([31, 0], [0, -5], [0, 0], "#cd6c59");
		tri([31, 0], [0, 0], [0, 5], "#a34f40");
		tri([-30, 0], [0, -5], [0, 0], "#46534c");
		tri([-30, 0], [0, 0], [0, 5], "#6d7c70");
		circle(ctx, 0, 0, 3.2, "#e7e4d2", "#5b6154");
		circle(ctx, 0, 0, 1.1, "#6b7165");
	}
	ctx.restore();
}
function readProbe() {
	const [u, v] = model.vector(compass.x, compass.y);
	const mag = Math.hypot(u, v + model.earth),
		sum = Math.hypot(u, v);
	const isNull = model.earth > 0 && sum < 0.02;
	const magnetWins = mag >= model.earth;
	return { sum, isNull, angle: magnetWins ? Math.atan2(v + model.earth, u) : -Math.PI / 2, source: isNull ? "Null point" : magnetWins ? "Bar magnet" : "Earth" };
}
function paint() {
	frame = 0;
	if (!metrics || !model) {
		return;
	}
	const { w, h, scale, bounds } = metrics;
	if (backgroundDirty) {
		grid(field);
		if (s.mode === "flux") {
			fluxLines(field);
		} else {
			filings(field);
		}
		magnet(field);
		rulers(field);
		mapFurniture(field);
		if (s.mode === "flux") {
			nullMarkers(field);
		}
		backgroundDirty = false;
	}
	overlay.clearRect(0, 0, w, h);
	const reading = readProbe();
	if (s.showCompass) {
		if (s.trace && !reading.isNull) {
			overlay.save();
			overlay.strokeStyle = colors.strong;
			overlay.lineWidth = 2.7;
			for (const sign of [-1, 1]) {
				plotPath(overlay, model.stream(compass.x, compass.y, sign, Math.min(0.2, 2.2 / scale), bounds));
			}
			overlay.restore();
			magnet(overlay);
			if (s.mode === "flux") {
				nullMarkers(overlay);
			}
		}
		drawCompass(overlay, ...screenPos(compass.x, compass.y), s.compassSize, reading.angle, reading.isNull);
	}
	const fmt = v => (Math.abs(v) < 0.05 ? "0.0" : v.toFixed(1).replace("-", "\u2212"));
	$("position").textContent = s.showCompass ? "(" + fmt(compass.x) + ", " + fmt(-compass.y) + ")" : "\u2014";
	$("total").textContent = s.showCompass ? reading.sum.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " \u00B5T" : "\u2014";
	$("dominant").textContent = s.showCompass ? reading.source : "\u2014";
}
const numericIds = ["strength", "length", "earthStrength", "density", "grains", "grainLength", "compassSize"];
const switchIds = ["earth", "arrows", "highlight", "showCompass", "trace"];
function syncUI() {
	for (const id of numericIds) {
		const input = $(id);
		input.value = s[id];
		input.style.setProperty("--pct", ((s[id] - Number(input.min)) / (Number(input.max) - Number(input.min))) * 100 + "%");
		const unit = { strength: "%", length: " cm", earthStrength: " \u00B5T", density: " / 10", grains: " / 10", grainLength: " px", compassSize: " px" }[id];
		$(id + "Val").textContent = s[id] + unit;
	}
	for (const id of switchIds) {
		$(id).checked = s[id];
	}
	$("direction").value = s.direction;
	const flux = s.mode === "flux";
	$("flux").setAttribute("aria-pressed", flux);
	$("filings").setAttribute("aria-pressed", !flux);
	$("fluxControls").hidden = !flux;
	$("filingControls").hidden = flux;
	$("earthStrength").disabled = !s.earth;
	$("highlight").disabled = !s.earth;
	$("earthLegend").hidden = !(s.earth && s.highlight && flux);
	$("nullLegend").hidden = !(s.earth && flux);
	$("fieldLegend").lastElementChild.textContent = flux ? (s.earth ? "Resultant field" : "Magnet field") : "Iron filings";
	$("fieldLegend").firstElementChild.classList.toggle("filings-key", !flux);
	$("trace").disabled = !s.showCompass;
	$("compassSize").disabled = !s.showCompass;
	$("plotHint").hidden = !s.showCompass;
	$("jump").disabled = !roots.length;
	$("jump").title = roots.length ? "Move the compass to the closest null point" : "Enable Earth's field to locate a null point";
}
function updateSetting(key, value) {
	s[key] = value;
	if (["strength", "length", "earth", "earthStrength", "direction"].includes(key)) {
		setModel();
		resize();
	}
	syncUI();
	invalidate(!["showCompass", "trace", "compassSize"].includes(key));
}
for (const id of numericIds) {
	$(id).addEventListener("input", () => updateSetting(id, Number($(id).value)));
}
for (const id of switchIds) {
	$(id).addEventListener("change", () => updateSetting(id, $(id).checked));
}
$("direction").addEventListener("change", () => updateSetting("direction", Number($("direction").value)));
for (const mode of ["flux", "filings"]) {
	$(mode).addEventListener("click", () => updateSetting("mode", mode));
}
$("sprinkle").addEventListener("click", () => {
	s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0;
	invalidate();
	notify("Fresh filings sprinkled");
});
$("jump").addEventListener("click", () => {
	if (!roots.length) {
		return;
	}
	compass = { ...roots.reduce((a, b) => (Math.hypot(b.x - compass.x, b.y - compass.y) < Math.hypot(a.x - compass.x, a.y - compass.y) ? b : a)) };
	s.showCompass = true;
	syncUI();
	invalidate(false);
	notify("Compass at a magnetic null point");
});
function snapToRoot(p) {
	const near = roots.find(r => Math.hypot(r.x - p.x, r.y - p.y) * metrics.scale < 5);
	return near ? { ...near } : p;
}
function eventPoint(e) {
	const r = $("probe").getBoundingClientRect();
	return worldPos(e.clientX - r.left, e.clientY - r.top);
}
const plot = $("plot");
plot.addEventListener("pointerdown", e => {
	if (!s.showCompass || e.button !== 0 || !e.isPrimary) {
		return;
	}
	const p = eventPoint(e),
		onDial = Math.hypot(p.x - compass.x, p.y - compass.y) * metrics.scale < s.compassSize / 2;
	dragOffset = onDial ? { x: compass.x - p.x, y: compass.y - p.y } : { x: 0, y: 0 };
	if (!onDial) {
		compass = snapToRoot(p);
	}
	drag = true;
	plot.style.cursor = "grabbing";
	plot.setPointerCapture(e.pointerId);
	plot.focus({ preventScroll: true });
	invalidate(false);
});
plot.addEventListener("pointermove", e => {
	if (!s.showCompass || !e.isPrimary) {
		return;
	}
	const p = eventPoint(e);
	if (!drag) {
		plot.style.cursor = Math.hypot(p.x - compass.x, p.y - compass.y) * metrics.scale < s.compassSize / 2 ? "grab" : "crosshair";
		return;
	}
	compass = snapToRoot({ x: p.x + dragOffset.x, y: p.y + dragOffset.y });
	clampPosition();
	invalidate(false);
});
plot.addEventListener("lostpointercapture", () => {
	drag = false;
	plot.style.cursor = "crosshair";
});
plot.addEventListener("keydown", e => {
	const delta = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
	if (!delta || !s.showCompass) {
		return;
	}
	e.preventDefault();
	const step = e.shiftKey ? 1 : 0.1;
	compass.x += delta[0] * step;
	compass.y += delta[1] * step;
	clampPosition();
	invalidate(false);
});
$("theme").addEventListener("click", () => {
	const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
	try {
		localStorage.setItem("fieldwork-theme", theme);
	} catch {}
	applyTheme(theme);
});
themeMedia.addEventListener("change", e => {
	if (!themePreference()) {
		applyTheme(e.matches ? "dark" : "light");
	}
});
$("reset").addEventListener("click", () => {
	s = { ...defaults };
	compass = null;
	setModel();
	resize();
	syncUI();
	try {
		localStorage.removeItem("fieldwork-theme");
	} catch {}
	applyTheme(themeMedia.matches ? "dark" : "light");
	notify("Default settings restored");
});
$("guideOpen").addEventListener("click", () => $("guide").showModal());
$("closeGuide").addEventListener("click", () => $("guide").close());
$("guide").addEventListener("click", e => {
	const r = e.currentTarget.getBoundingClientRect();
	if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
		e.currentTarget.close();
	}
});
setModel();
applyTheme(themePreference() || (themeMedia.matches ? "dark" : "light"));
resize();
syncUI();
new ResizeObserver(resize).observe(plot);