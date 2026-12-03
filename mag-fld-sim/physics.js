// A planar slice of a finite, softened pole-pair field. Distances in cm, fields in microteslas.
class PoleField {
	constructor(settings) {
		const angle = (settings.direction * Math.PI) / 180;
		this.ux = Math.cos(angle);
		this.uy = Math.sin(angle);
		this.half = settings.length * 0.43;
		this.px = this.half * this.ux;
		this.py = this.half * this.uy;
		this.q = 360 * settings.strength;
		this.earth = settings.earth ? settings.earthStrength : 0;
		this.length = settings.length;
		this.soft = 0.08;
	}
	vector(x, y) {
		const ax = x - this.px,
			ay = y - this.py;
		const bx = x + this.px,
			by = y + this.py;
		const a2 = ax * ax + ay * ay + this.soft;
		const b2 = bx * bx + by * by + this.soft;
		const a = this.q / (a2 * Math.sqrt(a2));
		const b = this.q / (b2 * Math.sqrt(b2));
		return [a * ax - b * bx, a * ay - b * by - this.earth];
	}
	inside(x, y) {
		return Math.abs(x * this.ux + y * this.uy) <= this.length / 2 && Math.abs(-x * this.uy + y * this.ux) <= this.length * 0.105;
	}
	// Newton iteration on both components, initialized around the poles and the dipole scale.
	nullPoints() {
		if (!this.earth) {
			return [];
		}
		const scale = Math.cbrt((2 * this.half * this.q) / this.earth);
		const roots = [];
		for (const radius of [scale, scale * 0.6, scale * 1.65]) {
			for (let i = 0; i < 20; i++) {
				let x = radius * Math.cos((i * Math.PI) / 10),
					y = radius * Math.sin((i * Math.PI) / 10);
				for (let k = 0; k < 42; k++) {
					const [u, v] = this.vector(x, y);
					if (Math.hypot(u, v) < 1e-6) {
						if (!this.inside(x, y) && roots.every(p => Math.hypot(p.x - x, p.y - y) > 0.03)) {
							roots.push({ x, y });
						}
						break;
					}
					const h = 0.002;
					const a = this.vector(x + h, y),
						b = this.vector(x, y + h);
					const xx = (a[0] - u) / h,
						yx = (a[1] - v) / h;
					const xy = (b[0] - u) / h,
						yy = (b[1] - v) / h;
					const det = xx * yy - xy * yx;
					if (Math.abs(det) < 1e-10) {
						break;
					}
					const dx = (yy * u - xy * v) / det,
						dy = (xx * v - yx * u) / det;
					const damping = Math.min(1, scale / (Math.hypot(dx, dy) || 1));
					x -= dx * damping;
					y -= dy * damping;
					if (Math.hypot(x, y) > scale * 5 + this.length) {
						break;
					}
				}
			}
			if (roots.length === 2) {
				break;
			}
		}
		return roots.sort((a, b) => a.x - b.x || a.y - b.y);
	}
	// Normalized midpoint stepping uses arc length, so a strong field cannot overshoot a pole.
	stream(x, y, sign, step, bounds) {
		const path = [[x, y]];
		const limit = Math.ceil(((bounds.x + bounds.y) * 5) / step);
		for (let i = 0; i < limit; i++) {
			const a = this.vector(x, y),
				m = Math.hypot(...a);
			if (m < 0.015) {
				break;
			}
			const h = step * sign;
			const b = this.vector(x + (a[0] * h) / (2 * m), y + (a[1] * h) / (2 * m));
			const n = Math.hypot(...b);
			if (n < 0.015 || a[0] * b[0] + a[1] * b[1] < 0) {
				break;
			}
			x += (b[0] * h) / n;
			y += (b[1] * h) / n;
			path.push([x, y]);
			if (Math.abs(x) > bounds.x || Math.abs(y) > bounds.y) {
				break;
			}
			if (Math.min(Math.hypot(x - this.px, y - this.py), Math.hypot(x + this.px, y + this.py)) < step * 1.6) {
				break;
			}
		}
		return path;
	}
}