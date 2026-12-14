"use strict";

function seededRandom(seed) {
	return () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let v = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v;
		return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
	};
}

function strokePath(context, points) {
	context.beginPath();
	context.moveTo(points[0].x, points[0].y);
	for (let i = 1; i < points.length; i++) {
		context.lineTo(points[i].x, points[i].y);
	}
	context.stroke();
}

function distanceToPath(x, y, path) {
	let closest = Infinity;
	for (let i = 1; i < path.length; i++) {
		const a = path[i - 1],
			b = path[i];
		const dx = b.x - a.x,
			dy = b.y - a.y;
		const lengthSquared = dx * dx + dy * dy;
		const t = lengthSquared ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / lengthSquared)) : 0;
		const d = (x - a.x - t * dx) ** 2 + (y - a.y - t * dy) ** 2;
		closest = Math.min(closest, d);
	}
	return closest;
}

class FieldView {
	constructor(state, onMove) {
		this.state = state;
		this.onMove = onMove;
		this.plane = document.getElementById("field-plane");
		this.canvas = document.getElementById("field-layer");
		this.probeCanvas = document.getElementById("probe-layer");
		this.base = this.canvas.getContext("2d", { alpha: false });
		this.overlay = this.probeCanvas.getContext("2d");
		this.w = 0;
		this.h = 0;
		this.scale = 1;
		this.frame = 0;
		this.grid = null;
		this.drag = null;
		this.baseDirty = true;
		this.refreshPhysics();
		this.bindPointer();
		this.observer = new ResizeObserver(() => this.resize());
		this.observer.observe(this.plane);
		window.addEventListener("resize", () => this.resize());
	}

	refreshPhysics() {
		this.field = new MagneticField(this.state);
		this.nulls = this.field.nullPoints();
		this.resize(true);
	}

	resize(force = false) {
		const w = this.plane.clientWidth,
			h = this.plane.clientHeight;
		const dpr = Math.min(window.devicePixelRatio || 1, 3);
		if (!w || !h || (!force && w === this.w && h === this.h && dpr === this.dpr)) {
			return;
		}
		this.w = w;
		this.h = h;
		this.dpr = dpr;
		for (const canvas of [this.canvas, this.probeCanvas]) {
			const width = Math.round(w * dpr),
				height = Math.round(h * dpr);
			if (canvas.width !== width) {
				canvas.width = width;
			}
			if (canvas.height !== height) {
				canvas.height = height;
			}
		}
		this.base.setTransform(dpr, 0, 0, dpr, 0, 0);
		this.overlay.setTransform(dpr, 0, 0, dpr, 0, 0);
		this.fit();
		this.grid = null;
		this.request(true);
	}

	fit() {
		let scale = Math.min(this.w / (this.w < 520 ? 42 : 50), this.h / 29.5);
		for (const point of this.nulls) {
			const margin = 20;
			if (point.x) {
				scale = Math.min(scale, (this.w / 2 - margin) / Math.abs(point.x));
			}
			if (point.y) {
				scale = Math.min(scale, (this.h / 2 - margin) / Math.abs(point.y));
			}
		}
		// Retain the measured location as the viewport or the field parameters change.
		const p = this.state.position;
		if (p.x) {
			scale = Math.min(scale, Math.max(1, this.w / 2 - 1) / Math.abs(p.x));
		}
		if (p.y) {
			scale = Math.min(scale, Math.max(1, this.h / 2 - 1) / Math.abs(p.y));
		}
		this.scale = Math.max(0.2, scale);
		const ruler = this.scale * 5 < 30 ? 10 : 5;
		document.getElementById("scale-bar").style.width = ruler * this.scale + "px";
		document.getElementById("scale-label").textContent = ruler + " cm";
	}

	request(base = false) {
		if (base) {
			this.baseDirty = true;
		}
		if (this.frame) {
			return;
		}
		this.frame = requestAnimationFrame(() => {
			this.frame = 0;
			if (this.baseDirty) {
				this.drawBase();
				this.baseDirty = false;
			}
			this.drawOverlay();
		});
	}

	xToScreen(x) {
		return this.w / 2 + x * this.scale;
	}
	yToScreen(y) {
		return this.h / 2 - y * this.scale;
	}
	atPixel(x, y) {
		return { x: (x - this.w / 2) / this.scale, y: (this.h / 2 - y) / this.scale };
	}
	compassRadius() {
		return (this.state.compassSize * Math.max(this.scale, 8.2)) / 2;
	}
	getGrid() {
		return this.grid || (this.grid = new StreamGrid(this.field, this));
	}

	drawBase() {
		const ctx = this.base;
		const dark = document.documentElement.dataset.theme === "dark";
		const background = ctx.createRadialGradient(this.w * 0.45, this.h * 0.45, 1, this.w * 0.5, this.h * 0.5, Math.max(this.w * 0.68, this.h * 0.86));
		background.addColorStop(0, dark ? "#1a2c48" : "#1c3151");
		background.addColorStop(0.6, dark ? "#101d32" : "#14243c");
		background.addColorStop(1, dark ? "#0a1424" : "#0e1a2e");
		ctx.fillStyle = background;
		ctx.fillRect(0, 0, this.w, this.h);
		this.drawGrid(ctx);
		if (this.state.mode === "flux") {
			if (this.state.earthOverlay && this.field.earth) {
				this.drawEarth(ctx);
			}
			this.drawFlux(ctx);
		} else {
			this.drawFilings(ctx);
		}
	}

	drawGrid(ctx) {
		const unit = this.scale * (this.scale < 7 ? 2 : 1);
		const cx = this.w / 2,
			cy = this.h / 2;
		const xCount = Math.ceil(cx / unit),
			yCount = Math.ceil(cy / unit);
		ctx.fillStyle = "rgba(172,195,230,.21)";
		for (let i = -xCount; i <= xCount; i++) {
			for (let j = -yCount; j <= yCount; j++) {
				ctx.fillRect(cx + i * unit - 0.55, cy + j * unit - 0.55, 1.1, 1.1);
			}
		}
		ctx.beginPath();
		for (let i = -xCount; i <= xCount; i++) {
			if (i % 5 === 0) {
				ctx.moveTo(cx + i * unit, 0);
				ctx.lineTo(cx + i * unit, this.h);
			}
		}
		for (let j = -yCount; j <= yCount; j++) {
			if (j % 5 === 0) {
				ctx.moveTo(0, cy + j * unit);
				ctx.lineTo(this.w, cy + j * unit);
			}
		}
		ctx.strokeStyle = "rgba(124,155,203,.11)";
		ctx.lineWidth = 0.75;
		ctx.stroke();
	}

	drawEarth(ctx) {
		const spacing = Math.max(35, 4.5 * this.scale);
		const first = ((this.w / 2 + spacing * 0.42) % spacing) - spacing;
		ctx.save();
		ctx.strokeStyle = "rgba(89,198,188,.52)";
		ctx.lineWidth = 0.9;
		ctx.setLineDash([3.5, 6]);
		ctx.beginPath();
		for (let x = first; x <= this.w; x += spacing) {
			ctx.moveTo(x, 0);
			ctx.lineTo(x, this.h);
		}
		ctx.stroke();
		ctx.setLineDash([]);
		if (this.state.arrows) {
			ctx.strokeStyle = "rgba(99,217,200,.7)";
			ctx.lineWidth = 1;
			ctx.beginPath();
			for (let col = 0, x = first; x <= this.w; x += spacing, col++) {
				for (let y = 41 + (col % 3) * 39; y < this.h; y += 155) {
					ctx.moveTo(x - 2.4, y + 3);
					ctx.lineTo(x, y - 2);
					ctx.lineTo(x + 2.4, y + 3);
				}
			}
			ctx.stroke();
		}
		ctx.restore();
	}

	drawFlux(ctx) {
		const grid = this.getGrid();
		const step = (2 * this.field.magnetStream(0, this.field.h)) / this.state.lineDensity;
		const hue = ctx.createRadialGradient(this.w / 2, this.h / 2, this.field.a * this.scale * 0.3, this.w / 2, this.h / 2, Math.max(this.w * 0.59, this.h * 0.8));
		hue.addColorStop(0, "#b3c3ff");
		hue.addColorStop(0.35, "#96b2ff");
		hue.addColorStop(1, "#7195ce");
		ctx.save();
		ctx.strokeStyle = hue;
		ctx.lineWidth = 1.22;
		ctx.lineJoin = "round";
		ctx.lineCap = "round";
		const arrowPositions = [];
		const occupied = new Set();
		const start = Math.ceil(grid.min / step),
			end = Math.floor(grid.max / step);
		for (let n = start; n <= end; n++) {
			for (const path of grid.contours(n * step)) {
				strokePath(ctx, path);
				if (this.state.arrows) {
					this.sampleArrows(path, n, occupied, arrowPositions);
				}
			}
		}
		if (arrowPositions.length) {
			ctx.fillStyle = "#b3c7ff";
			ctx.beginPath();
			for (const [x, y, dx, dy] of arrowPositions) {
				const length = 4.25,
					wing = 2.4;
				ctx.moveTo(x + dx * length, y + dy * length);
				ctx.lineTo(x - dx * length - dy * wing, y - dy * length + dx * wing);
				ctx.lineTo(x - dx * length * 0.5, y - dy * length * 0.5);
				ctx.lineTo(x - dx * length + dy * wing, y - dy * length - dx * wing);
				ctx.closePath();
			}
			ctx.fill();
		}
		ctx.restore();
	}

	sampleArrows(path, level, occupied, positions) {
		let untilNext = 43 + ((Math.abs(level) * 37) % 85);
		for (let i = 1; i < path.length; i++) {
			const a = path[i - 1],
				b = path[i];
			const ds = Math.hypot(b.x - a.x, b.y - a.y);
			untilNext -= ds;
			if (untilNext > 0 || !ds) {
				continue;
			}
			const t = Math.max(0, 1 + untilNext / ds);
			const x = a.x + t * (b.x - a.x),
				y = a.y + t * (b.y - a.y);
			untilNext += 143;
			if (x < 10 || y < 9 || x > this.w - 10 || y > this.h - 9) {
				continue;
			}
			const p = this.atPixel(x, y);
			if (this.field.contains(p.x, p.y, 0.55)) {
				continue;
			}
			const key = Math.floor(x / 19) + "," + Math.floor(y / 19);
			if (occupied.has(key)) {
				continue;
			}
			const v = this.field.fieldAt(p.x, p.y);
			if (v.magnitude < 1) {
				continue;
			}
			occupied.add(key);
			positions.push([x, y, v.x / v.magnitude, -v.y / v.magnitude]);
		}
	}

	drawFilings(ctx) {
		const rng = seededRandom(this.state.seed);
		const count = Math.round(this.state.filingDensity * Math.min(2, Math.max(0.55, (this.w * this.h) / 300000)));
		const baseLength = Math.max(0.9, (this.state.grainLength / 10) * this.scale);
		const shades = ["#7487a3", "#91a4bd", "#b0bfd2", "#c5cdcf", "#dee0d8"];
		ctx.save();
		ctx.lineCap = "round";
		// Short chains create the slightly irregular clumps made by individual grains.
		let drawn = 0;
		while (drawn < count) {
			let x = rng() * this.w,
				y = rng() * this.h;
			const chain = Math.min(count - drawn, 2 + Math.floor(rng() * 5));
			const sign = rng() < 0.5 ? -1 : 1;
			for (let j = 0; j < chain; j++, drawn++) {
				const p = this.atPixel(x, y);
				const b = this.field.fieldAt(p.x, p.y);
				const angle = (b.magnitude < 0.15 ? rng() * Math.PI : Math.atan2(-b.y, b.x)) + (rng() - 0.5) * 0.23;
				const dx = Math.cos(angle),
					dy = Math.sin(angle);
				const length = baseLength * (0.62 + rng() * 0.79);
				const shade = Math.min(4, Math.floor(rng() * 4 + Math.min(1, b.magnitude / 120)));
				ctx.strokeStyle = shades[shade];
				ctx.lineWidth = 0.65 + rng() * 0.62;
				ctx.beginPath();
				ctx.moveTo(x - (dx * length) / 2, y - (dy * length) / 2);
				ctx.lineTo(x + (dx * length) / 2, y + (dy * length) / 2);
				ctx.stroke();
				const advance = sign * length * (1.05 + rng() * 0.95),
					jitter = (rng() - 0.5) * length * 0.72;
				x += dx * advance - dy * jitter;
				y += dy * advance + dx * jitter;
			}
		}
		ctx.restore();
	}

	drawOverlay() {
		const ctx = this.overlay;
		ctx.clearRect(0, 0, this.w, this.h);
		const p = this.state.position;
		const b = this.field.fieldAt(p.x, p.y);
		if (this.state.showCompass && this.state.trace && b.magnitude > 1e-6) {
			this.drawTrace(ctx, p);
		}
		this.drawMagnet(ctx);
		if (this.state.mode === "flux") {
			for (const point of this.nulls) {
				this.drawNull(ctx, point);
			}
		}
		if (this.state.showCompass) {
			this.drawCompass(ctx, p, b);
		}
	}

	drawTrace(ctx, p) {
		const paths = this.getGrid().contours(this.field.streamAt(p.x, p.y));
		if (!paths.length) {
			return;
		}
		const x = this.xToScreen(p.x),
			y = this.yToScreen(p.y);
		let best = null,
			distance = Infinity;
		for (const path of paths) {
			const current = distanceToPath(x, y, path);
			if (current < distance) {
				best = path;
				distance = current;
			}
		}
		ctx.save();
		ctx.lineJoin = "round";
		ctx.lineCap = "round";
		ctx.lineWidth = 5;
		ctx.strokeStyle = "rgba(255,218,141,.16)";
		strokePath(ctx, best);
		ctx.lineWidth = 2.2;
		ctx.strokeStyle = "#ffd68e";
		strokePath(ctx, best);
		ctx.restore();
	}

	drawMagnet(ctx) {
		const length = this.field.a * 2 * this.scale;
		const height = this.field.h * 2.5 * this.scale;
		const angle = Math.atan2(-this.field.dy, this.field.dx);
		const upright = Math.cos(angle) < 0 ? -1 : 1;
		ctx.save();
		ctx.translate(this.w / 2, this.h / 2);
		ctx.rotate(angle);
		const box = new Path2D();
		box.roundRect(-length / 2, -height / 2, length, height, Math.max(2, height * 0.135));
		ctx.save();
		ctx.strokeStyle = "rgba(2,7,22,.65)";
		ctx.lineWidth = Math.min(4, height * 0.125);
		ctx.lineJoin = "round";
		ctx.stroke(box);
		ctx.restore();
		ctx.save();
		ctx.clip(box);
		const top = (-upright * height) / 2,
			bottom = -top;
		const red = ctx.createLinearGradient(0, top, 0, bottom);
		red.addColorStop(0, "#ff8c87");
		red.addColorStop(0.1, "#f47674");
		red.addColorStop(0.75, "#e76068");
		red.addColorStop(1, "#bb4654");
		const blue = ctx.createLinearGradient(0, top, 0, bottom);
		blue.addColorStop(0, "#89a7ff");
		blue.addColorStop(0.1, "#668cf4");
		blue.addColorStop(0.75, "#4e76de");
		blue.addColorStop(1, "#375ab6");
		ctx.fillStyle = blue;
		ctx.fillRect(-length / 2, -height / 2, length / 2 + 0.5, height);
		ctx.fillStyle = red;
		ctx.fillRect(0, -height / 2, length / 2, height);
		ctx.fillStyle = "rgba(255,255,255,.29)";
		ctx.fillRect(-0.6, -height / 2, 1.2, height);
		ctx.fillStyle = "rgba(255,255,255,.18)";
		ctx.fillRect(-length / 2, top - (upright < 0 ? 2.5 : 0), length, 2.5);
		ctx.strokeStyle = "rgba(255,255,255,.26)";
		ctx.lineWidth = 1;
		ctx.stroke(box);
		ctx.restore();
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.font = "700 " + Math.max(9, height * 0.56).toFixed(1) + "px Inter, system-ui, sans-serif";
		ctx.fillStyle = "#fff";
		for (const [sign, label] of [
			[1, "N"],
			[-1, "S"]
		]) {
			ctx.save();
			ctx.translate(sign * length * 0.272, 0);
			if (upright < 0) {
				ctx.rotate(Math.PI);
			}
			ctx.fillText(label, 0, height * 0.013);
			ctx.restore();
		}
		ctx.restore();
	}

	drawNull(ctx, p) {
		const x = this.xToScreen(p.x),
			y = this.yToScreen(p.y);
		ctx.save();
		ctx.translate(x, y);
		ctx.fillStyle = "#252b3b";
		ctx.strokeStyle = "#f2bd6e";
		ctx.lineWidth = 1.25;
		ctx.beginPath();
		ctx.arc(0, 0, 6.2, 0, 2 * Math.PI);
		ctx.fill();
		ctx.stroke();
		ctx.beginPath();
		ctx.moveTo(-9, 0);
		ctx.lineTo(-4, 0);
		ctx.moveTo(4, 0);
		ctx.lineTo(9, 0);
		ctx.moveTo(0, -9);
		ctx.lineTo(0, -4);
		ctx.moveTo(0, 4);
		ctx.lineTo(0, 9);
		ctx.stroke();
		ctx.beginPath();
		ctx.arc(0, 0, 1.4, 0, 2 * Math.PI);
		ctx.fillStyle = "#fbd495";
		ctx.fill();
		ctx.restore();
	}

	drawCompass(ctx, p, b) {
		const r = this.compassRadius();
		ctx.save();
		ctx.translate(this.xToScreen(p.x), this.yToScreen(p.y));
		ctx.scale(r / 40, r / 40);
		const circle = (radius, fill, stroke, width = 1) => {
			ctx.beginPath();
			ctx.arc(0, 0, radius, 0, 2 * Math.PI);
			if (fill) {
				ctx.fillStyle = fill;
				ctx.fill();
			}
			if (stroke) {
				ctx.lineWidth = width;
				ctx.strokeStyle = stroke;
				ctx.stroke();
			}
		};
		const rim = ctx.createLinearGradient(-24, -32, 28, 32);
		rim.addColorStop(0, "#f1f5fa");
		rim.addColorStop(0.28, "#b6c4d6");
		rim.addColorStop(0.55, "#f7f9fb");
		rim.addColorStop(1, "#8493aa");
		ctx.shadowColor = "#040a1cad";
		ctx.shadowBlur = 8;
		circle(40, rim, null);
		ctx.shadowColor = "transparent";
		ctx.shadowBlur = 0;
		circle(39.5, null, "#a6b4c8", 1);
		circle(36.4, null, "#3d4d65", 1.1);
		const face = ctx.createRadialGradient(-9, -14, 1, 1, 1, 35.5);
		face.addColorStop(0, "#fffef9");
		face.addColorStop(1, "#e9edf0");
		circle(35.1, face, "#c0cad6", 0.8);
		for (let i = 0; i < 60; i++) {
			const angle = (i * Math.PI) / 30,
				dx = Math.sin(angle),
				dy = -Math.cos(angle);
			const major = i % 5 === 0,
				inside = major ? 29.2 : 31.9;
			ctx.strokeStyle = major ? "#556174" : "#97a4b1";
			ctx.lineWidth = major ? 1.05 : 0.65;
			ctx.beginPath();
			ctx.moveTo(dx * inside, dy * inside);
			ctx.lineTo(dx * 33.5, dy * 33.5);
			ctx.stroke();
		}
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.font = "700 8.6px Inter, system-ui, sans-serif";
		for (const [label, x, y] of [
			["N", 0, -24],
			["E", 24, 0],
			["S", 0, 24],
			["W", -24, 0]
		]) {
			ctx.fillStyle = label === "N" ? "#b8424e" : "#566176";
			ctx.fillText(label, x, y + 0.6);
		}
		if (b.magnitude <= 1e-6) {
			circle(10.5, "#fae7ba", "#a66d23", 1.4);
			circle(3, "#ba7e27", null);
			ctx.strokeStyle = "#ad7926";
			ctx.lineWidth = 1.4;
			ctx.beginPath();
			ctx.moveTo(-15, 0);
			ctx.lineTo(-7, 0);
			ctx.moveTo(7, 0);
			ctx.lineTo(15, 0);
			ctx.moveTo(0, -15);
			ctx.lineTo(0, -7);
			ctx.moveTo(0, 7);
			ctx.lineTo(0, 15);
			ctx.stroke();
		} else {
			ctx.rotate(Math.atan2(b.x, b.y));
			const halfNeedle = (tip, edge, color) => {
				ctx.fillStyle = color;
				ctx.beginPath();
				ctx.moveTo(0, tip);
				ctx.lineTo(edge, 0);
				ctx.lineTo(0, 0);
				ctx.closePath();
				ctx.fill();
			};
			halfNeedle(28, -5, "#73869e");
			halfNeedle(28, 5, "#465a77");
			halfNeedle(-29, -5.2, "#ee6b65");
			halfNeedle(-29, 5.2, "#b83e50");
			circle(3.8, "#cfb894", "#46546a", 0.85);
			circle(1.6, "#faf5df", null);
		}
		ctx.restore();
	}

	nearestNull(x, y) {
		let nearest = null,
			distance = Infinity;
		for (const p of this.nulls) {
			const d = Math.hypot(x - p.x, y - p.y);
			if (d < distance) {
				nearest = p;
				distance = d;
			}
		}
		return { point: nearest, distance };
	}

	moveTo(x, y, snap = false) {
		const maxX = this.w / (2 * this.scale),
			maxY = this.h / (2 * this.scale);
		x = Math.max(-maxX, Math.min(maxX, x));
		y = Math.max(-maxY, Math.min(maxY, y));
		if (snap) {
			const near = this.nearestNull(x, y);
			if (near.point && near.distance * this.scale < 7) {
				x = near.point.x;
				y = near.point.y;
			}
		}
		this.state.position = { x, y };
		this.request();
		this.onMove();
	}

	bindPointer() {
		const canvas = this.probeCanvas;
		const local = e => {
			const rect = canvas.getBoundingClientRect();
			return { x: ((e.clientX - rect.left) * this.w) / rect.width, y: ((e.clientY - rect.top) * this.h) / rect.height };
		};
		const isOnCompass = pos => {
			const p = this.state.position;
			return Math.hypot(pos.x - this.xToScreen(p.x), pos.y - this.yToScreen(p.y)) <= this.compassRadius();
		};
		canvas.addEventListener("pointerdown", e => {
			if (!this.state.showCompass || !e.isPrimary || e.button !== 0) {
				return;
			}
			const pos = local(e),
				p = this.state.position;
			const onCompass = isOnCompass(pos);
			this.drag = { id: e.pointerId, x: onCompass ? pos.x - this.xToScreen(p.x) : 0, y: onCompass ? pos.y - this.yToScreen(p.y) : 0 };
			canvas.focus({ preventScroll: true });
			canvas.setPointerCapture(e.pointerId);
			canvas.classList.remove("is-over-compass");
			canvas.classList.add("is-dragging");
			if (!onCompass) {
				const target = this.atPixel(pos.x, pos.y);
				this.moveTo(target.x, target.y, true);
			}
		});
		canvas.addEventListener("pointermove", e => {
			const pos = local(e);
			if (this.drag && this.drag.id === e.pointerId) {
				const target = this.atPixel(pos.x - this.drag.x, pos.y - this.drag.y);
				this.moveTo(target.x, target.y, true);
			} else {
				canvas.classList.toggle("is-over-compass", this.state.showCompass && isOnCompass(pos));
			}
		});
		const release = e => {
			if (this.drag?.id !== e.pointerId) {
				return;
			}
			this.drag = null;
			canvas.classList.remove("is-dragging");
			if (canvas.hasPointerCapture(e.pointerId)) {
				canvas.releasePointerCapture(e.pointerId);
			}
		};
		for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
			canvas.addEventListener(type, release);
		}
		canvas.addEventListener("keydown", e => {
			const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
			if (!this.state.showCompass || !moves[e.key]) {
				return;
			}
			e.preventDefault();
			const [dx, dy] = moves[e.key],
				distance = e.shiftKey ? 1 : 0.25;
			this.moveTo(this.state.position.x + dx * distance, this.state.position.y + dy * distance);
		});
	}
}