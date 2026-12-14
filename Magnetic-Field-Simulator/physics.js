"use strict";

// Coordinates are centimetres east and north. Bearings increase clockwise from north.
// The two long faces of a uniformly magnetized 2D bar carry opposite surface currents.
class MagneticField {
	constructor(settings) {
		const angle = (settings.angle * Math.PI) / 180;
		this.dx = Math.abs(Math.sin(angle)) < 1e-14 ? 0 : Math.sin(angle);
		this.dy = Math.abs(Math.cos(angle)) < 1e-14 ? 0 : Math.cos(angle);
		this.a = settings.magnetSize / 2;
		this.h = settings.magnetSize * 0.104;
		this.k = 260 * settings.magnetStrength;
		this.earth = settings.earthEnabled ? settings.earthStrength : 0;
	}

	toLocal(x, y) {
		return { u: x * this.dx + y * this.dy, v: -x * this.dy + y * this.dx };
	}

	toWorld(u, v) {
		return { x: u * this.dx - v * this.dy, y: u * this.dy + v * this.dx };
	}

	contains(x, y, padding = 0) {
		const { u, v } = this.toLocal(x, y);
		return Math.abs(u) <= this.a + padding && Math.abs(v) <= this.h + padding;
	}

	fieldAt(x, y) {
		const u = x * this.dx + y * this.dy;
		const v = -x * this.dy + y * this.dx;
		const high = v + this.h;
		const low = v - this.h;
		const left = (u + this.a) ** 2;
		const right = (u - this.a) ** 2;
		const angle = w => Math.atan2(2 * this.a * w, u * u + w * w - this.a * this.a);
		const axial = this.k * (angle(high) - angle(low));
		// At an ideal sharp corner, use a microscopic rounding for the logarithm.
		const near = 1e-12;
		const cross = 0.5 * this.k * Math.log((Math.max(near, right + high * high) * Math.max(near, left + low * low)) / (Math.max(near, left + high * high) * Math.max(near, right + low * low)));
		const bx = axial * this.dx - cross * this.dy;
		const by = axial * this.dy + cross * this.dx + this.earth;
		return { x: bx, y: by, magnitude: Math.hypot(bx, by) };
	}

	// Integral of log(distance) along a face. Its difference gives the stream function.
	static primitive(t, w) {
		const r2 = t * t + w * w;
		if (r2 === 0) {
			return 0;
		}
		return t * (0.5 * Math.log(r2) - 1) + w * Math.atan2(t, w);
	}

	magnetStream(u, v) {
		const high = Math.abs(v + this.h);
		const low = Math.abs(v - this.h);
		const left = u + this.a;
		const right = u - this.a;
		const F = MagneticField.primitive;
		return this.k * (F(left, high) - F(right, high) - F(left, low) + F(right, low));
	}

	streamAt(x, y) {
		const u = x * this.dx + y * this.dy;
		const v = -x * this.dy + y * this.dx;
		return this.magnetStream(u, v) - this.earth * x;
	}

	nullPoints() {
		if (this.earth === 0) {
			return [];
		}
		// Solve for the two exterior zeros of the complex field in the bar's frame.
		const re = (-this.earth * this.dx) / this.k;
		const im = (-this.earth * this.dy) / this.k;
		const denominator = 2 * (Math.sinh(re / 2) ** 2 + Math.sin(im / 2) ** 2);
		const factor = (2 * this.a * this.h) / denominator;
		const squareRe = this.a ** 2 - this.h ** 2 + factor * Math.sin(im);
		const squareIm = factor * Math.sinh(re);
		const magnitude = Math.hypot(squareRe, squareIm);
		let u, v;
		if (squareRe >= 0) {
			u = Math.sqrt((magnitude + squareRe) / 2);
			v = u === 0 ? 0 : squareIm / (2 * u);
		} else {
			v = Math.sqrt((magnitude - squareRe) / 2);
			u = squareIm / (2 * v);
		}
		const point = this.toWorld(u, v);
		if (this.contains(point.x, point.y) || this.fieldAt(point.x, point.y).magnitude > 1e-6) {
			return [];
		}
		return [point, { x: -point.x, y: -point.y }];
	}
}

// Sample the stream function once per view. The lines are its level curves,
// so their tangents agree with the field that drives both the compass and filings.
class StreamGrid {
	constructor(field, view) {
		const spacing = view.w < 520 ? 3.5 : 4.7;
		this.nx = Math.ceil(view.w / spacing) + 1;
		this.ny = Math.ceil(view.h / spacing) + 1;
		this.sx = view.w / (this.nx - 1);
		this.sy = view.h / (this.ny - 1);
		this.values = new Float64Array(this.nx * this.ny);
		this.min = Infinity;
		this.max = -Infinity;
		for (let j = 0; j < this.ny; j++) {
			const y = (view.h / 2 - j * this.sy) / view.scale;
			for (let i = 0; i < this.nx; i++) {
				const x = (i * this.sx - view.w / 2) / view.scale;
				const value = field.streamAt(x, y);
				this.values[j * this.nx + i] = value;
				this.min = Math.min(this.min, value);
				this.max = Math.max(this.max, value);
			}
		}
	}

	contours(level) {
		const { nx, ny, sx, sy, values } = this;
		const nodes = new Map();
		const node = (key, x, y) => {
			if (!nodes.has(key)) {
				nodes.set(key, { x, y, neighbors: [], visited: false });
			}
			return nodes.get(key);
		};
		const link = (a, b) => {
			a.neighbors.push(b);
			b.neighbors.push(a);
		};
		for (let j = 0; j < ny - 1; j++) {
			for (let i = 0; i < nx - 1; i++) {
				const k = j * nx + i;
				const a = values[k] - level,
					b = values[k + 1] - level;
				const c = values[k + nx + 1] - level,
					d = values[k + nx] - level;
				const sa = a >= 0,
					sb = b >= 0,
					sc = c >= 0,
					sd = d >= 0;
				if (sa === sb && sa === sc && sa === sd) {
					continue;
				}
				const edges = [];
				if (sa !== sb) {
					edges.push(node(k * 2, (i + a / (a - b)) * sx, j * sy));
				}
				if (sb !== sc) {
					edges.push(node((k + 1) * 2 + 1, (i + 1) * sx, (j + b / (b - c)) * sy));
				}
				if (sd !== sc) {
					edges.push(node((k + nx) * 2, (i + d / (d - c)) * sx, (j + 1) * sy));
				}
				if (sa !== sd) {
					edges.push(node(k * 2 + 1, i * sx, (j + a / (a - d)) * sy));
				}
				if (edges.length === 2) {
					link(edges[0], edges[1]);
				} else if (a * c - b * d >= 0) {
					link(edges[0], edges[1]);
					link(edges[2], edges[3]);
				} else {
					link(edges[0], edges[3]);
					link(edges[1], edges[2]);
				}
			}
		}
		const paths = [];
		function follow(first) {
			const path = [];
			let previous = null;
			let current = first;
			while (current && !current.visited) {
				current.visited = true;
				path.push(current);
				const next = current.neighbors.find(neighbor => neighbor !== previous);
				previous = current;
				current = next;
			}
			if (current === first) {
				path.push(first);
			}
			if (path.length > 1) {
				paths.push(path);
			}
		}
		for (const n of nodes.values()) {
			if (n.neighbors.length === 1 && !n.visited) {
				follow(n);
			}
		}
		for (const n of nodes.values()) {
			if (!n.visited) {
				follow(n);
			}
		}
		return paths;
	}
}