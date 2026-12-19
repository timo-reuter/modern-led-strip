/* Modern LED Strip Card (Govee & RGB/Effect Light)
 * Zero-dependency Home Assistant Lovelace Custom Card
 * Version: 1.0.0
 */

const CARD_VERSION = "1.0.0";

const WHITE_PRESETS = [
  { id: "amber", label: "Amber", hex: "#f59e0b", rgb: [245, 158, 11], tempK: 2200 },
  { id: "warm", label: "Warm", hex: "#fbbf24", rgb: [251, 191, 36], tempK: 2700 },
  { id: "neutral", label: "Neutral", hex: "#fde68a", rgb: [253, 230, 138], tempK: 4000 },
  { id: "cool", label: "Kalt", hex: "#bae6fd", rgb: [186, 230, 253], tempK: 6000 },
];

const BASIC_COLORS = [
  { id: "red", label: "Rot", hex: "#ef4444", rgb: [239, 68, 68] },
  { id: "green", label: "Grün", hex: "#22c55e", rgb: [34, 197, 94] },
  { id: "blue", label: "Blau", hex: "#3b82f6", rgb: [59, 130, 246] },
  { id: "violet", label: "Violett", hex: "#a855f7", rgb: [168, 85, 247] },
];

const EFFECT_PRESETS = [
  { id: "none", label: "Aus", haNames: [] },
  { id: "rainbow", label: "Regenbogen", haNames: ["rainbow", "regenbogen", "color loop", "colorloop"] },
  { id: "breathe", label: "Atmen", haNames: ["breathe", "atmen", "pulse", "fade"] },
  { id: "fire", label: "Feuer", haNames: ["fire", "feuer", "candle", "flames", "fireplace"] },
];

const LENGTH_OPTIONS = [2, 3, 5, 10];
const DEFAULT_WATTS_PER_METER = 3.6;

function rgbToHex(rgb) {
  if (!Array.isArray(rgb) || rgb.length < 3) return "#f59e0b";
  return (
    "#" +
    rgb
      .slice(0, 3)
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
      .join("")
  );
}

function hexToRgb(hex) {
  if (!hex || typeof hex !== "string") return [245, 158, 11];
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return [245, 158, 11];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function hexToRgba(hex, alpha) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

class ModernLedStripCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._hass = null;
    this._config = null;
    this._initialized = false;
    this._settingsOpen = false;
    this._isDragging = false;
    this._dragPercent = null;
    this._localEffect = "none";
    this._localColorHex = "#f59e0b";
    this._localColorLabel = "Amber";
    this._stripLength = 5;
    this._wattPerMeter = DEFAULT_WATTS_PER_METER;
    this._lastSyncedAt = null;
  }

  static getConfigElement() {
    return document.createElement("modern-led-strip-editor");
  }

  static getStubConfig() {
    return {
      type: "custom:modern-led-strip",
      entity: "light.govee_led_strip",
      name: "LED Band",
      subtitle: "Govee LED Strip Light",
      strip_length: 5,
      watt_per_meter: 3.6,
      show_effects: true,
      show_power: true,
      presets: [0, 10, 45, 100],
      accent_color: "#f59e0b",
    };
  }

  setConfig(config) {
    if (!config || !config.entity) {
      throw new Error("Bitte eine gültige Licht-Entität (entity) angeben.");
    }
    this._config = {
      name: "LED Band",
      subtitle: "Govee LED Strip Light",
      strip_length: 5,
      watt_per_meter: DEFAULT_WATTS_PER_METER,
      power_entity: null,
      show_effects: true,
      show_power: true,
      presets: [0, 10, 45, 100],
      accent_color: "#f59e0b",
      led_count: 18,
      ...config,
    };

    const storedLength = this._loadStored("length");
    this._stripLength = Number(storedLength || this._config.strip_length || 5);
    this._wattPerMeter = Number(this._config.watt_per_meter || DEFAULT_WATTS_PER_METER);

    const storedEffect = this._loadStored("effect");
    if (storedEffect) this._localEffect = storedEffect;

    if (this._config.accent_color) {
      this._localColorHex = this._config.accent_color;
    }

    if (!this._initialized) {
      this._buildDOM();
      this._initialized = true;
    }
    this._updateView();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._initialized && this._config) {
      this._buildDOM();
      this._initialized = true;
    }
    if (!this._isDragging) {
      this._updateView();
    }
  }

  _isLightMode() {
    if (this._config && this._config.theme === "light") return true;
    if (this._config && this._config.theme === "dark") return false;
    if (this._hass && this._hass.themes && typeof this._hass.themes.darkMode === "boolean") {
      return !this._hass.themes.darkMode;
    }
    return !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches);
  }

  getCardSize() {
    return 6;
  }

  _storageKey(suffix) {
    const id = (this._config && this._config.entity) || "default";
    return `modern_led_strip_${id}_${suffix}`;
  }

  _saveStored(suffix, value) {
    try {
      window.localStorage.setItem(this._storageKey(suffix), String(value));
    } catch (_) {
      // Ignore storage errors in restricted webviews
    }
  }

  _loadStored(suffix) {
    try {
      return window.localStorage.getItem(this._storageKey(suffix));
    } catch (_) {
      return null;
    }
  }

  _getEntityState() {
    if (!this._hass || !this._config) return null;
    return this._hass.states[this._config.entity] || null;
  }

  _getBrightnessPercent(stateObj) {
    if (this._isDragging && this._dragPercent !== null) {
      return this._dragPercent;
    }
    if (!stateObj || stateObj.state !== "on") return 0;
    const b = stateObj.attributes && stateObj.attributes.brightness;
    if (typeof b === "number") {
      return Math.round((b / 255) * 100);
    }
    return 100;
  }

  _getColorInfo(stateObj) {
    const attrs = (stateObj && stateObj.attributes) || {};
    let hex = this._localColorHex || this._config.accent_color || "#f59e0b";
    let label = this._localColorLabel || "Amber";

    if (Array.isArray(attrs.rgb_color) && attrs.rgb_color.length === 3) {
      hex = rgbToHex(attrs.rgb_color);
      const allPresets = [...WHITE_PRESETS, ...BASIC_COLORS];
      const match = allPresets.find((p) => {
        const dr = Math.abs(p.rgb[0] - attrs.rgb_color[0]);
        const dg = Math.abs(p.rgb[1] - attrs.rgb_color[1]);
        const db = Math.abs(p.rgb[2] - attrs.rgb_color[2]);
        return dr + dg + db < 48;
      });
      label = match ? match.label : hex.toUpperCase();
    } else if (typeof attrs.color_temp_kelvin === "number") {
      const k = attrs.color_temp_kelvin;
      if (k <= 2400) {
        hex = "#f59e0b";
        label = "Amber";
      } else if (k <= 3200) {
        hex = "#fbbf24";
        label = "Warm";
      } else if (k <= 4800) {
        hex = "#fde68a";
        label = "Neutral";
      } else {
        hex = "#bae6fd";
        label = "Kalt";
      }
    }
    return { hex, label };
  }

  _getActiveEffect(stateObj) {
    const attrs = (stateObj && stateObj.attributes) || {};
    const haEffect = attrs.effect;
    if (haEffect && typeof haEffect === "string") {
      const lower = haEffect.toLowerCase();
      if (lower === "none" || lower === "off" || lower === "aus") return "none";
      const found = EFFECT_PRESETS.find((e) =>
        e.haNames.some((n) => lower.includes(n))
      );
      if (found) return found.id;
    }
    return this._localEffect || "none";
  }

  _getPowerWatts(stateObj, pct) {
    if (this._config.power_entity && this._hass) {
      const pState = this._hass.states[this._config.power_entity];
      if (pState && !isNaN(Number(pState.state))) {
        return Number(pState.state);
      }
    }
    if (!stateObj || stateObj.state !== "on" || pct <= 0) return 0;
    const maxWatts = this._stripLength * this._wattPerMeter;
    return maxWatts * (pct / 100);
  }

  _toggleLight() {
    const stateObj = this._getEntityState();
    if (!this._hass || !this._config) return;
    const isOn = stateObj && stateObj.state === "on";
    this._hass.callService("light", isOn ? "turn_off" : "turn_on", {
      entity_id: this._config.entity,
    });
  }

  _setBrightness(pct) {
    if (!this._hass || !this._config) return;
    const target = clamp(Math.round(pct), 0, 100);
    if (target <= 0) {
      this._hass.callService("light", "turn_off", {
        entity_id: this._config.entity,
      });
    } else {
      this._hass.callService("light", "turn_on", {
        entity_id: this._config.entity,
        brightness_pct: target,
      });
    }
  }

  _setColorPreset(preset) {
    this._localColorHex = preset.hex;
    this._localColorLabel = preset.label;
    this._localEffect = "none";
    this._saveStored("effect", "none");

    if (this._hass && this._config) {
      const payload = {
        entity_id: this._config.entity,
        rgb_color: preset.rgb,
      };
      this._hass.callService("light", "turn_on", payload);
    }
    this._updateView();
  }

  _setEffect(effectId) {
    this._localEffect = effectId;
    this._saveStored("effect", effectId);

    const stateObj = this._getEntityState();
    const effectList =
      (stateObj && stateObj.attributes && stateObj.attributes.effect_list) || [];
    const preset = EFFECT_PRESETS.find((e) => e.id === effectId);

    if (this._hass && this._config && Array.isArray(effectList) && effectList.length > 0) {
      if (effectId === "none") {
        const offName = effectList.find((n) =>
          ["none", "off", "aus", "solid"].includes(String(n).toLowerCase())
        );
        if (offName) {
          this._hass.callService("light", "turn_on", {
            entity_id: this._config.entity,
            effect: offName,
          });
        }
      } else if (preset) {
        const match = effectList.find((n) =>
          preset.haNames.some((kw) => String(n).toLowerCase().includes(kw))
        );
        if (match) {
          this._hass.callService("light", "turn_on", {
            entity_id: this._config.entity,
            effect: match,
          });
        }
      }
    }
    this._updateView();
  }

  _setStripLength(len) {
    this._stripLength = len;
    this._saveStored("length", len);
    this._updateView();
  }

  _buildDOM() {
    const ledCount = Number((this._config && this._config.led_count) || 18);
    const ledsHtml = Array.from({ length: ledCount })
      .map((_, i) => `<span class="led-node" style="--i:${i};"></span>`)
      .join("");

    const presets = (this._config && this._config.presets) || [0, 10, 45, 100];
    const presetButtonsHtml = presets
      .map((p) => {
        const label = p === 0 ? "Aus" : `${p} %`;
        return `<button class="preset-btn" data-preset="${p}">${label}</button>`;
      })
      .join("");

    const whiteButtonsHtml = WHITE_PRESETS.map(
      (p) => `
      <button class="chip-btn" data-white="${p.id}">
        <span class="swatch" style="background:${p.hex};"></span>
        <span>${p.label}</span>
      </button>`
    ).join("");

    const colorButtonsHtml = BASIC_COLORS.map(
      (p) => `
      <button class="chip-btn" data-color="${p.id}">
        <span class="swatch" style="background:${p.hex};"></span>
        <span>${p.label}</span>
      </button>`
    ).join("");

    const effectButtonsHtml = EFFECT_PRESETS.map(
      (e) => `<button class="chip-btn" data-effect="${e.id}">${e.label}</button>`
    ).join("");

    const lengthButtonsHtml = LENGTH_OPTIONS.map(
      (len) => `<button class="chip-btn" data-length="${len}">${len} m</button>`
    ).join("");

    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
          --accent: #f59e0b;
          --accent-soft: rgba(245, 158, 11, 0.22);
          --accent-glow: rgba(245, 158, 11, 0.35);
          --glow-opacity: 0.22;
          --mmds-bg: var(--ha-card-background, var(--card-background-color, #18191c));
          --mmds-surface: rgba(255, 255, 255, 0.035);
          --mmds-surface-hover: rgba(255, 255, 255, 0.075);
          --mmds-border: var(--divider-color, rgba(255, 255, 255, 0.08));
          --mmds-text: var(--primary-text-color, #f3f4f6);
          --mmds-muted: var(--secondary-text-color, #9ca3af);
          --bg-card: var(--mmds-bg);
          --bg-tile: var(--mmds-surface);
          --bg-tile-hover: var(--mmds-surface-hover);
          --border: var(--mmds-border);
          --border-strong: rgba(255, 255, 255, 0.14);
          --text-main: var(--mmds-text);
          --text-muted: var(--mmds-muted);
          --stage-bg: linear-gradient(180deg, rgba(0, 0, 0, 0.45) 0%, rgba(0, 0, 0, 0.22) 100%);
          --track-bg: rgba(0, 0, 0, 0.34);
          --led-track-bg: #1f1f1f;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
        }

        :host([data-light]) {
          --mmds-bg: var(--ha-card-background, var(--card-background-color, #ffffff));
          --mmds-surface: rgba(15, 23, 42, 0.03);
          --mmds-surface-hover: rgba(15, 23, 42, 0.065);
          --mmds-border: var(--divider-color, rgba(15, 23, 42, 0.08));
          --mmds-text: var(--primary-text-color, #111827);
          --mmds-muted: var(--secondary-text-color, #6b7280);
          --border-strong: rgba(15, 23, 42, 0.16);
          --stage-bg: linear-gradient(180deg, #f8fafc 0%, #edf1f6 100%);
          --track-bg: rgba(15, 23, 42, 0.08);
          --led-track-bg: rgba(15, 23, 42, 0.10);
        }

        * {
          box-sizing: border-box;
          -webkit-tap-highlight-color: transparent;
        }

        .card {
          position: relative;
          overflow: hidden;
          background:
            radial-gradient(
              ellipse 340px 210px at 0% 0%,
              var(--accent-glow) 0%,
              transparent 72%
            ),
            var(--bg-card);
          border: 1px solid var(--border);
          border-radius: 26px;
          padding: 20px;
          color: var(--text-main);
          transition: background 0.35s ease, border-color 0.35s ease;
          box-shadow: 0 14px 36px rgba(0, 0, 0, 0.35);
        }

        .header-glow-overlay {
          position: absolute;
          top: -60px;
          left: -60px;
          width: 300px;
          height: 220px;
          border-radius: 50%;
          background: radial-gradient(circle, var(--accent) 0%, transparent 70%);
          opacity: var(--glow-opacity);
          filter: blur(28px);
          pointer-events: none;
          transition: opacity 0.35s ease, background 0.35s ease;
        }

        .content {
          position: relative;
          z-index: 1;
        }

        .header {
          display: flex;
          align-items: center;
          gap: 14px;
          margin-bottom: 16px;
        }

        .icon-box {
          width: 52px;
          height: 52px;
          flex-shrink: 0;
          border-radius: 16px;
          border: 1px solid var(--border-strong);
          background: var(--accent-soft);
          color: var(--accent);
          display: grid;
          place-items: center;
          cursor: pointer;
          transition: transform 0.16s ease, box-shadow 0.25s ease, background 0.25s ease, border-color 0.25s ease;
        }

        .icon-box:hover {
          transform: scale(1.03);
        }

        .icon-box.is-on {
          border-color: var(--accent);
          box-shadow: 0 0 22px var(--accent-soft);
        }

        .icon-box svg {
          width: 26px;
          height: 26px;
        }

        .title-wrap {
          min-width: 0;
        }

        .title {
          font-size: 20px;
          font-weight: 700;
          line-height: 1.2;
          letter-spacing: -0.01em;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .subtitle {
          font-size: 13px;
          color: var(--text-muted);
          margin-top: 3px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .controls-bar {
          display: flex;
          align-items: center;
          gap: 10px;
          margin-bottom: 18px;
        }

        .preset-group {
          display: inline-flex;
          align-items: center;
          background: var(--bg-tile);
          border: 1px solid var(--border);
          border-radius: 999px;
          padding: 4px;
          gap: 2px;
          flex-wrap: nowrap;
        }

        .preset-btn {
          border: none;
          background: transparent;
          color: var(--text-main);
          font-size: 13px;
          font-weight: 600;
          padding: 7px 14px;
          border-radius: 999px;
          cursor: pointer;
          transition: background 0.2s ease, color 0.2s ease;
          white-space: nowrap;
        }

        .preset-btn:hover {
          background: var(--bg-tile-hover);
        }

        .preset-btn.active {
          background: var(--accent-soft);
          color: var(--accent);
        }

        .gear-btn {
          width: 40px;
          height: 40px;
          border-radius: 14px;
          border: 1px solid var(--border);
          background: var(--bg-tile);
          color: var(--text-muted);
          display: grid;
          place-items: center;
          cursor: pointer;
          transition: all 0.2s ease;
          flex-shrink: 0;
        }

        .gear-btn:hover,
        .gear-btn.active {
          background: var(--accent-soft);
          border-color: var(--accent);
          color: var(--accent);
        }

        .gear-btn svg {
          width: 19px;
          height: 19px;
        }

        /* Settings Drawer */
        .settings-panel {
          display: none;
          background: var(--bg-tile);
          border: 1px solid var(--border);
          border-radius: 20px;
          padding: 14px;
          margin-bottom: 18px;
          animation: fadeIn 0.2s ease;
        }

        .settings-panel.open {
          display: block;
        }

        .settings-title {
          font-size: 13px;
          font-weight: 700;
          color: var(--text-main);
          margin-bottom: 12px;
        }

        .settings-group {
          margin-bottom: 12px;
        }

        .settings-group:last-child {
          margin-bottom: 0;
        }

        .settings-label {
          font-size: 11px;
          text-transform: uppercase;
          letter-spacing: 0.06em;
          color: var(--text-muted);
          margin-bottom: 7px;
        }

        .chip-row {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
        }

        .chip-btn {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          border: 1px solid var(--border);
          background: var(--bg-tile);
          color: var(--text-main);
          border-radius: 999px;
          padding: 6px 12px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.2s ease;
        }

        .chip-btn:hover {
          background: var(--bg-tile-hover);
        }

        .chip-btn.active {
          border-color: var(--accent);
          background: var(--accent-soft);
          color: var(--text-main);
        }

        .swatch {
          width: 10px;
          height: 10px;
          border-radius: 50%;
          box-shadow: 0 0 6px rgba(0, 0, 0, 0.35);
        }

        /* Hero readout */
        .hero-row {
          display: flex;
          align-items: center;
          gap: 14px;
          margin-bottom: 18px;
        }

        .hero-percent {
          font-size: 46px;
          font-weight: 800;
          line-height: 1;
          letter-spacing: -0.03em;
          color: var(--accent);
          font-variant-numeric: tabular-nums;
        }

        .hero-unit {
          font-size: 20px;
          font-weight: 600;
          color: var(--text-muted);
          margin-left: 2px;
        }

        .status-pill {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 7px 14px;
          border-radius: 999px;
          background: var(--bg-tile);
          border: 1px solid var(--border);
          font-size: 13px;
          font-weight: 600;
        }

        .status-dot {
          width: 9px;
          height: 9px;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.25);
          transition: all 0.25s ease;
        }

        .status-dot.on {
          background: var(--accent);
          box-shadow: 0 0 10px var(--accent);
        }

        /* 3 Metric Tiles */
        .tiles-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
          margin-bottom: 16px;
        }

        .tile {
          background: var(--bg-tile);
          border: 1px solid var(--border);
          border-radius: 18px;
          padding: 13px 14px;
          min-width: 0;
        }

        .tile-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 12px;
          color: var(--text-muted);
          margin-bottom: 8px;
        }

        .tile-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.22);
          flex-shrink: 0;
        }

        .tile-dot.on {
          background: var(--accent);
          box-shadow: 0 0 8px var(--accent);
        }

        .tile-value {
          font-size: 21px;
          font-weight: 700;
          line-height: 1.15;
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .tile-sub {
          font-size: 12px;
          color: var(--text-muted);
          margin-top: 5px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        /* Visual LED Strip Stage */
        .strip-stage {
          position: relative;
          height: 108px;
          border-radius: 20px;
          border: 1px solid var(--border);
          background: var(--stage-bg);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 0 22px;
          margin-bottom: 16px;
          cursor: pointer;
          overflow: hidden;
          transition: border-color 0.25s ease;
        }

        .strip-stage:hover {
          border-color: var(--border-strong);
        }

        .light-cone {
          position: absolute;
          top: 32px;
          left: 8%;
          right: 8%;
          height: 68px;
          background: linear-gradient(180deg, var(--accent) 0%, transparent 100%);
          opacity: 0;
          filter: blur(18px);
          pointer-events: none;
          transition: opacity 0.3s ease, background 0.3s ease;
        }

        .led-track {
          position: relative;
          z-index: 1;
          width: 100%;
          height: 16px;
          border-radius: 999px;
          background: var(--led-track-bg);
          border: 1px solid rgba(255, 255, 255, 0.12);
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 0 8px;
          box-shadow: inset 0 1px 4px rgba(0, 0, 0, 0.65);
        }

        .led-node {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.14);
          transition: background 0.25s ease, box-shadow 0.25s ease, opacity 0.25s ease;
        }

        .strip-stage.is-on .led-node {
          background: var(--accent);
          box-shadow: 0 0 8px var(--accent), 0 0 16px var(--accent);
        }

        /* Govee Effects */
        .strip-stage.is-on.effect-rainbow .led-node {
          animation: rainbowWave 3.2s linear infinite;
          animation-delay: calc(var(--i) * -0.18s);
        }

        .strip-stage.is-on.effect-rainbow .light-cone {
          background: linear-gradient(90deg, #ef4444, #f59e0b, #22c55e, #3b82f6, #a855f7, #ef4444);
          animation: rainbowCone 6s linear infinite;
        }

        .strip-stage.is-on.effect-breathe .led-node,
        .strip-stage.is-on.effect-breathe .light-cone {
          animation: breathePulse 3.4s ease-in-out infinite;
        }

        .strip-stage.is-on.effect-fire .led-node {
          animation: fireFlicker 1.1s ease-in-out infinite alternate;
          animation-delay: calc(var(--i) * -0.09s);
        }

        .stage-caption {
          position: relative;
          z-index: 1;
          margin-top: 14px;
          font-size: 12px;
          font-weight: 600;
          color: var(--text-muted);
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .stage-caption strong {
          color: var(--text-main);
        }

        /* Control & Dimmer Card */
        .control-card {
          background: var(--bg-tile);
          border: 1px solid var(--border);
          border-radius: 22px;
          padding: 16px;
        }

        .control-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 14px;
        }

        .control-left {
          display: flex;
          align-items: center;
          gap: 12px;
          min-width: 0;
        }

        .round-toggle {
          width: 48px;
          height: 48px;
          border-radius: 50%;
          border: 1px solid var(--border-strong);
          background: rgba(255, 255, 255, 0.03);
          color: var(--text-muted);
          display: grid;
          place-items: center;
          cursor: pointer;
          flex-shrink: 0;
          transition: all 0.2s ease;
        }

        .round-toggle.is-on {
          border-color: var(--accent);
          background: var(--accent-soft);
          color: var(--accent);
          box-shadow: 0 0 18px var(--accent-soft);
        }

        .round-toggle svg {
          width: 22px;
          height: 22px;
        }

        .control-name {
          font-size: 16px;
          font-weight: 700;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .control-state {
          font-size: 12px;
          color: var(--text-muted);
          margin-top: 2px;
        }

        .control-pct {
          font-size: 20px;
          font-weight: 700;
          font-variant-numeric: tabular-nums;
          flex-shrink: 0;
        }

        .control-pct span {
          font-size: 13px;
          font-weight: 600;
          color: var(--text-muted);
          margin-left: 1px;
        }

        /* Slider */
        .slider-track {
          position: relative;
          height: 52px;
          border-radius: 16px;
          background: var(--track-bg);
          border: 1px solid var(--border);
          overflow: hidden;
          touch-action: none;
          cursor: ew-resize;
          user-select: none;
        }

        .slider-fill {
          position: absolute;
          top: 0;
          left: 0;
          bottom: 0;
          width: 0%;
          background: linear-gradient(90deg, var(--accent-soft) 0%, var(--accent) 100%);
          transition: width 0.08s linear;
        }

        .slider-thumb {
          position: absolute;
          top: 8px;
          bottom: 8px;
          width: 5px;
          border-radius: 999px;
          background: #ffffff;
          box-shadow: 0 0 10px rgba(0, 0, 0, 0.55);
          transform: translateX(-50%);
          left: 0%;
          pointer-events: none;
          opacity: 0;
          transition: opacity 0.2s ease, left 0.08s linear;
        }

        .slider-track.is-on .slider-thumb {
          opacity: 1;
        }

        .footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          border-top: 1px solid var(--border);
          margin-top: 16px;
          padding-top: 12px;
          font-size: 12px;
          color: var(--text-muted);
        }

        .sync-badge {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 4px 11px;
          border-radius: 999px;
          border: 1px solid var(--border);
          background: var(--bg-tile);
          color: var(--text-main);
          font-size: 11px;
          font-weight: 600;
          white-space: nowrap;
        }

        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(-4px); }
          to { opacity: 1; transform: translateY(0); }
        }

        @keyframes rainbowWave {
          0%   { background: #ef4444; box-shadow: 0 0 10px #ef4444; }
          20%  { background: #f59e0b; box-shadow: 0 0 10px #f59e0b; }
          40%  { background: #22c55e; box-shadow: 0 0 10px #22c55e; }
          60%  { background: #3b82f6; box-shadow: 0 0 10px #3b82f6; }
          80%  { background: #a855f7; box-shadow: 0 0 10px #a855f7; }
          100% { background: #ef4444; box-shadow: 0 0 10px #ef4444; }
        }

        @keyframes rainbowCone {
          0%   { filter: blur(18px) hue-rotate(0deg); }
          100% { filter: blur(18px) hue-rotate(360deg); }
        }

        @keyframes breathePulse {
          0%, 100% { opacity: 0.25; }
          50%      { opacity: 1; }
        }

        @keyframes fireFlicker {
          0%   { background: #ef4444; box-shadow: 0 0 8px #ef4444; opacity: 0.65; }
          50%  { background: #f97316; box-shadow: 0 0 12px #f97316; opacity: 1; }
          100% { background: #facc15; box-shadow: 0 0 14px #f59e0b; opacity: 0.85; }
        }

        @media (max-width: 440px) {
          .card { padding: 16px; border-radius: 22px; }
          .tiles-grid { gap: 8px; }
          .tile { padding: 10px 11px; }
          .tile-value { font-size: 18px; }
          .preset-btn { padding: 6px 11px; font-size: 12px; }
          .hero-percent { font-size: 40px; }
        }
      </style>

      <div class="card" id="cardRoot">
        <div class="header-glow-overlay" id="headerGlow"></div>
        <div class="content">
          <div class="header">
            <button class="icon-box" id="headerToggle" title="Ein / Aus">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <rect x="2" y="9" width="20" height="6" rx="3"></rect>
                <circle cx="6.5" cy="12" r="1"></circle>
                <circle cx="10.2" cy="12" r="1"></circle>
                <circle cx="13.8" cy="12" r="1"></circle>
                <circle cx="17.5" cy="12" r="1"></circle>
              </svg>
            </button>
            <div class="title-wrap">
              <div class="title" id="cardTitle">LED Band</div>
              <div class="subtitle" id="cardSubtitle">Govee LED Strip Light</div>
            </div>
          </div>

          <div class="controls-bar">
            <div class="preset-group" id="presetGroup">
              ${presetButtonsHtml}
            </div>
            <button class="gear-btn" id="gearBtn" title="Lichtfarben & Effekte">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="3"></circle>
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 .99-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51.99H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
              </svg>
            </button>
          </div>

          <div class="settings-panel" id="settingsPanel">
            <div class="settings-title">Lichtfarben und Ton</div>

            <div class="settings-group">
              <div class="settings-label">Grundfarben</div>
              <div class="chip-row">${colorButtonsHtml}</div>
            </div>

            <div class="settings-group">
              <div class="settings-label">Weißtöne</div>
              <div class="chip-row">${whiteButtonsHtml}</div>
            </div>

            <div class="settings-group" id="effectsGroup">
              <div class="settings-label">Govee Effekte</div>
              <div class="chip-row">${effectButtonsHtml}</div>
            </div>

            <div class="settings-group" id="lengthGroup">
              <div class="settings-label">LED-Band Länge (für Verbrauch)</div>
              <div class="chip-row">${lengthButtonsHtml}</div>
            </div>
          </div>

          <div class="hero-row">
            <div class="hero-percent"><span id="heroPercent">0</span><span class="hero-unit">%</span></div>
            <div class="status-pill">
              <span class="status-dot" id="heroDot"></span>
              <span id="heroStatus">Aus</span>
            </div>
          </div>

          <div class="tiles-grid">
            <div class="tile">
              <div class="tile-top">
                <span>Status</span>
                <span class="tile-dot" id="tileStatusDot"></span>
              </div>
              <div class="tile-value" id="tileStatusVal">Aus</div>
              <div class="tile-sub" id="tileStatusSub">Standby</div>
            </div>

            <div class="tile" id="tilePowerBox">
              <div class="tile-top">
                <span>Leistung</span>
                <span class="tile-dot" id="tilePowerDot"></span>
              </div>
              <div class="tile-value" id="tilePowerVal">0,0 W</div>
              <div class="tile-sub" id="tilePowerSub">5 m Band</div>
            </div>

            <div class="tile">
              <div class="tile-top">
                <span>Ton</span>
                <span class="tile-dot" id="tileToneDot"></span>
              </div>
              <div class="tile-value" id="tileToneVal">Amber</div>
              <div class="tile-sub" id="tileToneSub">Einzelfarbe</div>
            </div>
          </div>

          <div class="strip-stage" id="stripStage" title="Tippen: Ein / Aus">
            <div class="light-cone" id="lightCone"></div>
            <div class="led-track" id="ledTrack">
              ${ledsHtml}
            </div>
            <div class="stage-caption">
              <strong id="stagePct">0 %</strong>
              <span>·</span>
              <span id="stageLabel">LED Band aus</span>
            </div>
          </div>

          <div class="control-card">
            <div class="control-head">
              <div class="control-left">
                <button class="round-toggle" id="roundToggle" title="Ein / Aus">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M9 18h6"></path>
                    <path d="M10 22h4"></path>
                    <path d="M12 2a7 7 0 0 0-4 12.7c.7.6 1 1.4 1 2.3h6c0-.9.3-1.7 1-2.3A7 7 0 0 0 12 2z"></path>
                  </svg>
                </button>
                <div class="title-wrap">
                  <div class="control-name" id="controlName">LED Band</div>
                  <div class="control-state" id="controlState">Aus</div>
                </div>
              </div>
              <div class="control-pct"><span id="controlPct">0</span><span>%</span></div>
            </div>

            <div class="slider-track" id="sliderTrack">
              <div class="slider-fill" id="sliderFill"></div>
              <div class="slider-thumb" id="sliderThumb"></div>
            </div>
          </div>

          <div class="footer">
            <span>Symbol oder Band tippen: Ein/Aus · Balken ziehen: Dimmen</span>
            <span class="sync-badge" id="syncBadge">✓ Bereit</span>
          </div>
        </div>
      </div>
    `;

    this._bindEvents();
  }

  _bindEvents() {
    const $ = (id) => this.shadowRoot.getElementById(id);

    $("headerToggle").addEventListener("click", () => this._toggleLight());
    $("roundToggle").addEventListener("click", () => this._toggleLight());
    $("stripStage").addEventListener("click", () => this._toggleLight());

    $("gearBtn").addEventListener("click", () => {
      this._settingsOpen = !this._settingsOpen;
      $("settingsPanel").classList.toggle("open", this._settingsOpen);
      $("gearBtn").classList.toggle("active", this._settingsOpen);
    });

    this.shadowRoot.querySelectorAll(".preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = Number(btn.dataset.preset);
        this._setBrightness(val);
      });
    });

    this.shadowRoot.querySelectorAll("[data-white]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = WHITE_PRESETS.find((p) => p.id === btn.dataset.white);
        if (preset) this._setColorPreset(preset);
      });
    });

    this.shadowRoot.querySelectorAll("[data-color]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = BASIC_COLORS.find((p) => p.id === btn.dataset.color);
        if (preset) this._setColorPreset(preset);
      });
    });

    this.shadowRoot.querySelectorAll("[data-effect]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this._setEffect(btn.dataset.effect);
      });
    });

    this.shadowRoot.querySelectorAll("[data-length]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this._setStripLength(Number(btn.dataset.length));
      });
    });

    // Smooth Pointer Dimmer
    const track = $("sliderTrack");
    const calcPct = (clientX) => {
      const rect = track.getBoundingClientRect();
      if (!rect.width) return 0;
      return clamp(Math.round(((clientX - rect.left) / rect.width) * 100), 0, 100);
    };

    const onPointerMove = (e) => {
      if (!this._isDragging) return;
      this._dragPercent = calcPct(e.clientX);
      this._updateView();
    };

    const onPointerUp = (e) => {
      if (!this._isDragging) return;
      this._isDragging = false;
      const finalPct = calcPct(e.clientX);
      this._dragPercent = null;
      track.releasePointerCapture && track.releasePointerCapture(e.pointerId);
      this._setBrightness(finalPct);
      this._updateView();
    };

    track.addEventListener("pointerdown", (e) => {
      this._isDragging = true;
      this._dragPercent = calcPct(e.clientX);
      track.setPointerCapture && track.setPointerCapture(e.pointerId);
      this._updateView();
    });

    track.addEventListener("pointermove", onPointerMove);
    track.addEventListener("pointerup", onPointerUp);
    track.addEventListener("pointercancel", onPointerUp);
  }

  _updateView() {
    if (!this._initialized || !this._config) return;
    this.toggleAttribute("data-light", this._isLightMode());
    const $ = (id) => this.shadowRoot.getElementById(id);
    const stateObj = this._getEntityState();
    const isUnavailable = !stateObj || stateObj.state === "unavailable" || stateObj.state === "unknown";
    const isOn = !isUnavailable && (this._isDragging ? (this._dragPercent || 0) > 0 : stateObj.state === "on");

    const pct = isUnavailable ? 0 : this._getBrightnessPercent(stateObj);
    const { hex, label } = this._getColorInfo(stateObj);
    const activeEffect = this._getActiveEffect(stateObj);
    const effectObj = EFFECT_PRESETS.find((e) => e.id === activeEffect) || EFFECT_PRESETS[0];
    const watts = this._getPowerWatts(stateObj, pct);

    // Dynamic accent & header radial gradient (gets brighter with brightness!)
    const glowStrength = isOn ? 0.14 + (pct / 100) * 0.44 : 0.04;
    this.style.setProperty("--accent", hex);
    this.style.setProperty("--accent-soft", hexToRgba(hex, isOn ? 0.22 : 0.1));
    this.style.setProperty("--accent-glow", hexToRgba(hex, glowStrength));
    this.style.setProperty("--glow-opacity", isOn ? (0.12 + (pct / 100) * 0.42).toFixed(2) : "0.04");

    // Titles
    const title = this._config.name || (stateObj && stateObj.attributes && stateObj.attributes.friendly_name) || "LED Band";
    $("cardTitle").textContent = title;
    $("cardSubtitle").textContent = this._config.subtitle || "Govee LED Strip Light";
    $("controlName").textContent = title;

    // Visibility toggles
    $("effectsGroup").style.display = this._config.show_effects === false ? "none" : "";
    $("tilePowerBox").style.display = this._config.show_power === false ? "none" : "";

    // Header icon & round toggle state
    $("headerToggle").classList.toggle("is-on", isOn);
    $("roundToggle").classList.toggle("is-on", isOn);

    // Hero
    $("heroPercent").textContent = String(pct);
    $("heroDot").classList.toggle("on", isOn);
    if (isUnavailable) {
      $("heroStatus").textContent = "Nicht erreichbar";
    } else if (!isOn) {
      $("heroStatus").textContent = "Aus";
    } else if (activeEffect !== "none") {
      $("heroStatus").textContent = `Ein · Effekt: ${effectObj.label}`;
    } else if (pct < 95) {
      $("heroStatus").textContent = "Ein · Gedimmt";
    } else {
      $("heroStatus").textContent = "Ein · Voll";
    }

    // 3 Tiles
    $("tileStatusDot").classList.toggle("on", isOn);
    $("tileStatusVal").textContent = isUnavailable ? "—" : isOn ? "Ein" : "Aus";
    $("tileStatusSub").textContent = isUnavailable
      ? "Offline"
      : !isOn
      ? "Standby"
      : activeEffect !== "none"
      ? effectObj.label
      : pct < 95
      ? "Gedimmt"
      : "100 % aktiv";

    $("tilePowerDot").classList.toggle("on", isOn && watts > 0);
    $("tilePowerVal").textContent = `${watts.toFixed(1).replace(".", ",")} W`;
    $("tilePowerSub").textContent = this._config.power_entity
      ? "Sensorwert"
      : `${this._stripLength} m Band`;

    $("tileToneDot").classList.toggle("on", isOn);
    $("tileToneVal").textContent = activeEffect !== "none" ? effectObj.label : label;
    $("tileToneSub").textContent = activeEffect !== "none" ? "Govee Effekt" : "Einzelfarbe";

    // LED Strip Stage
    const stage = $("stripStage");
    stage.classList.toggle("is-on", isOn);
    stage.classList.remove("effect-rainbow", "effect-breathe", "effect-fire");
    if (isOn && activeEffect !== "none") {
      stage.classList.add(`effect-${activeEffect}`);
    }

    const coneOpacity = isOn ? clamp(0.14 + (pct / 100) * 0.56, 0.14, 0.72) : 0;
    $("lightCone").style.opacity = coneOpacity.toFixed(2);
    $("stagePct").textContent = `${pct} %`;
    $("stageLabel").textContent = !isOn
      ? "LED Band aus"
      : activeEffect !== "none"
      ? `Effekt: ${effectObj.label}`
      : label;

    // Control & slider
    $("controlPct").textContent = String(pct);
    $("controlState").textContent = isUnavailable
      ? "Nicht erreichbar"
      : isOn
      ? activeEffect !== "none"
        ? `Ein · ${effectObj.label}`
        : `Ein · ${label}`
      : "Aus";

    const track = $("sliderTrack");
    track.classList.toggle("is-on", isOn);
    $("sliderFill").style.width = `${pct}%`;
    $("sliderThumb").style.left = `${clamp(pct, 2, 98)}%`;

    // Active presets highlight
    this.shadowRoot.querySelectorAll(".preset-btn").forEach((btn) => {
      const pVal = Number(btn.dataset.preset);
      const match = pVal === 0 ? !isOn : isOn && Math.abs(pct - pVal) <= 3;
      btn.classList.toggle("active", match);
    });

    // Active chips highlight
    this.shadowRoot.querySelectorAll("[data-white]").forEach((btn) => {
      btn.classList.toggle("active", activeEffect === "none" && label.toLowerCase() === btn.dataset.white);
    });
    this.shadowRoot.querySelectorAll("[data-color]").forEach((btn) => {
      const preset = BASIC_COLORS.find((p) => p.id === btn.dataset.color);
      btn.classList.toggle("active", activeEffect === "none" && preset && label === preset.label);
    });
    this.shadowRoot.querySelectorAll("[data-effect]").forEach((btn) => {
      btn.classList.toggle("active", activeEffect === btn.dataset.effect);
    });
    this.shadowRoot.querySelectorAll("[data-length]").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.length) === this._stripLength);
    });

    // Sync badge
    $("syncBadge").textContent = isUnavailable ? "! Offline" : "✓ Synchron";
  }
}

class ModernLedStripEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = null;
    this._built = false;
  }

  set hass(hass) {
    this._hass = hass;
  }

  setConfig(config) {
    this._config = { ...config };
    this._build();
    this._sync();
  }

  _emit(patch) {
    this._config = { ...this._config, ...patch };
    this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config } }));
  }

  _build() {
    if (this._built) return;
    this.shadowRoot.innerHTML = `
      <style>
        .w { display: flex; flex-direction: column; gap: 10px; }
        .g2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        .r { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 0.85rem; }
        input[type=text], input[type=number] {
          width: 100%; box-sizing: border-box; padding: 8px 10px; border-radius: 10px;
          border: 1px solid var(--divider-color, #cbd5e1);
          background: var(--card-background-color, #ffffff);
          color: var(--primary-text-color, #111827); font-size: 0.88rem;
        }
        .h { font-size: 0.74rem; color: var(--secondary-text-color, #6b7280); }
      </style>
      <div class="w">
        <input id="entity" type="text" placeholder="Entitaet: light.govee_led_strip">
        <input id="name" type="text" placeholder="Titel: LED Band">
        <input id="subtitle" type="text" placeholder="Untertitel: Govee LED Strip Light">
        <div class="g2">
          <input id="strip_length" type="number" min="1" max="30" step="0.5" placeholder="Bandlaenge m">
          <input id="watt_per_meter" type="number" min="0" max="30" step="0.1" placeholder="Watt pro m">
        </div>
        <input id="power_entity" type="text" placeholder="optional: Leistungssensor">
        <input id="accent_color" type="text" placeholder="Akzentfarbe #f59e0b">
        <div class="r"><span class="h">Effekt-Auswahl zeigen</span><input id="show_effects" type="checkbox"></div>
        <div class="r"><span class="h">Leistungskachel zeigen</span><input id="show_power" type="checkbox"></div>
      </div>`;
    const text = (id, key, num) => {
      this.shadowRoot.getElementById(id).addEventListener("change", (e) => {
        const v = e.target.value;
        this._emit({ [key]: num ? (v === "" ? null : Number(v)) : v });
      });
    };
    text("entity", "entity");
    text("name", "name");
    text("subtitle", "subtitle");
    text("strip_length", "strip_length", true);
    text("watt_per_meter", "watt_per_meter", true);
    text("power_entity", "power_entity");
    text("accent_color", "accent_color");
    const box = (id, key) => {
      this.shadowRoot.getElementById(id).addEventListener("change", (e) => {
        this._emit({ [key]: e.target.checked });
      });
    };
    box("show_effects", "show_effects");
    box("show_power", "show_power");
    this._built = true;
  }

  _sync() {
    if (!this._config || !this._built) return;
    const c = this._config;
    const set = (id, v) => { const el = this.shadowRoot.getElementById(id); if (el) el.value = v == null ? "" : v; };
    set("entity", c.entity);
    set("name", c.name);
    set("subtitle", c.subtitle);
    set("strip_length", c.strip_length == null ? 5 : c.strip_length);
    set("watt_per_meter", c.watt_per_meter == null ? 3.6 : c.watt_per_meter);
    set("power_entity", c.power_entity);
    set("accent_color", c.accent_color || "#f59e0b");
    this.shadowRoot.getElementById("show_effects").checked = c.show_effects !== false;
    this.shadowRoot.getElementById("show_power").checked = c.show_power !== false;
  }
}

if (!customElements.get("modern-led-strip-editor")) {
  customElements.define("modern-led-strip-editor", ModernLedStripEditor);
}

if (!customElements.get("modern-led-strip")) {
  customElements.define("modern-led-strip", ModernLedStripCard);
}

window.customCards = window.customCards || [];
window.customCards.push({
  type: "modern-led-strip",
  name: "Modern LED Strip Card",
  description: "Einzelschalter im modernen Amber-Stil mit LED-Band-Grafik, Govee-Effekten, Grundfarben & Verbrauchsrechner.",
  preview: true,
});
