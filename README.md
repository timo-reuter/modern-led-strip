# Modern LED Strip Card

Eigenständige Home Assistant Lovelace Card für **LED-Bänder** (optimiert für Govee LED Strip Lights) im Stil der Modern-Karten.

![Modern LED Strip Card – dunkles Design](modern-led-strip-dunkel.png)

## Features

- **Kopf mit Farbverlauf** – der Schein oben links folgt der aktiven Lichtfarbe und wird mit der Helligkeit heller
- **LED-Band-Grafik** – zeigt die LEDs mit Lichtkegel in der gewählten Farbe/Helligkeit; Tippen schaltet ein/aus
- **Schnellwahl** – `Aus`, `10 %`, `45 %`, `100 %` (per YAML anpassbar)
- **Drei Status-Kacheln** – Status, Leistung (aus Bandlänge berechnet oder Leistungssensor) und Ton/Effekt
- **Einstellungen** (Zahnrad) – Grundfarben, Weißtöne, Govee-Effekte, Bandlänge
- **Dimmer** – Balken per Touch/Maus ziehen, mit direkter Rückmeldung
- **Hell/Dunkel** – automatisch aus dem Home-Assistant-Theme, per `theme: light|dark|auto` überschreibbar
- **Editor** – alle Felder auch in der UI einstellbar

## Installation (HACS)

1. HACS → Integrationen → Drei Punkte → Benutzerdefinierte Repositories
2. `https://github.com/timo-reuter/modern-led-strip` als **Dashboard** hinzufügen
3. Installieren, Erklärung **modern-led-strip.js** (Typ: Lovelace / Dashboard-Karte)

## Beispielkonfiguration

```yaml
type: custom:modern-led-strip
entity: light.govee_led_strip
name: LED Band
subtitle: Govee LED Strip Light
strip_length: 5
watt_per_meter: 3.6
show_effects: true
show_power: true
presets:
  - 0
  - 10
  - 45
  - 100
```

## Konfigurationsfelder

| Feld | Typ | Standard | Bedeutung |
| --- | --- | --- | --- |
| `entity` | string | – | Pflicht: Licht-Entität |
| `name` | string | `LED Band` | Titel der Karte |
| `subtitle` | string | `Govee LED Strip Light` | Untertitel |
| `strip_length` | number | `5` | Bandlänge in Metern (für die Leistungsberechnung) |
| `watt_per_meter` | number | `3.6` | Watt pro Meter |
| `power_entity` | string | – | optionaler Leistungssensor |
| `show_effects` | bool | `true` | Effekt-Auswahl im Panel zeigen |
| `show_power` | bool | `true` | Leistungskachel zeigen |
| `presets` | list | `[0, 10, 45, 100]` | Schnellwahl-Buttons (Prozent) |
| `accent_color` | string | `#f59e0b` | Akzentfarbe, solange keine Lichtfarbe bekannt ist |
| `theme` | string | `auto` | `auto`, `light` oder `dark` |

## Lizenz

MIT – siehe [LICENSE](LICENSE)
