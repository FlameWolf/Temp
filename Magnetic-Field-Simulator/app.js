"use strict";

(() => {
	const el = id => document.getElementById(id);
	const defaults = () => ({
		mode: "flux",
		lineDensity: 32,
		arrows: true,
		earthOverlay: true,
		filingDensity: 5000,
		grainLength: 5.5,
		seed: 172903,
		magnetStrength: 1.2,
		magnetSize: 14,
		angle: 0,
		earthEnabled: true,
		earthStrength: 25,
		showCompass: true,
		compassSize: 4.5,
		trace: false,
		position: { x: 15, y: 6 }
	});
	const state = defaults();
	const view = new FieldView(state, updateReadings);
	const systemTheme = matchMedia("(prefers-color-scheme: dark)");
	let themeChoice = null;
	try {
		themeChoice = localStorage.getItem("fieldwork-theme");
	} catch {
		/* The page also works with storage disabled. */
	}
	if (!["light", "dark"].includes(themeChoice)) {
		themeChoice = null;
	}
	let customAngle = false,
		toastTimer;
	const numeric = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
	const ranges = [
		["line-density", "lineDensity", v => String(v), "base"],
		["filing-density", "filingDensity", v => numeric.format(v), "base"],
		["grain-length", "grainLength", v => numeric.format(v) + " mm", "base"],
		["magnet-strength", "magnetStrength", v => v.toFixed(1) + "\xD7", "physics"],
		["magnet-size", "magnetSize", v => numeric.format(v) + " cm", "physics"],
		["north-angle", "angle", v => v + "\xB0", "physics"],
		["earth-strength", "earthStrength", v => v + " \xB5T", "physics"],
		["compass-size", "compassSize", v => numeric.format(v) + " cm", "probe"]
	];
	const switches = [
		["arrows", "arrows", "base"],
		["earth-overlay", "earthOverlay", "base"],
		["earth-enabled", "earthEnabled", "physics"],
		["show-compass", "showCompass", "probe"],
		["trace", "trace", "probe"]
	];

	function updateTheme() {
		const theme = themeChoice || (systemTheme.matches ? "dark" : "light");
		document.documentElement.dataset.theme = theme;
		el("light-theme").setAttribute("aria-pressed", String(theme === "light"));
		el("dark-theme").setAttribute("aria-pressed", String(theme === "dark"));
		document.querySelector('meta[name="theme-color"]').content = theme === "dark" ? "#101622" : "#f4f6fa";
		view.request(true);
	}

	function setTheme(choice) {
		themeChoice = choice;
		try {
			if (choice) {
				localStorage.setItem("fieldwork-theme", choice);
			} else {
				localStorage.removeItem("fieldwork-theme");
			}
		} catch {
			/* Retain this tab's selection when persistence is unavailable. */
		}
		updateTheme();
	}

	function toast(message) {
		const node = el("toast");
		clearTimeout(toastTimer);
		node.textContent = message;
		node.classList.add("visible");
		toastTimer = setTimeout(() => {
			node.classList.remove("visible");
			node.textContent = "";
		}, 2300);
	}

	function updateReadings() {
		const p = state.position,
			b = view.field.fieldAt(p.x, p.y);
		const active = state.showCompass;
		const atNull = b.magnitude < 1e-6;
		const bearing = ((Math.atan2(b.x, b.y) * 180) / Math.PI + 360) % 360;
		const directions = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
		const coord = v => (Math.abs(v) < 0.05 ? 0 : v).toFixed(1).replace("-", "\x2212");
		el("field-strength").value = active ? b.magnitude.toFixed(1) : "\x2014";
		el("bearing").value = active && !atNull ? (Math.round(bearing) % 360) + "\xB0" : "\x2014";
		el("bearing-name").textContent = !active ? "" : atNull ? "At null" : directions[Math.round(bearing / 22.5) % 16];
		el("position").value = active ? coord(p.x) + ", " + coord(p.y) : "\x2014";
		el("measurements").classList.toggle("inactive", !active);
		el("legend-trace").hidden = !active || !state.trace || atNull;
		const note = !view.field.earth ? "Enable Earth's field to find a null point." : !view.nulls.length ? "There are no exterior null points at these settings." : active && atNull ? "At this null, the fields cancel and the compass has no preferred bearing." : "";
		el("null-note").textContent = note;
		el("null-note").hidden = !note;
	}

	function setRange(id, key, format) {
		const input = el(id),
			value = state[key];
		input.value = value;
		const text = format(value);
		el(id + "-value").value = text;
		input.setAttribute("aria-valuetext", text);
		input.style.setProperty("--progress", (100 * (value - Number(input.min))) / (Number(input.max) - Number(input.min)) + "%");
	}

	function syncControls() {
		const flux = state.mode === "flux";
		el("mode-flux").setAttribute("aria-pressed", String(flux));
		el("mode-filings").setAttribute("aria-pressed", String(!flux));
		el("flux-settings").hidden = !flux;
		el("filing-settings").hidden = flux;
		el("legend-result").hidden = !flux;
		el("legend-filings").hidden = flux;
		el("legend-earth").hidden = !flux || !state.earthEnabled || !state.earthOverlay;
		el("legend-null").hidden = !flux || !view.nulls.length;
		el("earth-strength").disabled = !state.earthEnabled;
		el("earth-overlay").disabled = !state.earthEnabled;
		el("trace").disabled = !state.showCompass;
		el("jump").disabled = !view.nulls.length;
		el("plot-hint").hidden = !state.showCompass;
		el("north-direction").value = customAngle ? "custom" : String(state.angle);
		el("custom-angle-field").hidden = !customAngle;
		for (const [id, key, format] of ranges) {
			setRange(id, key, format);
		}
		for (const [id, key] of switches) {
			el(id).checked = state[key];
		}
		updateReadings();
	}

	function refresh(kind) {
		if (kind === "physics") {
			view.refreshPhysics();
		} else {
			view.request(kind === "base");
		}
		syncControls();
	}

	for (const [id, key, , kind] of ranges) {
		el(id).addEventListener("input", e => {
			state[key] = Number(e.target.value);
			refresh(kind);
		});
	}
	for (const [id, key, kind] of switches) {
		el(id).addEventListener("change", e => {
			state[key] = e.target.checked;
			refresh(kind);
		});
	}
	for (const mode of ["flux", "filings"]) {
		el("mode-" + mode).addEventListener("click", () => {
			if (state.mode === mode) {
				return;
			}
			state.mode = mode;
			refresh("base");
		});
	}
	el("north-direction").addEventListener("change", e => {
		customAngle = e.target.value === "custom";
		if (customAngle) {
			syncControls();
			el("north-angle").focus();
		} else {
			state.angle = Number(e.target.value);
			refresh("physics");
		}
	});
	el("sprinkle").addEventListener("click", () => {
		state.seed = (state.seed + 2654435761) >>> 0;
		view.request(true);
		toast("Fresh filings sprinkled");
	});
	el("jump").addEventListener("click", () => {
		const { point } = view.nearestNull(state.position.x, state.position.y);
		if (!point) {
			return;
		}
		state.showCompass = true;
		view.moveTo(point.x, point.y);
		syncControls();
		toast("Compass placed at the nearest null");
	});

	el("light-theme").addEventListener("click", () => setTheme("light"));
	el("dark-theme").addEventListener("click", () => setTheme("dark"));
	systemTheme.addEventListener("change", () => {
		if (!themeChoice) {
			updateTheme();
		}
	});

	const expandButton = el("expand"),
		viewCard = el("view-card");
	function setExpanded(expanded) {
		document.body.classList.toggle("expanding", expanded);
		viewCard.classList.toggle("expanded", expanded);
		const label = expanded ? "Restore field view" : "Expand field view";
		expandButton.setAttribute("aria-label", label);
		expandButton.title = label;
		expandButton.setAttribute("aria-pressed", String(expanded));
		el("expand-icon").setAttribute("href", expanded ? "#i-shrink" : "#i-expand");
		for (const node of document.querySelectorAll(".topbar, .page-intro, .probe-card, .settings-card")) {
			node.inert = expanded;
		}
		if (expanded) {
			viewCard.setAttribute("role", "dialog");
			viewCard.setAttribute("aria-modal", "true");
		} else {
			viewCard.removeAttribute("role");
			viewCard.removeAttribute("aria-modal");
		}
		expandButton.focus({ preventScroll: true });
	}
	expandButton.addEventListener("click", () => setExpanded(!viewCard.classList.contains("expanded")));
	document.addEventListener("keydown", e => {
		if (e.key === "Escape" && viewCard.classList.contains("expanded")) {
			e.preventDefault();
			setExpanded(false);
		}
	});

	const guide = el("guide");
	el("guide-open").addEventListener("click", () => guide.showModal());
	el("guide-close").addEventListener("click", () => guide.close());
	guide.addEventListener("click", e => {
		if (e.target !== guide) {
			return;
		}
		const r = guide.getBoundingClientRect();
		if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
			guide.close();
		}
	});
	el("reset").addEventListener("click", () => {
		Object.assign(state, defaults());
		customAngle = false;
		for (const id of ["display-group", "magnet-group", "earth-group", "compass-group"]) {
			el(id).open = id !== "compass-group";
		}
		setTheme(null);
		refresh("physics");
		toast("Default settings restored");
	});
	syncControls();
	updateTheme();
})();