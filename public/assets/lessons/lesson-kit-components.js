/* PageLM config-driven component engine.
   Mounts the 100+ catalog components declared as:
   <section data-pl="component-id">
     <script type="application/json" class="pl-config">{...}</script>
   </section>
   Depends on window.PL from lesson-kit.js (loaded first). */
'use strict';
(() => {
  const PL = window.PL;
  if (!PL || typeof PL.on_mount !== 'function') return;

  const doc = document;
  const h = (tag, attrs, ...children) => {
    const node = doc.createElement(tag);
    if (attrs) {
      for (const [key, value] of Object.entries(attrs)) {
        if (value === undefined || value === null || value === false) continue;
        if (key === 'class') node.className = value;
        else if (key === 'text') node.textContent = value;
        else if (key === 'style' && typeof value === 'object') Object.assign(node.style, value);
        else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
        else if (value === true) node.setAttribute(key, '');
        else node.setAttribute(key, String(value));
      }
    }
    for (const child of children.flat(Infinity)) {
      if (child === undefined || child === null || child === false) continue;
      node.append(child && child.nodeType ? child : doc.createTextNode(String(child)));
    }
    return node;
  };
  const clamp = PL.clamp;
  const f = (value, digits = 2) => PL.format(Number(value), digits);
  const sci = (value, digits = 2) => {
    if (!Number.isFinite(value)) return '—';
    if (value === 0) return '0';
    const exponent = Math.floor(Math.log10(Math.abs(value)));
    const mantissa = value / Math.pow(10, exponent);
    return `${f(mantissa, digits)} × 10^${exponent}`;
  };
  const titleize = id => id.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
  const list = value => Array.isArray(value) ? value : [];
  const text_of = (item, keys = ['text', 'name', 'label', 'title']) => {
    if (typeof item === 'string') return item;
    if (!item || typeof item !== 'object') return '';
    for (const key of keys) if (typeof item[key] === 'string' && item[key].trim()) return item[key].trim();
    return '';
  };
  const shuffle = items => {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
  const normalize = value => String(value ?? '').toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();

  const read_config = container => {
    const script = container.querySelector('script.pl-config, script[data-pl-config]')
      || container.querySelector('script[type="application/json"]');
    if (script) {
      try { return JSON.parse(script.textContent || '{}'); } catch { return null; }
    }
    const attr = container.getAttribute('data-config');
    if (attr) { try { return JSON.parse(attr); } catch { return null; } }
    return null;
  };

  const add_feedback = (body, text = '') => h('p', { class: 'pl-kit-feedback', role: 'status', 'aria-live': 'polite', text });
  const add_actions = (body, ...buttons) => {
    const row = h('div', { class: 'pl-kit-actions' }, ...buttons);
    body.append(row);
    return row;
  };
  const make_button = (label, primary = false) => h('button', { type: 'button', class: primary ? 'pl-btn primary' : 'pl-btn', text: label });

  /* ------------------------------------------------------------------ */
  /* Controls and output shell                                           */
  /* ------------------------------------------------------------------ */

  const field = (spec, initial) => {
    const input = h('input', {
      type: 'range', min: spec.min, max: spec.max, step: spec.step, value: initial,
      'aria-label': spec.label
    });
    const out = h('output', { text: `${f(initial, spec.digits ?? 2)}${spec.unit ? ' ' + spec.unit : ''}` });
    const wrap = h('div', { class: 'pl-field pl-kit-field' },
      h('div', { class: 'pl-field-head' }, h('label', { text: spec.label }), out),
      input);
    const show = () => {
      const value = Number(input.value);
      out.textContent = `${f(value, spec.digits ?? (spec.step < 1 ? 2 : 0))}${spec.unit ? ' ' + spec.unit : ''}`;
    };
    input.addEventListener('input', show);
    return { spec, input, out, wrap, show };
  };

  const create_controls = (specs, overrides) => {
    const values = overrides && typeof overrides === 'object' ? overrides : {};
    const fields = specs.map(spec => {
      const raw = Number(values[spec.key]);
      const initial = Number.isFinite(raw) ? clamp(raw, spec.min, spec.max) : spec.value;
      return field(spec, initial);
    });
    const wrap = h('div', { class: 'pl-kit-controls' }, ...fields.map(item => item.wrap));
    const by_key = new Map(fields.map(item => [item.spec.key, item]));
    const inputs = fields.map(item => item.input);
    const on_input = fn => inputs.forEach(input => input.addEventListener('input', fn));
    return {
      wrap, fields, on_input,
      get(key) { return Number(by_key.get(key)?.input.value ?? 0); },
      values() { return Object.fromEntries(fields.map(item => [item.spec.key, Number(item.input.value)])); },
      reset() {
        for (const item of fields) { item.input.value = item.input.defaultValue; item.show(); }
      },
      input(key) { return by_key.get(key)?.input; }
    };
  };

  const c = (key, label, min, max, step, value, unit = '') => ({ key, label, min, max, step, value, unit, digits: step < 1 ? 2 : 0 });

  const render_kpis = (host, items) => {
    host.replaceChildren();
    for (const item of items) {
      const [label, value, note] = Array.isArray(item) ? item : [item.label, item.value, item.note];
      host.append(h('div', { class: 'pl-kpi' },
        h('span', { text: label }),
        h('strong', { text: value }),
        ...(note ? [h('small', { text: note })] : [])));
    }
  };
  const set_meter = (bar, fraction, label) => {
    const pct = clamp(Number.isFinite(fraction) ? fraction : 0, 0, 1) * 100;
    bar.style.width = `${pct}%`;
    if (label) bar.parentElement.setAttribute('aria-label', label);
    else bar.parentElement.removeAttribute('aria-label');
  };

  /* ------------------------------------------------------------------ */
  /* Numerical labs                                                      */
  /* ------------------------------------------------------------------ */

  const NUMERIC = {
    'slope-lab': {
      controls: [c('rise', 'Rise', 0, 10, 0.5, 2, 'm'), c('run', 'Run', 1, 10, 0.5, 4, 'm')],
      compute(v) {
        const m = v.rise / v.run, angle = Math.atan(m) * 180 / Math.PI;
        return {
          formula: `gradient = rise / run = ${f(v.rise)} / ${f(v.run)} = ${f(m)}`,
          kpis: [['Gradient', f(m), `${f(v.rise)} m per ${f(v.run)} m`], ['Angle', `${f(angle, 1)}°`, 'angle above horizontal'], ['Rise : run', `1 : ${f(v.run / (v.rise || 1), 2)}`, 'relative change']],
          why: `For every ${f(v.run)} m across, the line rises ${f(v.rise)} m. Doubling the run at the same rise halves the gradient and flattens the angle.`,
          meter: [m / 5, `Gradient ${f(m)}`]
        };
      }
    },
    'ohms-law': {
      controls: [c('voltage', 'Voltage', 0, 24, 1, 12, 'V'), c('resistance', 'Resistance', 1, 100, 1, 12, 'Ω')],
      compute(v) {
        const i = v.voltage / v.resistance, p = v.voltage * i;
        return {
          formula: `I = V / R = ${f(v.voltage)} / ${f(v.resistance)} = ${f(i, 3)} A`,
          kpis: [['Current', `${f(i, 3)} A`, 'V ÷ R'], ['Power', `${f(p, 2)} W`, 'V × I'], ['Conductance', `${f(1 / v.resistance, 3)} S`, '1 ÷ R']],
          why: `At ${f(v.voltage)} V across ${f(v.resistance)} Ω, each extra ohm lowers the current. Doubling voltage doubles current when resistance stays fixed.`,
          meter: [i / 12, `Current ${f(i, 3)} A`]
        };
      }
    },
    'density-lab': {
      controls: [c('mass', 'Mass', 1, 1000, 10, 250, 'g'), c('volume', 'Volume', 10, 1000, 10, 100, 'cm³')],
      compute(v) {
        const density = v.mass / v.volume;
        return {
          formula: `density = mass / volume = ${f(v.mass)} / ${f(v.volume)} = ${f(density, 3)} g/cm³`,
          kpis: [['Density', `${f(density, 3)} g/cm³`, 'mass ÷ volume'], ['In water', density > 1 ? 'Sinks' : density < 1 ? 'Floats' : 'Neutral', 'water = 1 g/cm³'], ['Mass of 1 L', `${f(density * 1000, 0)} g`, 'same density']],
          why: `This sample is ${density > 1 ? 'denser' : density < 1 ? 'less dense' : 'equally dense'} than water (1 g/cm³), so it ${density > 1 ? 'sinks' : density < 1 ? 'floats' : 'stays suspended'}. Packing the same mass into less volume raises density.`,
          meter: [density / 5, `Density ${f(density, 3)} g/cm³`]
        };
      }
    },
    'force-lab': {
      controls: [c('force', 'Net force', 0, 200, 1, 20, 'N'), c('mass', 'Mass', 1, 50, 1, 5, 'kg')],
      compute(v) {
        const a = v.force / v.mass;
        return {
          formula: `a = F / m = ${f(v.force)} / ${f(v.mass)} = ${f(a, 2)} m/s²`,
          kpis: [['Acceleration', `${f(a, 2)} m/s²`, 'net force ÷ mass'], ['Mass', `${f(v.mass)} kg`, 'inertia'], ['Force per kg', `${f(a, 2)} N/kg`, 'same value']],
          why: `A ${f(v.force)} N net force on ${f(v.mass)} kg gives ${f(a, 2)} m/s². Adding mass reduces acceleration; adding force increases it in direct proportion.`,
          meter: [a / 20, `Acceleration ${f(a, 2)} m/s²`]
        };
      }
    },
    'kinetic-energy': {
      controls: [c('mass', 'Mass', 0.5, 50, 0.5, 2, 'kg'), c('speed', 'Speed', 0, 30, 0.5, 5, 'm/s')],
      compute(v) {
        const e = 0.5 * v.mass * v.speed * v.speed;
        return {
          formula: `KE = ½ m v² = 0.5 × ${f(v.mass)} × ${f(v.speed)}² = ${f(e, 1)} J`,
          kpis: [['Kinetic energy', `${f(e, 1)} J`, '½mv²'], ['Momentum', `${f(v.mass * v.speed, 1)} kg·m/s`, 'mv'], ['If speed doubles', `${f(e * 4, 1)} J`, 'energy × 4']],
          why: `Kinetic energy grows with the square of speed: doubling speed multiplies energy by four, while doubling mass only doubles it.`,
          meter: [e / 2250, `Kinetic energy ${f(e, 1)} J`]
        };
      }
    },
    'potential-energy': {
      controls: [c('mass', 'Mass', 1, 100, 1, 10, 'kg'), c('height', 'Height', 0, 50, 1, 5, 'm')],
      compute(v) {
        const e = v.mass * 9.8 * v.height;
        return {
          formula: `PE = m g h = ${f(v.mass)} × 9.8 × ${f(v.height)} = ${f(e, 1)} J`,
          kpis: [['Potential energy', `${f(e, 1)} J`, 'mgh'], ['Weight', `${f(v.mass * 9.8, 1)} N`, 'mg'], ['Height for 1000 J', `${f(1000 / (v.mass * 9.8), 1)} m`, 'at this mass']],
          why: `Lifting ${f(v.mass)} kg by ${f(v.height)} m stores ${f(e, 1)} J of gravitational potential energy. Raising either mass or height increases the stored energy linearly.`,
          meter: [e / 49000, `Potential energy ${f(e, 1)} J`]
        };
      }
    },
    'ideal-gas': {
      controls: [c('moles', 'Amount', 0.1, 5, 0.1, 1, 'mol'), c('temperature', 'Temperature', 200, 1000, 10, 300, 'K'), c('volume', 'Volume', 1, 50, 1, 10, 'L')],
      compute(v) {
        const kpa = v.moles * 8.314 * v.temperature / v.volume;
        return {
          formula: `P = nRT / V = ${f(v.moles, 1)} × 8.314 × ${f(v.temperature, 0)} / ${f(v.volume, 0)} = ${f(kpa, 1)} kPa`,
          kpis: [['Pressure', `${f(kpa, 1)} kPa`, 'nRT ÷ V'], ['Atmospheres', `${f(kpa / 101.325, 2)} atm`, '÷ 101.325'], ['Pressure', `${f(kpa, 0)} Pa`, '× 1000']],
          why: `Heating the gas raises pressure proportionally to absolute temperature; expanding the volume lowers pressure. Temperature must be in kelvin.`,
          meter: [kpa / 5000, `Pressure ${f(kpa, 1)} kPa`]
        };
      }
    },
    'dilution-lab': {
      controls: [c('stock', 'Stock concentration', 0.1, 5, 0.1, 1, 'M'), c('stock_volume', 'Stock volume', 1, 100, 1, 10, 'mL'), c('final_volume', 'Final volume', 10, 500, 10, 100, 'mL')],
      compute(v) {
        const final_volume = Math.max(v.final_volume, v.stock_volume);
        const final_c = v.stock * v.stock_volume / final_volume;
        return {
          formula: `C₂ = C₁V₁ / V₂ = ${f(v.stock, 1)} × ${f(v.stock_volume)} / ${f(final_volume)} = ${f(final_c, 3)} M`,
          kpis: [['Final concentration', `${f(final_c, 3)} M`, 'C₁V₁ = C₂V₂'], ['Dilution factor', `${f(final_volume / v.stock_volume, 2)}×`, 'V₂ ÷ V₁'], ['Added solvent', `${f(final_volume - v.stock_volume)} mL`, 'to final volume']],
          why: `The same amount of solute is spread through a larger volume. A ${f(final_volume / v.stock_volume, 2)}-fold dilution divides concentration by the same factor.`,
          meter: [final_c / 5, `Final concentration ${f(final_c, 3)} M`]
        };
      }
    },
    'ph-explorer': {
      controls: [c('ph', 'pH', 0, 14, 0.1, 7)],
      compute(v) {
        const h_ion = Math.pow(10, -v.ph), oh = Math.pow(10, -(14 - v.ph));
        const label = v.ph < 7 ? 'Acidic' : v.ph > 7 ? 'Basic' : 'Neutral';
        return {
          formula: `[H⁺] = 10^(−pH) = 10^(−${f(v.ph, 1)}) = ${sci(h_ion)} M`,
          kpis: [['Character', label, `pH ${f(v.ph, 1)}`], ['[H⁺]', `${sci(h_ion)} M`, 'hydrogen ions'], ['[OH⁻]', `${sci(oh)} M`, 'hydroxide ions']],
          why: `Each one-unit drop in pH multiplies hydrogen-ion concentration by ten. At pH 7 the two ion concentrations are equal and the solution is neutral at 25 °C.`,
          meter: [v.ph / 14, `pH ${f(v.ph, 1)}`]
        };
      }
    },
    'half-life-lab': {
      controls: [c('initial', 'Initial amount', 1, 1000, 1, 100, 'g'), c('lives', 'Elapsed half-lives', 0, 10, 0.5, 3)],
      compute(v) {
        const remaining = v.initial * Math.pow(0.5, v.lives);
        return {
          formula: `N = N₀ × (½)^n = ${f(v.initial)} × (½)^${f(v.lives, 1)} = ${f(remaining, 2)} g`,
          kpis: [['Remaining', `${f(remaining, 2)} g`, 'after n half-lives'], ['Decayed', `${f(v.initial - remaining, 2)} g`, 'initial − remaining'], ['Percent remaining', `${f(remaining / v.initial * 100, 2)}%`, 'fraction of N₀']],
          why: `Every half-life cuts the remaining sample in half regardless of how much is left. After ${f(v.lives, 1)} half-lives, ${f(remaining / v.initial * 100, 1)}% of the original atoms remain.`,
          meter: [remaining / v.initial, `${f(remaining / v.initial * 100, 1)}% remaining`]
        };
      }
    },
    'compound-interest': {
      controls: [c('principal', 'Principal', 100, 10000, 100, 1000, '$'), c('rate', 'Annual rate', 0, 20, 0.5, 5, '%'), c('years', 'Years', 0, 40, 1, 10, 'yr')],
      compute(v) {
        const balance = v.principal * Math.pow(1 + v.rate / 100, v.years), interest = balance - v.principal;
        return {
          formula: `A = P(1 + r)^t = ${f(v.principal, 0)} × (1 + ${f(v.rate, 1)}%)^${f(v.years, 0)} = $${f(balance, 2)}`,
          kpis: [['Balance', `$${f(balance, 2)}`, 'compounded yearly'], ['Interest earned', `$${f(interest, 2)}`, 'A − P'], ['Growth multiple', `${f(balance / v.principal, 2)}×`, 'A ÷ P']],
          why: `Each year applies the rate to the previous balance, so earlier interest earns its own interest. Extending the time grows the balance faster than raising the rate by the same proportion.`,
          meter: [clamp((balance - v.principal) / (balance || 1), 0, 1), `Growth multiple ${f(balance / v.principal, 2)}×`]
        };
      }
    },
    'probability-lab': {
      controls: [c('favourable', 'Favourable outcomes', 1, 20, 1, 1), c('total', 'Total outcomes', 2, 40, 1, 6)],
      compute(v) {
        const total = Math.max(v.total, v.favourable);
        const p = v.favourable / total;
        return {
          formula: `P = favourable / total = ${f(v.favourable, 0)} / ${f(total, 0)} = ${f(p, 3)}`,
          kpis: [['Probability', `${f(p, 3)}`, `${f(p * 100, 1)}%`], ['Odds in favour', `${f(v.favourable, 0)} : ${f(total - v.favourable, 0)}`, 'favourable : not'], ['Complement', `${f(1 - p, 3)}`, '1 − P']],
          why: `When every outcome is equally likely, probability is the ratio of favourable outcomes to all outcomes. The probability can never exceed 1.`,
          meter: [p, `Probability ${f(p, 3)}`]
        };
      }
    },
    'speed-lab': {
      controls: [c('distance', 'Distance', 1, 500, 1, 100, 'km'), c('time', 'Time', 0.5, 20, 0.5, 2, 'h')],
      compute(v) {
        const speed = v.distance / v.time, pace = 60 / speed;
        return {
          formula: `speed = distance / time = ${f(v.distance)} km / ${f(v.time, 1)} h = ${f(speed, 1)} km/h`,
          kpis: [['Speed', `${f(speed, 1)} km/h`, 'distance ÷ time'], ['Pace', `${f(pace, 1)} min/km`, '60 ÷ speed'], ['Speed', `${f(speed / 3.6, 2)} m/s`, '÷ 3.6']],
          why: `Covering ${f(v.distance)} km in ${f(v.time, 1)} h averages ${f(speed, 1)} km/h. At a fixed distance, taking more time lowers the average speed.`,
          meter: [speed / 500, `Speed ${f(speed, 1)} km/h`]
        };
      }
    },
    'momentum-lab': {
      controls: [c('mass', 'Mass', 0.1, 100, 0.1, 5, 'kg'), c('velocity', 'Velocity', 0, 50, 0.5, 10, 'm/s')],
      compute(v) {
        const p = v.mass * v.velocity, e = 0.5 * v.mass * v.velocity * v.velocity;
        return {
          formula: `p = m v = ${f(v.mass, 1)} × ${f(v.velocity, 1)} = ${f(p, 1)} kg·m/s`,
          kpis: [['Momentum', `${f(p, 1)} kg·m/s`, 'mv'], ['Kinetic energy', `${f(e, 1)} J`, '½mv²'], ['Doubling speed', `${f(p * 2, 1)} kg·m/s`, 'momentum × 2']],
          why: `Momentum is proportional to both mass and velocity, while kinetic energy grows with velocity squared. Doubling speed doubles momentum but quadruples kinetic energy.`,
          meter: [p / 5000, `Momentum ${f(p, 1)} kg·m/s`]
        };
      }
    },
    'wave-speed-lab': {
      controls: [c('frequency', 'Frequency', 0.1, 100, 0.1, 2, 'Hz'), c('wavelength', 'Wavelength', 0.1, 20, 0.1, 3, 'm')],
      compute(v) {
        const speed = v.frequency * v.wavelength, period = 1 / v.frequency;
        return {
          formula: `v = f λ = ${f(v.frequency, 1)} × ${f(v.wavelength, 1)} = ${f(speed, 1)} m/s`,
          kpis: [['Wave speed', `${f(speed, 1)} m/s`, 'f × λ'], ['Period', `${f(period, 3)} s`, '1 ÷ f'], ['Frequency', `${f(v.frequency, 1)} Hz`, 'cycles per second']],
          why: `A wave travels one wavelength in one period. Increasing either frequency or wavelength raises the speed of the wave.`,
          meter: [speed / 2000, `Wave speed ${f(speed, 1)} m/s`]
        };
      }
    },
    'lens-lab': {
      controls: [c('object', 'Object distance', 5, 100, 1, 30, 'cm'), c('focal', 'Focal length', 5, 50, 1, 10, 'cm')],
      compute(v) {
        if (Math.abs(v.object - v.focal) < 0.001) {
          return {
            formula: `1/f = 1/dₒ + 1/dᵢ → rays leave parallel; image forms at infinity`,
            kpis: [['Image distance', '∞', 'no finite image'], ['Magnification', '—', 'unbounded'], ['Image', 'No image', 'object at focal point']],
            why: `When the object sits exactly at the focal point, refracted rays leave parallel and never meet, so no finite image forms.`,
            meter: [1, 'Image at infinity']
          };
        }
        const di = v.focal * v.object / (v.object - v.focal);
        const m = -di / v.object;
        const virtual = di < 0;
        return {
          formula: `1/dᵢ = 1/f − 1/dₒ = 1/${f(v.focal)} − 1/${f(v.object)} → dᵢ = ${f(di, 1)} cm`,
          kpis: [['Image distance', `${f(di, 1)} cm`, virtual ? 'same side (virtual)' : 'opposite side (real)'], ['Magnification', `${f(m, 2)}×`, Math.abs(m) > 1 ? 'enlarged' : 'reduced'], ['Image type', virtual ? 'Virtual, upright' : 'Real, inverted', 'thin-lens model']],
          why: `With the object ${v.object > v.focal ? 'beyond' : 'inside'} the focal length, the lens forms a ${virtual ? 'virtual, upright' : 'real, inverted'} image at ${f(Math.abs(di), 1)} cm. Moving the object closer to the focal point pushes the image farther away.`,
          meter: [clamp(Math.abs(m) / 5, 0, 1), `Magnification ${f(Math.abs(m), 2)}×`]
        };
      }
    },
    'torque-lab': {
      controls: [c('force', 'Force', 0, 500, 5, 50, 'N'), c('arm', 'Lever arm', 0.1, 5, 0.1, 1, 'm')],
      compute(v) {
        const torque = v.force * v.arm;
        return {
          formula: `τ = F × r = ${f(v.force, 0)} × ${f(v.arm, 1)} = ${f(torque, 1)} N·m`,
          kpis: [['Torque', `${f(torque, 1)} N·m`, 'force × lever arm'], ['Lever arm', `${f(v.arm, 1)} m`, 'distance from pivot'], ['At 2× arm', `${f(torque * 2, 1)} N·m`, 'same force']],
          why: `Torque measures a force's turning effect about a pivot. Doubling the lever arm doubles torque without changing the force applied.`,
          meter: [torque / 2500, `Torque ${f(torque, 1)} N·m`]
        };
      }
    },
    'pressure-lab': {
      controls: [c('force', 'Force', 0, 1000, 10, 200, 'N'), c('area', 'Area', 0.01, 5, 0.01, 0.5, 'm²')],
      compute(v) {
        const p = v.force / v.area;
        return {
          formula: `P = F / A = ${f(v.force, 0)} / ${f(v.area, 2)} = ${f(p, 1)} Pa`,
          kpis: [['Pressure', `${f(p, 1)} Pa`, 'force ÷ area'], ['Pressure', `${f(p / 1000, 2)} kPa`, '÷ 1000'], ['Force per cm²', `${f(p / 10000, 2)} N`, 'at this pressure']],
          why: `The same force spread over a smaller area produces higher pressure. Halving the contact area doubles the pressure.`,
          meter: [clamp(p / 50000, 0, 1), `Pressure ${f(p, 1)} Pa`]
        };
      }
    },
    'molarity-lab': {
      controls: [c('moles', 'Solute amount', 0.01, 5, 0.01, 0.5, 'mol'), c('volume', 'Solution volume', 0.1, 5, 0.1, 1, 'L')],
      compute(v) {
        const m = v.moles / v.volume;
        return {
          formula: `M = n / V = ${f(v.moles, 2)} mol / ${f(v.volume, 1)} L = ${f(m, 3)} M`,
          kpis: [['Molarity', `${f(m, 3)} M`, 'moles ÷ litres'], ['Millimolar', `${f(m * 1000, 1)} mM`, '× 1000'], ['Moles in 250 mL', `${f(m * 0.25, 3)} mol`, 'same concentration']],
          why: `Molarity is the amount of solute per litre of solution. Dissolving the same moles in more solvent lowers the concentration.`,
          meter: [clamp(m / 5, 0, 1), `Molarity ${f(m, 3)} M`]
        };
      }
    },
    'rectangle-lab': {
      controls: [c('width', 'Width', 1, 50, 1, 8, 'm'), c('height', 'Height', 1, 50, 1, 5, 'm')],
      compute(v) {
        const area = v.width * v.height, perimeter = 2 * (v.width + v.height), diagonal = Math.hypot(v.width, v.height);
        return {
          formula: `A = w × h = ${f(v.width)} × ${f(v.height)} = ${f(area)} m²`,
          kpis: [['Area', `${f(area)} m²`, 'width × height'], ['Perimeter', `${f(perimeter)} m`, '2(w + h)'], ['Diagonal', `${f(diagonal, 2)} m`, '√(w² + h²)']],
          why: `For a fixed perimeter, a rectangle's area is largest when it is closest to a square. Here the diagonal is ${f(diagonal, 2)} m.`,
          meter: [area / 2500, `Area ${f(area)} m²`]
        };
      }
    },
    'circle-lab': {
      controls: [c('radius', 'Radius', 0.5, 25, 0.5, 4, 'm')],
      compute(v) {
        const diameter = 2 * v.radius, circ = 2 * Math.PI * v.radius, area = Math.PI * v.radius * v.radius;
        return {
          formula: `C = 2πr = 2π × ${f(v.radius, 1)} = ${f(circ, 2)} m;  A = πr² = ${f(area, 2)} m²`,
          kpis: [['Area', `${f(area, 2)} m²`, 'πr²'], ['Circumference', `${f(circ, 2)} m`, '2πr'], ['Diameter', `${f(diameter, 1)} m`, '2r']],
          why: `Doubling the radius doubles circumference but quadruples area, because area scales with the square of the radius.`,
          meter: [area / (Math.PI * 625), `Area ${f(area, 2)} m²`]
        };
      }
    },
    'triangle-angle-lab': {
      controls: [c('a', 'Angle A', 1, 178, 1, 60, '°'), c('b', 'Angle B', 1, 178, 1, 70, '°')],
      compute(v) {
        const third = Math.max(0, 180 - v.a - v.b);
        const kind = third > 90 || v.a > 90 || v.b > 90 ? 'Obtuse' : third === 90 || v.a === 90 || v.b === 90 ? 'Right' : 'Acute';
        return {
          formula: `C = 180° − A − B = 180° − ${f(v.a, 0)}° − ${f(v.b, 0)}° = ${f(third, 0)}°`,
          kpis: [['Angle C', `${f(third, 0)}°`, 'third angle'], ['Sum', `${f(v.a + v.b + third, 0)}°`, 'always 180°'], ['Triangle type', kind, 'by largest angle']],
          why: `The interior angles of any triangle sum to 180°. Fixing A and B determines C, and the largest angle decides whether the triangle is acute, right or obtuse.`,
          meter: [third / 180, `Angle C ${f(third, 0)}°`]
        };
      }
    },
    'pythagoras-lab': {
      controls: [c('a', 'Leg a', 1, 20, 0.5, 3, 'm'), c('b', 'Leg b', 1, 20, 0.5, 4, 'm')],
      compute(v) {
        const hypotenuse = Math.hypot(v.a, v.b);
        return {
          formula: `c = √(a² + b²) = √(${f(v.a, 1)}² + ${f(v.b, 1)}²) = ${f(hypotenuse, 2)} m`,
          kpis: [['Hypotenuse', `${f(hypotenuse, 2)} m`, '√(a² + b²)'], ['Area', `${f(0.5 * v.a * v.b, 2)} m²`, '½ab'], ['Perimeter', `${f(v.a + v.b + hypotenuse, 2)} m`, 'a + b + c']],
          why: `In a right triangle, the square of the hypotenuse equals the sum of the squares of the legs. The 3–4–5 triangle is the classic whole-number case.`,
          meter: [clamp(hypotenuse / 30, 0, 1), `Hypotenuse ${f(hypotenuse, 2)} m`]
        };
      }
    },
    'percent-change-lab': {
      controls: [c('old', 'Original value', 1, 1000, 1, 100), c('next', 'New value', 0, 1000, 1, 125)],
      compute(v) {
        const change = v.next - v.old, pct = change / v.old * 100;
        return {
          formula: `percent change = (new − old) / old × 100 = (${f(v.next, 0)} − ${f(v.old, 0)}) / ${f(v.old, 0)} × 100 = ${f(pct, 1)}%`,
          kpis: [['Change', `${change >= 0 ? '+' : ''}${f(change, 0)}`, 'new − old'], ['Percent change', `${pct >= 0 ? '+' : ''}${f(pct, 1)}%`, 'relative to old'], ['Ratio', `${f(v.next / v.old, 2)}×`, 'new ÷ old']],
          why: `Percent change always divides by the original value. Here the value ${change >= 0 ? 'increased' : 'decreased'} by ${f(Math.abs(pct), 1)}% relative to ${f(v.old, 0)}.`,
          meter: [clamp(Math.abs(pct) / 100, 0, 1), `Percent change ${pct >= 0 ? '+' : ''}${f(pct, 1)}%`]
        };
      }
    },
    'ratio-lab': {
      controls: [c('a', 'Part A', 1, 50, 1, 2), c('b', 'Part B', 1, 50, 1, 3), c('scale', 'Multiplier', 1, 10, 0.5, 2)],
      compute(v) {
        const a = Math.round(v.a), b = Math.round(v.b);
        const gcd = (x, y) => y ? gcd(y, x % y) : x;
        const d = gcd(a, b);
        const total = (a + b) * v.scale;
        return {
          formula: `A : B = ${a} : ${b} = ${a / d} : ${b / d};  scaled = ${f(a * v.scale, 1)} : ${f(b * v.scale, 1)}`,
          kpis: [['Simplest ratio', `${a / d} : ${b / d}`, 'divide by GCD'], ['Scaled parts', `${f(a * v.scale, 1)} and ${f(b * v.scale, 1)}`, `${f(v.scale, 1)}× multiplier`], ['Total', `${f(total, 1)}`, 'sum of parts']],
          why: `Multiplying both parts by the same factor keeps the ratio unchanged. Simplifying divides both parts by their greatest common divisor, ${d}.`,
          meter: [clamp(v.scale / 10, 0, 1), `Multiplier ${f(v.scale, 1)}×`]
        };
      }
    },
    'metric-converter': {
      controls: [c('km', 'Kilometres', 0.1, 1000, 0.1, 5, 'km')],
      compute(v) {
        const miles = v.km * 0.621371, metres = v.km * 1000, feet = v.km * 3280.84;
        return {
          formula: `km → miles: ${f(v.km, 1)} km × 0.621371 = ${f(miles, 2)} mi`,
          kpis: [['Miles', `${f(miles, 2)} mi`, '× 0.621371'], ['Metres', `${f(metres, 0)} m`, '× 1000'], ['Feet', `${f(feet, 0)} ft`, '× 3280.84']],
          why: `A kilometre is shorter than a mile, so any distance in miles is a smaller number than the same distance in kilometres.`,
          meter: [clamp(v.km / 1000, 0, 1), `Distance ${f(v.km, 1)} km`]
        };
      }
    },
    'temperature-lab': {
      controls: [c('celsius', 'Celsius', -50, 150, 1, 20, '°C')],
      compute(v) {
        const fahrenheit = v.celsius * 9 / 5 + 32, kelvin = v.celsius + 273.15;
        return {
          formula: `°F = °C × 9/5 + 32 = ${f(v.celsius, 0)} × 1.8 + 32 = ${f(fahrenheit, 1)} °F`,
          kpis: [['Fahrenheit', `${f(fahrenheit, 1)} °F`, '1.8C + 32'], ['Kelvin', `${f(kelvin, 2)} K`, 'C + 273.15'], ['Water boils at', '100 °C = 212 °F', 'at 1 atm']],
          why: `The Fahrenheit scale uses a smaller degree than Celsius, so a one-degree Celsius change equals a 1.8-degree Fahrenheit change. Kelvin shares Celsius step size but starts at absolute zero.`,
          meter: [clamp((v.celsius - 30) / 20, 0, 1), `Feels ${f(fahrenheit, 1)} °F`]
        };
      }
    },
    'voltage-divider': {
      controls: [c('vin', 'Input voltage', 1, 48, 1, 12, 'V'), c('r1', 'Resistor R₁', 100, 10000, 100, 1000, 'Ω'), c('r2', 'Resistor R₂', 100, 10000, 100, 2000, 'Ω')],
      compute(v) {
        const vout = v.vin * v.r2 / (v.r1 + v.r2), current = v.vin / (v.r1 + v.r2), power = v.vin * current;
        return {
          formula: `Vout = Vin × R₂ / (R₁ + R₂) = ${f(v.vin, 0)} × ${f(v.r2, 0)} / (${f(v.r1, 0)} + ${f(v.r2, 0)}) = ${f(vout, 2)} V`,
          kpis: [['Output voltage', `${f(vout, 2)} V`, 'across R₂'], ['Current', `${f(current * 1000, 2)} mA`, 'series current'], ['Total power', `${f(power * 1000, 1)} mW`, 'Vin × I']],
          why: `Both resistors carry the same current, so voltage divides in proportion to resistance. Making R₂ larger increases the share of the input voltage it drops.`,
          meter: [clamp(vout / v.vin, 0, 1), `Output ${f(vout, 2)} V`]
        };
      }
    },
    'work-lab': {
      controls: [c('force', 'Force', 0, 500, 5, 100, 'N'), c('distance', 'Distance', 0, 50, 1, 10, 'm'), c('angle', 'Angle to motion', 0, 180, 5, 0, '°')],
      compute(v) {
        const rad = v.angle * Math.PI / 180, work = v.force * v.distance * Math.cos(rad);
        const note = v.angle === 90 ? 'No work: force is perpendicular to motion' : work < 0 ? 'Negative: force opposes motion' : 'Positive: force has a component along motion';
        return {
          formula: `W = F d cos θ = ${f(v.force, 0)} × ${f(v.distance, 0)} × cos ${f(v.angle, 0)}° = ${f(work, 1)} J`,
          kpis: [['Work', `${f(work, 1)} J`, 'F d cos θ'], ['Useful component', `${f(v.force * Math.cos(rad), 1)} N`, 'F cos θ'], ['Angle', `${f(v.angle, 0)}°`, note]],
          why: `Only the component of force along the displacement transfers energy. At ${f(v.angle, 0)}°, that component is F cos θ, giving ${f(work, 1)} J of work.`,
          meter: [clamp(Math.abs(work) / 25000, 0, 1), `Work ${f(work, 1)} J`]
        };
      }
    },
    'spring-energy': {
      controls: [c('k', 'Spring constant', 1, 1000, 1, 100, 'N/m'), c('x', 'Extension', 0, 2, 0.05, 0.2, 'm')],
      compute(v) {
        const force = v.k * v.x, energy = 0.5 * v.k * v.x * v.x;
        return {
          formula: `F = kx = ${f(v.k, 0)} × ${f(v.x, 2)} = ${f(force, 1)} N;  U = ½kx² = ${f(energy, 2)} J`,
          kpis: [['Spring force', `${f(force, 1)} N`, 'kx'], ['Stored energy', `${f(energy, 2)} J`, '½kx²'], ['Extension', `${f(v.x * 100, 0)} cm`, 'from equilibrium']],
          why: `Spring force grows linearly with extension, but stored elastic energy grows with the square of extension. Pulling the spring twice as far stores four times the energy.`,
          meter: [clamp(force / 2000, 0, 1), `Force ${f(force, 1)} N`]
        };
      }
    }
  };

  /* ------------------------------------------------------------------ */
  /* Function plots                                                      */
  /* ------------------------------------------------------------------ */

  const PLOTS = {
    'linear-grapher': {
      controls: [c('m', 'Slope m', -10, 10, 0.5, 1), c('b', 'Intercept b', -10, 10, 0.5, 0)],
      compute(v) {
        const y = x => v.m * x + v.b;
        return {
          fn: y, label: 'y', x: { min: -10, max: 10, label: 'x' }, y: { label: 'y' },
          formula: `y = ${f(v.m, 1)}x ${v.b >= 0 ? '+ ' + f(v.b, 1) : '− ' + f(Math.abs(v.b), 1)}`,
          kpis: [['Slope', f(v.m, 1), 'change in y per x'], ['y-intercept', f(v.b, 1), 'value at x = 0'], ['Zero', v.m ? f(-v.b / v.m, 2) : 'none', 'where y = 0']],
          why: `Increasing m tilts the line more steeply; changing b shifts the whole line up or down without altering its slope.`,
          meter: [clamp((v.m + 10) / 20, 0, 1), `Slope ${f(v.m, 1)}`]
        };
      }
    },
    'quadratic-grapher': {
      controls: [c('a', 'Coefficient a', -5, 5, 0.5, 1), c('b', 'Coefficient b', -10, 10, 0.5, 0), c('c', 'Constant c', -10, 10, 0.5, -4)],
      compute(v) {
        const fn = x => v.a * x * x + v.b * x + v.c;
        const disc = v.b * v.b - 4 * v.a * v.c;
        const vertex_x = v.a ? -v.b / (2 * v.a) : 0;
        const roots = v.a === 0 || disc < 0 ? null : disc === 0 ? `${f(vertex_x, 2)} (repeated)` : `${f((-v.b - Math.sqrt(disc)) / (2 * v.a), 2)}, ${f((-v.b + Math.sqrt(disc)) / (2 * v.a), 2)}`;
        return {
          fn, label: 'y', x: { min: -10, max: 10, label: 'x' }, y: { label: 'y' },
          markers: [{ x: vertex_x, label: 'vertex' }],
          formula: `y = ${f(v.a, 1)}x² ${v.b >= 0 ? '+ ' + f(v.b, 1) : '− ' + f(Math.abs(v.b), 1)}x ${v.c >= 0 ? '+ ' + f(v.c, 1) : '− ' + f(Math.abs(v.c), 1)}`,
          kpis: [['Vertex', `(${f(vertex_x, 2)}, ${f(fn(vertex_x), 2)})`, 'turning point'], ['Roots', roots || (disc < 0 ? 'none real' : 'linear'), `discriminant ${f(disc, 2)}`], ['Opens', v.a > 0 ? 'Upward' : v.a < 0 ? 'Downward' : 'Linear', 'sign of a']],
          why: `The sign of a sets whether the parabola opens up or down; its magnitude controls width. The vertex sits at x = −b / 2a.`,
          meter: [clamp(Math.abs(v.a) / 5, 0, 1), `Coefficient a ${f(v.a, 1)}`]
        };
      }
    },
    'sine-grapher': {
      controls: [c('amplitude', 'Amplitude', 0.1, 5, 0.1, 1), c('frequency', 'Frequency', 0.1, 5, 0.1, 1), c('phase', 'Phase shift', 0, 360, 15, 0, '°')],
      compute(v) {
        const phase = v.phase * Math.PI / 180;
        const fn = x => v.amplitude * Math.sin(2 * Math.PI * v.frequency * x + phase);
        return {
          fn, label: 'y', x: { min: 0, max: 4, label: 'x' }, y: { min: -6, max: 6, label: 'y' },
          formula: `y = ${f(v.amplitude, 1)} sin(2π × ${f(v.frequency, 1)}x + ${f(v.phase, 0)}°)`,
          kpis: [['Period', `${f(1 / v.frequency, 2)}`, '1 ÷ frequency'], ['Amplitude', f(v.amplitude, 1), 'half peak-to-peak'], ['Frequency', `${f(v.frequency, 1)} Hz`, 'cycles per unit x']],
          why: `Amplitude stretches the wave vertically, frequency squeezes it horizontally and phase slides it left or right. One full cycle repeats every ${f(1 / v.frequency, 2)} units.`,
          meter: [clamp(v.amplitude / 5, 0, 1), `Amplitude ${f(v.amplitude, 1)}`]
        };
      }
    },
    'exponential-grapher': {
      controls: [c('initial', 'Initial value', 0.5, 10, 0.5, 1), c('rate', 'Rate per step', -20, 30, 1, 10, '%')],
      compute(v) {
        const base = 1 + v.rate / 100;
        const safe_base = Math.max(0.05, base);
        const fn = x => v.initial * Math.pow(safe_base, x);
        const end = fn(10);
        return {
          fn, label: 'y', x: { min: 0, max: 10, label: 'x (steps)' }, y: { min: 0, label: 'y' },
          formula: `y = ${f(v.initial, 1)} × (${f(safe_base, 2)})^x`,
          kpis: [['After 10 steps', f(end, 2), 'y(10)'], ['Multiplier per step', `${f(safe_base, 2)}×`, '1 + rate'], ['Doubling step', safe_base > 1 ? f(Math.log(2) / Math.log(safe_base), 2) : 'never', 'ln 2 ÷ ln base']],
          why: `${v.rate >= 0 ? 'Positive' : 'Negative'} rate means the quantity ${v.rate >= 0 ? 'grows' : 'decays'} by the same factor each step, so the curve gets steeper or flatter rather than rising at a constant slope.`,
          meter: [clamp(end / 30, 0, 1), `Value after 10 steps ${f(end, 2)}`]
        };
      }
    },
    'logistic-grapher': {
      controls: [c('capacity', 'Carrying capacity', 10, 1000, 10, 100), c('rate', 'Growth rate', 0.05, 2, 0.05, 0.4), c('start', 'Starting value', 1, 500, 1, 10)],
      compute(v) {
        const start = Math.min(v.start, v.capacity - 1);
        const fn = x => v.capacity / (1 + ((v.capacity - start) / start) * Math.exp(-v.rate * x));
        const midpoint = Math.log((v.capacity - start) / start) / v.rate;
        return {
          fn, label: 'population', x: { min: 0, max: 20, label: 'time' }, y: { min: 0, max: v.capacity * 1.05, label: 'population' },
          markers: [{ x: midpoint, label: 'fastest growth' }],
          formula: `P(t) = ${f(v.capacity, 0)} / (1 + ${f((v.capacity - start) / start, 2)} e^(−${f(v.rate, 2)}t))`,
          kpis: [['Carrying capacity', f(v.capacity, 0), 'upper limit'], ['Inflection time', f(midpoint, 1), 'half capacity'], ['At time 10', f(fn(10), 1), 'population']],
          why: `Growth starts nearly exponential, then slows as resources run short. The steepest slope occurs at half the carrying capacity (${f(v.capacity / 2, 0)}).`,
          meter: [clamp(fn(10) / v.capacity, 0, 1), `Population at time 10: ${f(fn(10), 1)}`]
        };
      }
    },
    'decay-grapher': {
      controls: [c('initial', 'Initial value', 1, 100, 1, 50), c('rate', 'Decay constant', 0.05, 2, 0.05, 0.3)],
      compute(v) {
        const fn = x => v.initial * Math.exp(-v.rate * x);
        const half = Math.LN2 / v.rate;
        return {
          fn, label: 'amount', x: { min: 0, max: 10, label: 'time' }, y: { min: 0, max: v.initial * 1.05, label: 'amount' },
          markers: [{ x: half, label: 'half-life' }],
          formula: `N(t) = ${f(v.initial, 1)} e^(−${f(v.rate, 2)}t)`,
          kpis: [['Half-life', f(half, 2), 'ln 2 ÷ k'], ['At time 10', f(fn(10), 2), 'remaining'], ['Fraction left at 10', `${f(fn(10) / v.initial * 100, 1)}%`, 'of initial']],
          why: `A constant fraction disappears per unit time, producing a curve that falls fastest at the start. A larger decay constant shortens the half-life.`,
          meter: [clamp(fn(10) / v.initial, 0, 1), `${f(fn(10) / v.initial * 100, 1)}% remains at time 10`]
        };
      }
    },
    'projectile-plot': {
      controls: [c('speed', 'Launch speed', 5, 100, 1, 30, 'm/s'), c('angle', 'Launch angle', 5, 85, 1, 45, '°'), c('gravity', 'Gravity', 1.6, 20, 0.1, 9.8, 'm/s²')],
      compute(v) {
        const rad = v.angle * Math.PI / 180;
        const vx = v.speed * Math.cos(rad), vy = v.speed * Math.sin(rad);
        const flight = 2 * vy / v.gravity, range = vx * flight, peak = vy * vy / (2 * v.gravity);
        const points = [];
        for (let i = 0; i <= 60; i++) {
          const t = flight * i / 60;
          points.push([vx * t, vy * t - 0.5 * v.gravity * t * t]);
        }
        return {
          series: [{ data: points, label: 'Trajectory', color: PL.palette[0] }],
          points: [{ x: range / 2, y: peak, label: 'peak', color: PL.palette[1] }],
          x: { min: 0, max: Math.max(1, range), label: 'horizontal distance (m)' },
          y: { min: 0, max: Math.max(1, peak * 1.15), label: 'height (m)' },
          formula: `x = v cos θ · t,  y = v sin θ · t − ½gt²`,
          kpis: [['Range', `${f(range, 1)} m`, 'level ground'], ['Max height', `${f(peak, 1)} m`, 'at apex'], ['Flight time', `${f(flight, 2)} s`, 'until landing']],
          why: `Splitting launch speed into horizontal and vertical parts shows why range peaks near 45°: the vertical part sets flight time while the horizontal part sets how fast distance accumulates.`,
          meter: [clamp(range / 500, 0, 1), `Range ${f(range, 1)} m`]
        };
      }
    },
    'cooling-curve': {
      controls: [c('start', 'Starting temperature', 0, 200, 5, 90, '°C'), c('room', 'Room temperature', 0, 50, 1, 20, '°C'), c('rate', 'Cooling rate', 0.05, 2, 0.05, 0.3, '/min')],
      compute(v) {
        const fn = t => v.room + (v.start - v.room) * Math.exp(-v.rate * t);
        const gap = Math.abs(v.start - v.room);
        const half = v.rate > 0 ? Math.LN2 / v.rate : Infinity;
        return {
          fn, label: 'temperature', x: { min: 0, max: 30, label: 'time (min)' }, y: { min: Math.min(v.room, v.start) - 5, max: Math.max(v.room, v.start) + 5, label: 'temperature (°C)' },
          markers: [{ y: v.room, label: 'room' }],
          formula: `T(t) = ${f(v.room, 0)} + ${f(v.start - v.room, 0)} e^(−${f(v.rate, 2)}t)`,
          kpis: [['At 10 min', `${f(fn(10), 1)} °C`, 'temperature'], ['Half the gap closed', `${f(half, 1)} min`, 'ln 2 ÷ k'], ['Initial gap', `${f(gap, 0)} °C`, 'start − room']],
          why: `Cooling is fastest when the temperature gap is largest. The curve flattens as the object approaches room temperature, never crossing it in this model.`,
          meter: [clamp((fn(10) - v.room) / (gap || 1), 0, 1), `Gap at 10 min ${f(Math.abs(fn(10) - v.room), 1)} °C`]
        };
      }
    },
    'titration-curve': {
      controls: [c('pka', 'Acid pKa', 2, 12, 0.1, 4.8), c('concentration', 'Acid concentration', 0.01, 0.5, 0.01, 0.1, 'M')],
      compute(v) {
        const eq = 25, ca = v.concentration;
        const fn = volume => {
          if (volume >= eq - 0.04 && volume <= eq + 0.04) return 7 + 0.5 * v.pka + 0.5 * Math.log10(ca);
          if (volume < eq) {
            if (volume <= 0.001) return 0.5 * (v.pka - Math.log10(ca));
            return v.pka + Math.log10(volume / (eq - volume));
          }
          const excess = ca * (volume - eq) / (eq + volume);
          return 14 + Math.log10(Math.max(1e-12, excess));
        };
        const points = [];
        for (let i = 0; i <= 120; i++) {
          const volume = 50 * i / 120;
          if (Math.abs(volume - eq) < 0.18) continue;
          points.push([volume, clamp(fn(volume), 0, 14)]);
        }
        const eq_ph = 7 + 0.5 * v.pka + 0.5 * Math.log10(ca);
        return {
          series: [{ data: points, label: 'pH', color: PL.palette[0] }],
          points: [{ x: eq, y: clamp(eq_ph, 0, 14), label: 'equivalence', color: PL.palette[1] }],
          x: { min: 0, max: 50, label: 'base added (mL)' }, y: { min: 0, max: 14, label: 'pH' },
          formula: `before equivalence: pH = pKa + log([A⁻]/[HA])`,
          kpis: [['Equivalence pH', f(eq_ph, 2), 'weak acid + strong base'], ['Buffer centre', `${f(v.pka, 1)} pH`, 'at half-equivalence'], ['Initial pH', f(fn(0), 2), 'before base added']],
          why: `The flat buffer region is centred on the pKa, where the acid and its conjugate base are equal. Near equivalence the curve jumps sharply; the weak-acid equivalence pH is above 7.`,
          meter: [clamp(eq_ph / 14, 0, 1), `Equivalence pH ${f(eq_ph, 2)}`]
        };
      }
    },
    'enzyme-curve': {
      controls: [c('optimum', 'Optimum temperature', 20, 80, 1, 37, '°C'), c('width', 'Tolerance width', 2, 25, 1, 10, '°C')],
      compute(v) {
        const fn = t => 100 * Math.exp(-0.5 * Math.pow((t - v.optimum) / v.width, 2));
        return {
          fn, label: 'activity', x: { min: 0, max: 100, label: 'temperature (°C)' }, y: { min: 0, max: 110, label: 'relative activity (%)' },
          markers: [{ x: v.optimum, label: 'optimum' }],
          formula: `activity = 100 × exp(−½ ((T − ${f(v.optimum, 0)}) / ${f(v.width, 0)})²)`,
          kpis: [['Peak temperature', `${f(v.optimum, 0)} °C`, 'highest activity'], ['Activity at 20 °C', `${f(fn(20), 1)}%`, 'cooler side'], ['Activity at 60 °C', `${f(fn(60), 1)}%`, 'warmer side']],
          why: `Activity rises toward the optimum as molecular collisions speed up, then falls because the enzyme denatures. A wider tolerance gives a flatter bell curve.`,
          meter: [clamp(fn(20) / 100, 0, 1), `Activity at 20 °C: ${f(fn(20), 1)}%`]
        };
      }
    },
    'normal-curve': {
      controls: [c('mean', 'Mean', -10, 10, 0.5, 0), c('sd', 'Standard deviation', 0.5, 5, 0.1, 1)],
      compute(v) {
        const fn = x => Math.exp(-0.5 * Math.pow((x - v.mean) / v.sd, 2)) / (v.sd * Math.sqrt(2 * Math.PI));
        const lo = v.mean - 4 * v.sd, hi = v.mean + 4 * v.sd;
        return {
          fn, label: 'density', x: { min: lo, max: hi, label: 'value' }, y: { min: 0, label: 'probability density' },
          markers: [{ x: v.mean, label: 'mean' }, { x: v.mean - v.sd }, { x: v.mean + v.sd }],
          formula: `f(x) = 1/(σ√(2π)) · e^(−½((x − μ)/σ)²)`,
          kpis: [['Mean', f(v.mean, 1), 'centre'], ['Standard deviation', f(v.sd, 1), 'spread'], ['Within ±1σ', 'about 68.3%', 'empirical rule']],
          why: `The mean marks the centre and the standard deviation controls width: doubling σ makes the curve half as tall and twice as wide while total probability stays 1.`,
          meter: [clamp(1 / v.sd / 2, 0, 1), `Peak density ${f(fn(v.mean), 3)}`]
        };
      }
    },
    'harmonic-plot': {
      controls: [c('amplitude', 'Amplitude', 0.1, 5, 0.1, 1), c('frequency', 'Frequency', 0.1, 3, 0.1, 0.5, 'Hz'), c('damping', 'Damping ratio', 0, 0.5, 0.01, 0.05)],
      compute(v) {
        const fn = t => v.amplitude * Math.exp(-v.damping * t) * Math.cos(2 * Math.PI * v.frequency * t);
        return {
          fn, label: 'displacement', x: { min: 0, max: 10, label: 'time (s)' }, y: { min: -Math.max(1, v.amplitude * 1.1), max: Math.max(1, v.amplitude * 1.1), label: 'displacement' },
          formula: `x(t) = ${f(v.amplitude, 1)} e^(−${f(v.damping, 2)}t) cos(2π × ${f(v.frequency, 1)}t)`,
          kpis: [['Period', `${f(1 / v.frequency, 2)} s`, '1 ÷ f'], ['First zero', `${f(0.25 / v.frequency, 2)} s`, 'one quarter-period'], ['Envelope at 5 s', `${f(v.amplitude * Math.exp(-v.damping * 5), 2)}`, 'amplitude decays']],
          why: `Frequency sets how rapidly the oscillator cycles, while damping shrinks each swing exponentially. With zero damping the amplitude stays constant.`,
          meter: [clamp(Math.abs(fn(0)) / 5, 0, 1), `Initial amplitude ${f(v.amplitude, 1)}`]
        };
      }
    },
    'ohmic-plot': {
      controls: [c('resistance', 'Resistance', 1, 100, 1, 10, 'Ω'), c('voltage', 'Supply voltage', 1, 24, 1, 12, 'V')],
      compute(v) {
        const fn = voltage => voltage / v.resistance;
        const current = v.voltage / v.resistance;
        return {
          fn, label: 'current', x: { min: 0, max: v.voltage * 1.1, label: 'voltage (V)' }, y: { min: 0, label: 'current (A)' },
          points: [{ x: v.voltage, y: current, label: 'operating point', color: PL.palette[1] }],
          formula: `I = V / R = ${f(v.voltage, 0)} / ${f(v.resistance, 0)} = ${f(current, 3)} A`,
          kpis: [['Current at supply', `${f(current, 3)} A`, 'V ÷ R'], ['Power', `${f(v.voltage * current, 2)} W`, 'V × I'], ['Slope', `${f(1 / v.resistance, 3)} A/V`, '1 ÷ R']],
          why: `An ohmic resistor gives a straight current–voltage line through the origin. A larger resistance reduces the slope, so less current flows at every voltage.`,
          meter: [clamp(v.voltage / 24, 0, 1), `Operating voltage ${f(v.voltage, 0)} V`]
        };
      }
    },
    'population-plot': {
      controls: [c('capacity', 'Carrying capacity', 100, 5000, 100, 1000), c('rate', 'Growth rate', 0.05, 1, 0.05, 0.3), c('start', 'Starting population', 10, 500, 10, 50)],
      compute(v) {
        const start = Math.min(v.start, v.capacity - 1);
        const fn = t => v.capacity / (1 + ((v.capacity - start) / start) * Math.exp(-v.rate * t));
        const peak_rate = v.rate * v.capacity / 4;
        return {
          fn, label: 'population', x: { min: 0, max: 30, label: 'time' }, y: { min: 0, max: v.capacity * 1.05, label: 'population' },
          markers: [{ y: v.capacity, label: 'capacity' }],
          formula: `P(t) = K / (1 + ((K − P₀)/P₀) e^(−rt)), K = ${f(v.capacity, 0)}`,
          kpis: [['Population at 10', f(fn(10), 0), 'after 10 units'], ['Population at 30', f(fn(30), 0), 'approaching K'], ['Peak growth rate', `${f(peak_rate, 1)} /unit`, 'at K/2']],
          why: `Early growth accelerates when the population is small; competition slows it near carrying capacity. The fastest absolute growth happens at half the carrying capacity.`,
          meter: [clamp(fn(10) / v.capacity, 0, 1), `Population at 10: ${f(fn(10), 0)} of ${f(v.capacity, 0)}`]
        };
      }
    }
  };

  const build_numeric = (body, id, config) => {
    const spec = NUMERIC[id];
    if (!spec) return false;
    const controls = create_controls(spec.controls, config.values);
    const meter = h('div', { class: 'pl-meter pl-kit-meter', role: 'img' }, h('b'));
    const formula = h('div', { class: 'pl-kit-formula' });
    const kpis = h('div', { class: 'pl-kit-kpis' });
    const why = h('p', { class: 'pl-kit-why' });
    body.append(meter, controls.wrap, formula, kpis, why);
    const reset = make_button('Reset');
    const update = () => {
      const result = spec.compute(controls.values());
      set_meter(meter.firstElementChild, result.meter?.[0], result.meter?.[1]);
      formula.textContent = result.formula;
      render_kpis(kpis, result.kpis);
      why.textContent = result.why;
    };
    reset.addEventListener('click', () => { controls.reset(); update(); });
    add_actions(body, reset);
    controls.on_input(update);
    update();
    return true;
  };

  const build_plot = (body, id, config) => {
    const spec = PLOTS[id];
    if (!spec) return false;
    const controls = create_controls(spec.controls, config.values);
    const chart_host = h('div', { class: 'pl-kit-chart' });
    const meter = h('div', { class: 'pl-meter pl-kit-meter', role: 'img' }, h('b'));
    const formula = h('div', { class: 'pl-kit-formula' });
    const kpis = h('div', { class: 'pl-kit-kpis' });
    const why = h('p', { class: 'pl-kit-why' });
    body.append(chart_host, controls.wrap, meter, formula, kpis, why);
    let chart = null;
    const update = () => {
      const result = spec.compute(controls.values());
      const options = {
        x: result.x,
        y: result.y,
        series: result.series || [{ fn: result.fn, label: result.label || 'y', color: PL.palette[0] }],
        points: result.points || [],
        markers: result.markers || [],
        height: 270,
        label: result.aria || `${config.title || titleize(id)} plot`
      };
      if (!chart) chart = PL.plot(chart_host, options);
      else chart.update(options);
      set_meter(meter.firstElementChild, result.meter?.[0], result.meter?.[1]);
      formula.textContent = result.formula;
      render_kpis(kpis, result.kpis);
      why.textContent = result.why;
    };
    const reset = make_button('Reset');
    reset.addEventListener('click', () => { controls.reset(); update(); });
    add_actions(body, reset);
    controls.on_input(update);
    update();
    return true;
  };

  function build_choice(body, id, config) {
    const multi = id === 'multi-select';
    let options = list(config.options);
    if (id === 'true-false') {
      const statement = typeof config.statement === 'string' ? config.statement.trim() : '';
      const expected = config.answer === true || config.answer === 'true';
      options = [{ text: 'True', correct: expected }, { text: 'False', correct: !expected }];
      if (statement) body.append(h('p', { class: 'pl-kit-statement', text: statement }));
    }
    options = options.map(item => typeof item === 'string'
      ? { text: item, correct: false }
      : { text: text_of(item, ['text', 'label']), correct: item.correct === true || item.correct === 'true', feedback: typeof item.feedback === 'string' ? item.feedback : '' })
      .filter(item => item.text);
    if (options.length < 2) return false;
    const wrap = h('div', { class: 'pl-choice-options' });
    const buttons = options.map((option, index) => {
      const btn = h('button', { type: 'button', class: 'pl-choice-option', 'aria-pressed': 'false', text: option.text });
      btn.dataset.index = String(index);
      wrap.append(btn);
      return btn;
    });
    const feedback = add_feedback(body);
    const check = multi ? make_button('Check selection', true) : null;
    const reset = make_button('Try again');
    reset.hidden = true;
    body.append(wrap);
    if (check) add_actions(body, check, reset); else add_actions(body, reset);
    const selected = new Set();
    let solved = false;
    const reveal = () => {
      buttons.forEach((btn, index) => {
        if (options[index].correct) btn.classList.add('is-correct');
      });
    };
    const finish = (ok, message) => {
      solved = ok;
      feedback.textContent = message;
      feedback.className = `pl-kit-feedback ${ok ? 'is-good' : 'is-bad'}`;
      reset.hidden = false;
      if (ok) {
        reveal();
        buttons.forEach(btn => { btn.disabled = true; });
        if (check) check.disabled = true;
      }
    };
    if (multi) {
      buttons.forEach((btn, index) => btn.addEventListener('click', () => {
        if (solved) return;
        if (selected.has(index)) selected.delete(index); else selected.add(index);
        btn.setAttribute('aria-pressed', String(selected.has(index)));
        btn.classList.toggle('is-selected', selected.has(index));
        feedback.textContent = `${selected.size} selected`;
        feedback.className = 'pl-kit-feedback';
      }));
      check.addEventListener('click', () => {
        if (solved) return;
        const correct = new Set(options.map((option, index) => option.correct ? index : -1).filter(index => index >= 0));
        const ok = selected.size === correct.size && [...selected].every(index => correct.has(index));
        buttons.forEach((btn, index) => {
          btn.classList.remove('is-correct', 'is-wrong');
          if (correct.has(index)) btn.classList.add('is-correct');
          else if (selected.has(index)) btn.classList.add('is-wrong');
        });
        finish(ok, `${ok ? 'Correct.' : 'Not quite.'} ${typeof config.explain === 'string' ? config.explain : ''}`.trim());
      });
    } else {
      buttons.forEach((btn, index) => btn.addEventListener('click', () => {
        if (solved || btn.disabled) return;
        const option = options[index];
        if (option.correct) {
          btn.classList.add('is-correct');
          btn.setAttribute('aria-pressed', 'true');
          finish(true, `Correct. ${typeof config.explain === 'string' ? config.explain : ''}`.trim());
        } else {
          btn.classList.add('is-wrong');
          btn.disabled = true;
          reset.hidden = false;
          feedback.textContent = option.feedback || 'Not quite. Try another option.';
          feedback.className = 'pl-kit-feedback is-bad';
        }
      }));
    }
    reset.addEventListener('click', () => {
      solved = false;
      selected.clear();
      buttons.forEach(btn => {
        btn.disabled = false;
        btn.classList.remove('is-correct', 'is-wrong', 'is-selected');
        btn.setAttribute('aria-pressed', 'false');
      });
      if (check) check.disabled = false;
      feedback.textContent = '';
      feedback.className = 'pl-kit-feedback';
      reset.hidden = true;
    });
    return true;
  }

  function build_sort(body, id, config) {
    const bins = list(config.bins).map(item => text_of(item)).filter(Boolean);
    const items = list(config.items).map(item => typeof item === 'string' ? { text: item, bin: '' } : item)
      .filter(item => text_of(item)).map(item => ({ text: text_of(item), bin: item.bin, feedback: item.feedback || '' }));
    if (bins.length < 2 || items.length < 2) return false;
    const bin_index = value => {
      if (typeof value === 'number' && Number.isInteger(value)) return clamp(value, 0, bins.length - 1);
      const raw = normalize(value);
      const exact = bins.findIndex(bin => normalize(bin) === raw);
      if (exact >= 0) return exact;
      const as_num = Number(value);
      if (Number.isInteger(as_num) && as_num >= 0 && as_num < bins.length) return as_num;
      const partial = bins.findIndex(bin => raw && (normalize(bin).includes(raw) || raw.includes(normalize(bin))));
      return partial >= 0 ? partial : 0;
    };
    const expected = items.map(item => bin_index(item.bin));
    const rows = items.map((item, index) => {
      const select = h('select', { 'aria-label': `Category for ${item.text}` },
        h('option', { value: '', text: 'Choose a group…' }),
        ...bins.map((bin, bin_i) => h('option', { value: String(bin_i), text: bin })));
      const row = h('div', { class: 'pl-sort-row' },
        h('span', { class: 'pl-sort-text', text: item.text }), select);
      return { row, select, item, index };
    });
    const list_host = h('div', { class: 'pl-sort-list' }, ...rows.map(row => row.row));
    const feedback = add_feedback(body);
    const check = make_button('Check groups', true);
    const reset = make_button('Try again');
    body.append(list_host);
    add_actions(body, check, reset);
    const grade = () => {
      let good = 0;
      rows.forEach(row => {
        const value = row.select.value;
        const ok = value !== '' && Number(value) === expected[row.index];
        row.select.classList.toggle('is-correct', ok);
        row.select.classList.toggle('is-wrong', value !== '' && !ok);
        if (ok) good++;
      });
      const complete = rows.every(row => row.select.value !== '');
      feedback.textContent = good === rows.length
        ? `All ${rows.length} items are grouped correctly.`
        : `${good} of ${rows.length} correct${complete ? '' : ' · some items are still unplaced'}.`;
      feedback.className = `pl-kit-feedback ${good === rows.length ? 'is-good' : complete ? 'is-bad' : ''}`;
    };
    check.addEventListener('click', grade);
    rows.forEach(row => row.select.addEventListener('change', () => {
      row.select.classList.remove('is-correct', 'is-wrong');
      feedback.textContent = '';
      feedback.className = 'pl-kit-feedback';
    }));
    reset.addEventListener('click', () => {
      rows.forEach(row => { row.select.value = ''; row.select.classList.remove('is-correct', 'is-wrong'); });
      feedback.textContent = ''; feedback.className = 'pl-kit-feedback';
    });
    return true;
  }

  function build_sequence(body, id, config) {
    const items = list(config.items).map(item => text_of(item)).filter(Boolean);
    if (items.length < 2) return false;
    let order = shuffle(items.map((_, index) => index));
    if (order.every((value, index) => value === index)) order = order.slice(1).concat(order[0]);
    const list_host = h('ol', { class: 'pl-sequence-list' });
    const feedback = add_feedback(body);
    const check = make_button('Check order', true);
    const reset = make_button('Shuffle again');
    body.append(list_host);
    add_actions(body, check, reset);
    const render = (mark = false) => {
      list_host.replaceChildren();
      order.forEach((item_index, position) => {
        const up = h('button', { type: 'button', class: 'pl-icon-btn pl-btn', 'aria-label': `Move ${items[item_index]} up`, text: '↑' });
        const down = h('button', { type: 'button', class: 'pl-icon-btn pl-btn', 'aria-label': `Move ${items[item_index]} down`, text: '↓' });
        up.disabled = position === 0;
        down.disabled = position === order.length - 1;
        up.addEventListener('click', () => { [order[position - 1], order[position]] = [order[position], order[position - 1]]; render(false); up.focus?.(); });
        down.addEventListener('click', () => { [order[position + 1], order[position]] = [order[position], order[position + 1]]; render(false); });
        const li = h('li', { class: 'pl-sequence-item' },
          h('span', { class: 'pl-sequence-index', text: String(position + 1) }),
          h('span', { class: 'pl-sequence-text', text: items[item_index] }),
          h('span', { class: 'pl-sequence-move' }, up, down));
        if (mark) {
          const ok = order[position] === position;
          li.classList.add(ok ? 'is-correct' : 'is-wrong');
        }
        list_host.append(li);
      });
    };
    check.addEventListener('click', () => {
      const ok = order.every((value, index) => value === index);
      render(true);
      feedback.textContent = ok ? 'The sequence is in the correct order.' : 'Not yet. The highlighted positions are out of place; move them and check again.';
      feedback.className = `pl-kit-feedback ${ok ? 'is-good' : 'is-bad'}`;
    });
    reset.addEventListener('click', () => {
      order = shuffle(items.map((_, index) => index));
      if (order.every((value, index) => value === index)) order = order.slice(1).concat(order[0]);
      render(false);
      feedback.textContent = ''; feedback.className = 'pl-kit-feedback';
    });
    render(false);
    return true;
  }

  function build_match(body, id, config) {
    const pairs = list(config.pairs).map(item => ({ left: text_of(item, ['left', 'term', 'prompt', 'question']), right: text_of(item, ['right', 'match', 'definition', 'answer']) }))
      .filter(item => item.left && item.right);
    if (pairs.length < 2) return false;
    const rights = pairs.map(pair => pair.right);
    const shuffled = shuffle(rights);
    const rows = pairs.map((pair, index) => {
      const select = h('select', { 'aria-label': `Match for ${pair.left}` },
        h('option', { value: '', text: 'Choose a match…' }),
        ...shuffled.map((right, right_i) => h('option', { value: right_i, text: right })));
      return { pair, select, row: h('div', { class: 'pl-match-row' }, h('span', { class: 'pl-match-left', text: pair.left }), select) };
    });
    const host = h('div', { class: 'pl-match-list' }, ...rows.map(row => row.row));
    const feedback = add_feedback(body);
    const check = make_button('Check matches', true);
    const reset = make_button('Try again');
    body.append(host);
    add_actions(body, check, reset);
    check.addEventListener('click', () => {
      let good = 0;
      rows.forEach(row => {
        const picked = row.select.value === '' ? null : shuffled[Number(row.select.value)];
        const ok = picked === row.pair.right;
        row.select.classList.toggle('is-correct', ok);
        row.select.classList.toggle('is-wrong', picked !== null && !ok);
        if (ok) good++;
      });
      feedback.textContent = `${good} of ${rows.length} pairs matched correctly.`;
      feedback.className = `pl-kit-feedback ${good === rows.length ? 'is-good' : 'is-bad'}`;
    });
    reset.addEventListener('click', () => {
      rows.forEach(row => { row.select.value = ''; row.select.classList.remove('is-correct', 'is-wrong'); });
      feedback.textContent = ''; feedback.className = 'pl-kit-feedback';
    });
    rows.forEach(row => row.select.addEventListener('change', () => {
      row.select.classList.remove('is-correct', 'is-wrong');
      feedback.textContent = ''; feedback.className = 'pl-kit-feedback';
    }));
    return true;
  }

  function build_flashcards(body, id, config) {
    const cards = list(config.cards).map(item => ({ front: text_of(item, ['front', 'question', 'term', 'prompt']), back: text_of(item, ['back', 'answer', 'definition']) }))
      .filter(card => card.front && card.back);
    if (!cards.length) return false;
    let index = 0, flipped = false;
    const counter = h('output', { class: 'pl-kit-counter', 'aria-live': 'polite' });
    const front = h('p', { class: 'pl-flashcard-front' });
    const back = h('p', { class: 'pl-flashcard-back' });
    const card = h('div', { class: 'pl-flashcard' },
      h('span', { class: 'pl-kit-tag', text: 'Flashcard' }),
      front, back);
    const prev = make_button('Previous');
    const flip = make_button('Show answer', true);
    const next = make_button('Next');
    const reset = make_button('Restart');
    prev.setAttribute('aria-label', 'Previous flashcard');
    next.setAttribute('aria-label', 'Next flashcard');
    const render = () => {
      const current = cards[index];
      counter.textContent = `${index + 1} / ${cards.length}`;
      front.textContent = current.front;
      back.textContent = current.back;
      back.hidden = !flipped;
      flip.textContent = flipped ? 'Hide answer' : 'Show answer';
      flip.setAttribute('aria-expanded', String(flipped));
      card.classList.toggle('is-flipped', flipped);
    };
    const go = delta => { index = (index + delta + cards.length) % cards.length; flipped = false; render(); };
    prev.addEventListener('click', () => go(-1));
    next.addEventListener('click', () => go(1));
    flip.addEventListener('click', () => { flipped = !flipped; render(); });
    reset.addEventListener('click', () => { index = 0; flipped = false; render(); });
    body.append(h('div', { class: 'pl-kit-inline-meta' }, h('span', { class: 'hint', text: 'Recall the answer before flipping the card.' }), counter), card);
    add_actions(body, prev, flip, next, reset);
    render();
    return true;
  }

  function build_retrieval(body, id, config) {
    const items = list(config.items).map(item => ({
      question: text_of(item, ['question', 'prompt']),
      answer: text_of(item, ['answer'])
    })).filter(item => item.question && item.answer);
    if (items.length < 2) return false;
    let index = 0, revealed = false;
    const notes = items.map(() => '');
    const ratings = items.map(() => null);
    const rating_labels = ['Again', 'Hard', 'Good', 'Easy'];
    const progress = h('output', { class: 'pl-kit-counter', 'aria-live': 'polite' });
    const question = h('p', { class: 'pl-retrieval-question' });
    const input = h('textarea', { class: 'pl-kit-textarea', rows: 3, 'aria-label': 'Your answer', placeholder: 'Write your answer from memory, then reveal the answer.' });
    const answer = h('p', { class: 'pl-retrieval-answer' });
    const feedback = add_feedback(body);
    const reveal_btn = make_button('Reveal answer', true);
    const prev = make_button('Previous');
    const next = make_button('Next');
    const reset = make_button('Restart');
    const rating_row = h('div', { class: 'pl-kit-rating', hidden: true },
      h('span', { class: 'hint', text: 'How well did you recall it?' }),
      ...rating_labels.map((label, value) => {
        const btn = h('button', { type: 'button', class: 'pl-btn', text: label });
        btn.addEventListener('click', () => {
          ratings[index] = value;
          if (ratings.every(rating => rating !== null)) {
            const strong = ratings.filter(rating => rating >= 2).length;
            feedback.textContent = `Self-check complete: ${strong} of ${items.length} rated Good or Easy. Revisit any card rated Again or Hard.`;
            feedback.className = `pl-kit-feedback ${strong === items.length ? 'is-good' : ''}`;
          }
          if (index < items.length - 1) { index++; revealed = false; render(); }
          else render();
        });
        return btn;
      }));
    body.append(h('div', { class: 'pl-retrieval-panel' }, progress, question, input, answer), rating_row);
    add_actions(body, reveal_btn, prev, next, reset);
    const render = () => {
      const current = items[index];
      progress.textContent = `Question ${index + 1} of ${items.length} · ${ratings.filter(rating => rating !== null).length} rated`;
      question.textContent = current.question;
      input.value = notes[index];
      answer.textContent = current.answer;
      answer.hidden = !revealed;
      reveal_btn.textContent = revealed ? 'Hide answer' : 'Reveal answer';
      reveal_btn.setAttribute('aria-expanded', String(revealed));
      rating_row.hidden = !revealed;
      prev.disabled = index === 0;
      next.disabled = index === items.length - 1;
    };
    input.addEventListener('input', () => { notes[index] = input.value; });
    reveal_btn.addEventListener('click', () => { revealed = !revealed; render(); });
    prev.addEventListener('click', () => { if (index > 0) { index--; revealed = false; render(); } });
    next.addEventListener('click', () => { if (index < items.length - 1) { index++; revealed = false; render(); } });
    reset.addEventListener('click', () => {
      index = 0; revealed = false;
      notes.fill(''); ratings.fill(null);
      feedback.textContent = ''; feedback.className = 'pl-kit-feedback';
      render();
    });
    render();
    return true;
  }

  function build_confidence(body, id, config) {
    const topics = list(config.topics).map(item => ({
      name: text_of(item, ['name', 'topic', 'text', 'label']),
      note: typeof item === 'object' && item ? text_of(item, ['note', 'detail', 'description']) : ''
    })).filter(topic => topic.name);
    if (topics.length < 2) return false;
    const ratings = topics.map(() => null);
    const summary = h('div', { class: 'pl-kit-kpis' });
    const meter = h('div', { class: 'pl-meter pl-kit-meter', role: 'img' }, h('b'));
    const rows = topics.map((topic, topic_index) => {
      const buttons = [1, 2, 3, 4, 5].map(value => {
        const btn = h('button', { type: 'button', class: 'pl-confidence-btn', 'aria-label': `${value} out of 5 for ${topic.name}`, 'aria-pressed': 'false', text: String(value) });
        btn.addEventListener('click', () => {
          ratings[topic_index] = value;
          update();
        });
        return btn;
      });
      return {
        topic,
        buttons,
        row: h('div', { class: 'pl-confidence-row' },
          h('div', { class: 'pl-confidence-label' }, h('strong', { text: topic.name }), ...(topic.note ? [h('small', { text: topic.note })] : [])),
          h('div', { class: 'pl-confidence-scale' }, ...buttons))
      };
    });
    body.append(h('div', { class: 'pl-confidence-list' }, ...rows.map(row => row.row)), meter, summary);
    const update = () => {
      rows.forEach((row, topic_index) => {
        row.buttons.forEach((btn, btn_index) => {
          const active = ratings[topic_index] === btn_index + 1;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-pressed', String(active));
        });
      });
      const rated = ratings.filter(value => value !== null);
      const average = rated.length ? rated.reduce((sum, value) => sum + value, 0) / rated.length : 0;
      const weakest = topics.filter((_, topic_index) => ratings[topic_index] !== null).sort((a, b) => ratings[topics.indexOf(a)] - ratings[topics.indexOf(b)])[0];
      render_kpis(summary, [
        ['Average confidence', rated.length ? `${f(average, 1)} / 5` : '—', `${rated.length} of ${topics.length} rated`],
        ['Weakest area', weakest ? weakest.name : 'Rate each topic', weakest ? `${ratings[topics.indexOf(weakest)]} / 5` : 'no ratings yet'],
        ['Most confident', rated.length ? topics[ratings.indexOf(Math.max(...rated))]?.name || '—' : '—', 'highest rating']
      ]);
      set_meter(meter.firstElementChild, average / 5, `Average confidence ${f(average, 1)} of 5`);
    };
    const reset = make_button('Reset ratings');
    reset.addEventListener('click', () => { ratings.fill(null); update(); });
    add_actions(body, reset);
    update();
    return true;
  }

  function build_steps(body, id, config) {
    const steps = list(config.steps).map(item => {
      if (typeof item === 'string') return { title: '', text: item };
      const title = text_of(item, ['title', 'name', 'label']);
      const text = text_of(item, ['text', 'detail', 'description', 'body']) || title;
      return { title: title && title !== text ? title : '', text };
    }).filter(step => step.text);
    if (steps.length < 2) return false;
    let index = 0;
    const count = h('span', { class: 'pl-kit-counter', 'aria-live': 'polite' });
    const dots = h('div', { class: 'pl-stepper-dots', 'aria-hidden': 'true' }, ...steps.map(() => h('span', { class: 'pl-step-dot' })));
    const step_title = h('h4', { class: 'pl-kit-step-title' });
    const step_text = h('p', { class: 'pl-kit-step-text' });
    const card = h('div', { class: 'pl-kit-step-card' }, step_title, step_text);
    const prev = make_button('Previous');
    const next = make_button('Next step', true);
    const reset = make_button('Restart');
    body.append(h('div', { class: 'pl-kit-inline-meta' }, count, dots), card);
    add_actions(body, prev, next, reset);
    const render = () => {
      const step = steps[index];
      count.textContent = `Step ${index + 1} of ${steps.length}`;
      step_title.textContent = step.title || `Step ${index + 1}`;
      step_title.hidden = !step.title;
      step_text.textContent = step.text;
      [...dots.children].forEach((dot, dot_index) => {
        dot.classList.toggle('active', dot_index === index);
        dot.classList.toggle('done', dot_index < index);
      });
      prev.disabled = index === 0;
      next.textContent = index === steps.length - 1 ? 'Start over' : 'Next step';
    };
    prev.addEventListener('click', () => { if (index > 0) { index--; render(); } });
    next.addEventListener('click', () => { index = index === steps.length - 1 ? 0 : index + 1; render(); });
    reset.addEventListener('click', () => { index = 0; render(); });
    render();
    return true;
  }

  function build_timeline(body, id, config) {
    const items = list(config.items).map(item => {
      if (typeof item === 'string') return { when: '', title: item, text: '' };
      const when_raw = item.when ?? item.date ?? item.year ?? item.time ?? '';
      return {
        when: typeof when_raw === 'number' ? String(when_raw) : text_of(when_raw),
        title: text_of(item, ['title', 'name', 'event', 'label']),
        text: text_of(item, ['text', 'detail', 'description', 'body'])
      };
    }).filter(item => item.title || item.text);
    if (items.length < 2) return false;
    let index = 0;
    const counter = h('output', { class: 'pl-kit-counter', 'aria-live': 'polite' });
    const slider = h('input', { type: 'range', min: 0, max: items.length - 1, step: 1, value: 0, 'aria-label': 'Timeline position' });
    const when = h('span', { class: 'pl-kit-tag' });
    const title = h('h4', { class: 'pl-kit-step-title' });
    const text = h('p', { class: 'pl-kit-step-text' });
    const card = h('div', { class: 'pl-kit-step-card pl-timeline-card' }, when, title, text);
    const prev = make_button('Previous');
    const next = make_button('Next', true);
    const reset = make_button('Back to start');
    body.append(h('div', { class: 'pl-kit-slider-head' }, h('label', { class: 'pl-kit-slider-label', text: 'Drag through the sequence' }), counter), slider, card);
    add_actions(body, prev, next, reset);
    const render = () => {
      const item = items[index];
      counter.textContent = `${index + 1} / ${items.length}`;
      slider.value = String(index);
      when.textContent = item.when || `Stage ${index + 1}`;
      title.textContent = item.title || item.text;
      text.textContent = item.text && item.text !== item.title ? item.text : '';
      text.hidden = !text.textContent;
      prev.disabled = index === 0;
      next.disabled = index === items.length - 1;
    };
    slider.addEventListener('input', () => { index = Number(slider.value); render(); });
    prev.addEventListener('click', () => { if (index > 0) { index--; render(); } });
    next.addEventListener('click', () => { if (index < items.length - 1) { index++; render(); } });
    reset.addEventListener('click', () => { index = 0; render(); });
    render();
    return true;
  }

  function build_cloze(body, id, config) {
    const passage = typeof config.passage === 'string' ? config.passage : '';
    const fragments = [];
    const blanks = [];
    let last = 0;
    const re = /\{\{([^{}]+)\}\}/g;
    let match;
    while ((match = re.exec(passage))) {
      if (match.index > last) fragments.push({ text: passage.slice(last, match.index) });
      fragments.push({ blank: blanks.length });
      blanks.push(match[1].trim());
      last = match.index + match[0].length;
    }
    if (last < passage.length) fragments.push({ text: passage.slice(last) });
    if (!blanks.length) return false;
    const raw_choices = Array.isArray(config.choices) ? config.choices : [];
    const per_blank = raw_choices.length && raw_choices.every(Array.isArray) ? raw_choices : null;
    const global_choices = raw_choices.length && !per_blank ? raw_choices.map(item => text_of(item)).filter(Boolean) : [];
    const distractors = list(config.distractors).map(item => text_of(item)).filter(Boolean);
    const controls = [];
    const host = h('p', { class: 'pl-cloze-passage' });
    for (const fragment of fragments) {
      if (fragment.text !== undefined) { host.append(doc.createTextNode(fragment.text)); continue; }
      const blank_index = fragment.blank;
      const correct = blanks[blank_index];
      let pool = per_blank ? list(per_blank[blank_index]).map(item => text_of(item)).filter(Boolean) : [];
      if (!pool.length) {
        pool = [...global_choices, ...distractors, ...blanks.filter((_, i) => i !== blank_index)];
      }
      pool = [...new Set([correct, ...pool].map(value => value.trim()).filter(Boolean))];
      if (pool.length >= 2) {
        const options = shuffle(pool);
        const select = h('select', { class: 'pl-cloze-blank', 'aria-label': `Blank ${blank_index + 1}` },
          h('option', { value: '', text: '—' }),
          ...options.map(option => h('option', { value: option, text: option })));
        controls.push({ control: select, correct });
        host.append(select);
      } else {
        const input = h('input', { type: 'text', class: 'pl-cloze-blank', 'aria-label': `Blank ${blank_index + 1}`, autocomplete: 'off', spellcheck: 'false' });
        controls.push({ control: input, correct });
        host.append(input);
      }
    }
    const feedback = add_feedback(body);
    const check = make_button('Check answers', true);
    const reset = make_button('Try again');
    body.append(host);
    add_actions(body, check, reset);
    check.addEventListener('click', () => {
      let good = 0;
      controls.forEach(({ control, correct }) => {
        const ok = normalize(control.value) === normalize(correct);
        control.classList.toggle('is-correct', ok);
        control.classList.toggle('is-wrong', !!control.value && !ok);
        if (ok) good++;
      });
      feedback.textContent = good === controls.length
        ? `All ${controls.length} blanks are correct.`
        : `${good} of ${controls.length} blanks correct. Check the highlighted ones and try again.`;
      feedback.className = `pl-kit-feedback ${good === controls.length ? 'is-good' : 'is-bad'}`;
    });
    const clear = () => {
      controls.forEach(({ control }) => {
        control.value = '';
        control.classList.remove('is-correct', 'is-wrong');
      });
      feedback.textContent = ''; feedback.className = 'pl-kit-feedback';
    };
    reset.addEventListener('click', clear);
    controls.forEach(({ control }) => control.addEventListener('input', () => {
      control.classList.remove('is-correct', 'is-wrong');
      feedback.textContent = ''; feedback.className = 'pl-kit-feedback';
    }));
    return true;
  }

  function build_input(body, id, config) {
    const accepted = (Array.isArray(config.accepted) ? config.accepted : config.answer !== undefined ? [config.answer] : [])
      .map(item => text_of(item)).filter(Boolean);
    if (!accepted.length) return false;
    const long = config.multiline === true || accepted.join(' ').length > 80;
    const input = long
      ? h('textarea', { class: 'pl-kit-textarea', rows: 4, 'aria-label': config.prompt || 'Your answer', placeholder: 'Type your answer…' })
      : h('input', { type: 'text', 'aria-label': config.prompt || 'Your answer', placeholder: 'Type your answer…', autocomplete: 'off', spellcheck: 'false' });
    const feedback = add_feedback(body);
    const check = make_button('Check answer', true);
    const show = make_button('Show an accepted answer');
    const reset = make_button('Clear');
    const accepted_box = h('div', { class: 'pl-kit-formula', hidden: true, text: `Accepted: ${accepted.join(' · ')}` });
    body.append(input, accepted_box);
    add_actions(body, check, show, reset);
    const ok = value => {
      const own = normalize(value);
      if (!own) return false;
      return accepted.some(answer => {
        const target = normalize(answer);
        return own === target || own.replace(/\s+/g, '') === target.replace(/\s+/g, '');
      });
    };
    const verify = () => {
      if (!input.value.trim()) {
        feedback.textContent = 'Type an answer first.';
        feedback.className = 'pl-kit-feedback';
        input.focus();
        return;
      }
      const correct = ok(input.value);
      input.classList.toggle('is-correct', correct);
      input.classList.toggle('is-wrong', !correct);
      feedback.textContent = correct
        ? `Correct.${typeof config.explain === 'string' ? ' ' + config.explain : ''}`
        : 'Not quite. Compare with an accepted answer or revise your response.';
      feedback.className = `pl-kit-feedback ${correct ? 'is-good' : 'is-bad'}`;
    };
    check.addEventListener('click', verify);
    if (!long) input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); verify(); } });
    show.addEventListener('click', () => {
      accepted_box.hidden = !accepted_box.hidden;
      show.textContent = accepted_box.hidden ? 'Show an accepted answer' : 'Hide accepted answer';
    });
    const clear = () => {
      input.value = '';
      input.classList.remove('is-correct', 'is-wrong');
      accepted_box.hidden = true;
      show.textContent = 'Show an accepted answer';
      feedback.textContent = ''; feedback.className = 'pl-kit-feedback';
    };
    reset.addEventListener('click', clear);
    input.addEventListener('input', () => {
      input.classList.remove('is-correct', 'is-wrong');
      feedback.textContent = ''; feedback.className = 'pl-kit-feedback';
    });
    return true;
  }

  function build_highlight(body, id, config) {
    const text = typeof config.text === 'string' ? config.text.trim() : '';
    const terms = list(config.terms).map(item => text_of(item)).filter(Boolean);
    if (text.length < 10 || !terms.length) return false;
    const expected = new Set(terms.flatMap(term => normalize(term).split(/\s+/)).map(word => word.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '')).filter(Boolean));
    const words = text.split(/\s+/).filter(Boolean);
    const selected = new Set();
    let graded = false;
    const host = h('p', { class: 'pl-highlight-text' });
    const buttons = words.map((word, index) => {
      const btn = h('button', { type: 'button', class: 'pl-highlight-word', 'aria-pressed': 'false', text: word });
      btn.addEventListener('click', () => {
        if (selected.has(index)) { selected.delete(index); btn.classList.remove('is-selected', 'is-correct', 'is-missed', 'is-wrong'); }
        else { selected.add(index); btn.classList.add('is-selected'); }
        btn.setAttribute('aria-pressed', String(selected.has(index)));
        graded = false;
        feedback.textContent = `${selected.size} of ${words.length} words highlighted`;
        feedback.className = 'pl-kit-feedback';
      });
      host.append(btn, doc.createTextNode(' '));
      return btn;
    });
    const feedback = add_feedback(body);
    const check = make_button('Check highlights', true);
    const reset = make_button('Clear');
    body.append(host);
    add_actions(body, check, reset);
    check.addEventListener('click', () => {
      let good = 0, missed = 0, wrong = 0;
      buttons.forEach((btn, index) => {
        const key = normalize(words[index]).replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
        const want = expected.has(key);
        const picked = selected.has(index);
        btn.classList.remove('is-correct', 'is-missed', 'is-wrong');
        if (picked && want) { btn.classList.add('is-correct'); good++; }
        else if (want && !picked) { btn.classList.add('is-missed'); missed++; }
        else if (picked && !want) { btn.classList.add('is-wrong'); wrong++; }
      });
      graded = true;
      feedback.textContent = missed === 0 && wrong === 0
        ? `All ${expected.size} key terms are highlighted.`
        : `${good} of ${expected.size} key terms chosen${missed ? ` · ${missed} missed` : ''}${wrong ? ` · ${wrong} extra` : ''}.`;
      feedback.className = `pl-kit-feedback ${missed === 0 && wrong === 0 ? 'is-good' : 'is-bad'}`;
    });
    reset.addEventListener('click', () => {
      selected.clear();
      graded = false;
      buttons.forEach(btn => {
        btn.classList.remove('is-selected', 'is-correct', 'is-missed', 'is-wrong');
        btn.setAttribute('aria-pressed', 'false');
      });
      feedback.textContent = ''; feedback.className = 'pl-kit-feedback';
    });
    return true;
  }

  function build_letter(body, id, config) {
    const answer = typeof config.answer === 'string' ? config.answer.trim() : '';
    const letters = answer.toUpperCase().split('').filter(char => /[A-Z]/.test(char));
    if (letters.length < 2) return false;
    const clue = typeof config.clue === 'string' && config.clue.trim() ? config.clue.trim() : '';
    const guessed = new Set();
    const wrong = new Set();
    const slots_host = h('div', { class: 'pl-letter-slots', 'aria-live': 'polite' });
    const keyboard = h('div', { class: 'pl-letter-keyboard' });
    const feedback = add_feedback(body);
    const reset = make_button('Try again');
    const meta = h('div', { class: 'pl-kit-inline-meta' }, h('span', { class: 'hint', text: `${letters.length} letters` }), h('output', { class: 'pl-kit-counter', 'aria-live': 'polite' }));
    if (clue) body.append(h('p', { class: 'pl-kit-statement', text: clue }));
    body.append(meta, slots_host, keyboard);
    add_actions(body, reset);
    const solved = () => letters.every(letter => guessed.has(letter));
    const render = () => {
      slots_host.replaceChildren();
      for (const char of answer.toUpperCase()) {
        if (/[A-Z]/.test(char)) {
          const shown = guessed.has(char);
          slots_host.append(h('span', { class: `pl-letter-slot ${shown ? 'is-shown' : ''} ${solved() ? 'is-solved' : ''}`, text: shown ? char : '·' }));
        } else if (char === ' ') {
          slots_host.append(h('span', { class: 'pl-letter-gap', 'aria-hidden': 'true', text: ' ' }));
        } else {
          slots_host.append(h('span', { class: 'pl-letter-punct', text: char }));
        }
      }
      meta.lastElementChild.textContent = `${guessed.size} guessed · ${wrong.size} wrong`;
      keyboard.querySelectorAll('button').forEach(btn => {
        const letter = btn.textContent;
        btn.disabled = guessed.has(letter);
        btn.classList.toggle('is-correct', guessed.has(letter) && letters.includes(letter));
        btn.classList.toggle('is-wrong', guessed.has(letter) && !letters.includes(letter));
      });
      if (solved()) {
        feedback.textContent = `Solved: ${answer.toUpperCase()} — found in ${guessed.size} guesses.`;
        feedback.className = 'pl-kit-feedback is-good';
      }
    };
    for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
      const btn = h('button', { type: 'button', class: 'pl-letter-key', text: letter, 'aria-label': `Guess ${letter}` });
      btn.addEventListener('click', () => {
        if (guessed.has(letter) || solved()) return;
        guessed.add(letter);
        if (!letters.includes(letter)) wrong.add(letter);
        if (!solved()) {
          feedback.textContent = letters.includes(letter) ? `Yes — ${letter} is in the word.` : `No ${letter}. Try another letter.`;
          feedback.className = `pl-kit-feedback ${letters.includes(letter) ? 'is-good' : 'is-bad'}`;
        }
        render();
      });
      keyboard.append(btn);
    }
    reset.addEventListener('click', () => {
      guessed.clear(); wrong.clear();
      feedback.textContent = ''; feedback.className = 'pl-kit-feedback';
      render();
    });
    render();
    return true;
  }

  function build_checklist(body, id, config) {
    const items = list(config.items).map(item => text_of(item)).filter(Boolean);
    if (items.length < 2) return false;
    const checked = items.map(() => false);
    const meter = h('div', { class: 'pl-meter pl-kit-meter', role: 'img' }, h('b'));
    const progress = h('output', { class: 'pl-kit-counter', 'aria-live': 'polite' });
    const host = h('div', { class: 'pl-checklist' });
    const boxes = items.map((item, index) => {
      const box = h('input', { type: 'checkbox' });
      box.addEventListener('change', () => { checked[index] = box.checked; update(); });
      host.append(h('label', { class: 'pl-check-item' }, box, h('span', { text: item })));
      return box;
    });
    body.append(h('div', { class: 'pl-kit-inline-meta' }, h('span', { class: 'hint', text: 'Check off each item as you complete it.' }), progress), host, meter);
    const update = () => {
      const done = checked.filter(Boolean).length;
      const pct = done / items.length * 100;
      progress.textContent = `${done} of ${items.length} · ${Math.round(pct)}%`;
      set_meter(meter.firstElementChild, done / items.length, `${done} of ${items.length} complete`);
      host.querySelectorAll('.pl-check-item').forEach((label, index) => label.classList.toggle('is-done', checked[index]));
    };
    const reset = make_button('Reset checklist');
    reset.addEventListener('click', () => { boxes.forEach((box, index) => { box.checked = false; checked[index] = false; }); update(); });
    add_actions(body, reset);
    update();
    return true;
  }

  function build_priority(body, id, config) {
    const items = list(config.items).map(item => ({
      text: text_of(item),
      urgent: typeof item === 'object' && item ? item.urgent === true : false,
      important: typeof item === 'object' && item ? item.important === true : false
    })).filter(item => item.text);
    if (items.length < 2) return false;
    const initial = items.map(item => ({ urgent: item.urgent, important: item.important }));
    const state = items.map(item => ({ urgent: item.urgent, important: item.important }));
    const quadrant_names = [
      ['Do first', 'Urgent and important'],
      ['Schedule', 'Important, not urgent'],
      ['Delegate', 'Urgent, not important'],
      ['Later', 'Neither urgent nor important']
    ];
    const grid = h('div', { class: 'pl-priority-grid' });
    const cells = quadrant_names.map(([name, note]) => {
      const list_host = h('ul', { class: 'pl-priority-items' });
      const cell = h('div', { class: 'pl-priority-cell' }, h('div', { class: 'pl-priority-head' }, h('strong', { text: name }), h('small', { text: note })), list_host);
      grid.append(cell);
      return { cell, list_host };
    });
    const rows = items.map((item, index) => {
      const urgent = h('button', { type: 'button', class: 'pl-priority-toggle', 'aria-pressed': 'false', text: 'Urgent' });
      const important = h('button', { type: 'button', class: 'pl-priority-toggle', 'aria-pressed': 'false', text: 'Important' });
      const badge = h('span', { class: 'pl-kit-tag' });
      urgent.addEventListener('click', () => { state[index].urgent = !state[index].urgent; update(); });
      important.addEventListener('click', () => { state[index].important = !state[index].important; update(); });
      const row = h('div', { class: 'pl-priority-row' }, h('span', { class: 'pl-priority-text', text: item.text }), h('div', { class: 'pl-priority-controls' }, urgent, important, badge));
      return { row, urgent, important, badge };
    });
    const list_host = h('div', { class: 'pl-priority-list' }, ...rows.map(row => row.row));
    body.append(list_host, grid);
    const quadrant_index = value => value.urgent ? (value.important ? 0 : 2) : (value.important ? 1 : 3);
    const update = () => {
      const groups = [[], [], [], []];
      rows.forEach((row, index) => {
        const value = state[index];
        const q = quadrant_index(value);
        groups[q].push(items[index].text);
        row.urgent.classList.toggle('is-active', value.urgent);
        row.important.classList.toggle('is-active', value.important);
        row.urgent.setAttribute('aria-pressed', String(value.urgent));
        row.important.setAttribute('aria-pressed', String(value.important));
        row.badge.textContent = quadrant_names[q][0];
        row.row.dataset.quadrant = String(q);
      });
      cells.forEach((cell, index) => {
        cell.list_host.replaceChildren(...(groups[index].length
          ? groups[index].map(text => h('li', { text }))
          : [h('li', { class: 'pl-priority-empty', text: 'Nothing here yet' })]));
      });
    };
    const reset = make_button('Reset matrix');
    reset.addEventListener('click', () => {
      state.forEach((value, index) => { value.urgent = initial[index].urgent; value.important = initial[index].important; });
      update();
    });
    add_actions(body, reset);
    update();
    return true;
  }

  function build_decision(body, id, config) {
    const criteria = list(config.criteria).map(item => typeof item === 'string'
      ? { name: item, weight: 1 }
      : { name: text_of(item), weight: Number.isFinite(Number(item.weight)) ? clamp(Number(item.weight), 0, 5) : 1 })
      .filter(item => item.name);
    const options = list(config.options).map(item => typeof item === 'string'
      ? { name: item, scores: [] }
      : { name: text_of(item, ['name', 'text', 'label', 'option']), scores: Array.isArray(item.scores) ? item.scores.map(Number) : [] })
      .filter(item => item.name);
    if (criteria.length < 1 || options.length < 2) return false;
    const initial_weights = criteria.map(item => item.weight);
    const weight_fields = criteria.map(criterion => {
      const input = h('input', { type: 'range', min: 0, max: 5, step: 0.5, value: criterion.weight, 'aria-label': `Weight for ${criterion.name}` });
      const out = h('output', { text: f(criterion.weight, 1) });
      input.addEventListener('input', () => { out.textContent = f(Number(input.value), 1); update(); });
      return { input, out, wrap: h('div', { class: 'pl-field pl-kit-field' }, h('div', { class: 'pl-field-head' }, h('label', { text: `Weight: ${criterion.name}` }), out), input) };
    });
    const default_scores = options.map(option => criteria.map((_, ci) => {
      const raw = Number(option.scores[ci]);
      return Number.isFinite(raw) ? clamp(Math.round(raw), 1, 5) : 3;
    }));
    const score_selects = options.map((option, oi) => criteria.map((criterion, ci) => {
      const select = h('select', { 'aria-label': `${option.name} score for ${criterion.name}` },
        ...[1, 2, 3, 4, 5].map(value => h('option', { value: String(value), text: String(value), selected: default_scores[oi][ci] === value })));
      select.addEventListener('change', () => update());
      return select;
    }));
    const table = h('div', { class: 'pl-decision-table' });
    const header = h('div', { class: 'pl-decision-row pl-decision-head' }, h('span', { text: 'Option' }), ...criteria.map(item => h('span', { text: item.name })), h('span', { text: 'Score' }));
    table.append(header);
    const score_cells = score_selects.map((selects, oi) => {
      const cell = h('output', { class: 'pl-decision-total' });
      table.append(h('div', { class: 'pl-decision-row' }, h('strong', { class: 'pl-decision-name', text: options[oi].name }), ...selects, cell));
      return cell;
    });
    const ranking = h('div', { class: 'pl-rank-list' });
    const summary = h('p', { class: 'pl-kit-why', role: 'status', 'aria-live': 'polite' });
    body.append(h('div', { class: 'pl-kit-controls' }, ...weight_fields.map(item => item.wrap)), table, ranking, summary);
    const update = () => {
      const weights = weight_fields.map(item => Number(item.input.value));
      const weight_sum = weights.reduce((sum, value) => sum + value, 0);
      const scores = options.map((option, oi) => {
        let weighted = 0;
        criteria.forEach((_, ci) => { weighted += weights[ci] * Number(score_selects[oi][ci].value); });
        const score = weight_sum > 0 ? weighted / weight_sum : 0;
        score_cells[oi].textContent = `${f(score, 2)} / 5`;
        return { name: option.name, score };
      });
      const ranked = scores.map((item, index) => ({ ...item, index })).sort((a, b) => b.score - a.score || a.index - b.index);
      ranking.replaceChildren(...ranked.map((item, rank) => {
        const bar = h('b');
        bar.style.width = `${clamp(item.score / 5, 0, 1) * 100}%`;
        return h('div', { class: `pl-rank-row ${rank === 0 ? 'is-top' : ''}` },
          h('span', { class: 'pl-rank-index', text: `#${rank + 1}` }),
          h('span', { class: 'pl-rank-name', text: item.name }),
          h('div', { class: 'pl-meter pl-rank-meter', 'aria-hidden': 'true' }, bar),
          h('output', { text: f(item.score, 2) }));
      }));
      const top = ranked[0], second = ranked[1];
      const margin = top && second ? top.score - second.score : 0;
      summary.textContent = !top ? '' : margin < 0.0001
        ? `The options tie at ${f(top.score, 2)}. Shift a weight or score to separate them.`
        : `${top.name} leads with ${f(top.score, 2)} of 5, ahead of ${second.name} by ${f(margin, 2)} points under these weights.`;
    };
    const reset = make_button('Reset matrix');
    reset.addEventListener('click', () => {
      weight_fields.forEach((item, index) => { item.input.value = initial_weights[index]; item.out.textContent = f(initial_weights[index], 1); });
      score_selects.forEach((selects, oi) => selects.forEach((select, ci) => { select.value = String(default_scores[oi][ci]); }));
      update();
    });
    add_actions(body, reset);
    update();
    return true;
  }

  function build_proscons(body, id, config) {
    let raw_items = list(config.items).map(item => typeof item === 'string' ? { text: item, kind: 'pro', weight: 3 } : item);
    if (!raw_items.length) {
      raw_items = [
        ...list(config.pros).map(item => ({ text: text_of(item), kind: 'pro', weight: 3 })),
        ...list(config.cons).map(item => ({ text: text_of(item), kind: 'con', weight: 3 }))
      ];
    }
    const items = raw_items.map(item => {
      const text = text_of(item);
      const kind_raw = String(item.kind ?? item.type ?? item.stance ?? '').toLowerCase();
      const weight_raw = Number(item.weight);
      const kind = /con|against|drawback|negative/.test(kind_raw) || item.pro === false || (Number.isFinite(weight_raw) && weight_raw < 0) ? 'con' : 'pro';
      const weight = Number.isFinite(weight_raw) ? clamp(Number.isFinite(weight_raw) ? Math.abs(weight_raw) : 3, 1, 5) : 3;
      return { text, kind, weight };
    }).filter(item => item.text);
    if (items.length < 2) return false;
    const initial = items.map(item => ({ kind: item.kind, weight: item.weight }));
    const state = items.map(item => ({ kind: item.kind, weight: item.weight }));
    const meter = h('div', { class: 'pl-meter pl-kit-meter', role: 'img' }, h('b'));
    const kpis = h('div', { class: 'pl-kit-kpis' });
    const why = h('p', { class: 'pl-kit-why' });
    const rows = items.map((item, index) => {
      const kind_btn = h('button', { type: 'button', class: 'pl-procon-kind', text: 'Pro', 'aria-label': `Toggle pro or con for ${item.text}` });
      const slider = h('input', { type: 'range', min: 1, max: 5, step: 1, value: item.weight, 'aria-label': `Importance of ${item.text}` });
      const out = h('output', { text: String(item.weight) });
      kind_btn.addEventListener('click', () => { state[index].kind = state[index].kind === 'pro' ? 'con' : 'pro'; update(); });
      slider.addEventListener('input', () => { state[index].weight = Number(slider.value); update(); });
      const row = h('div', { class: 'pl-procon-item' },
        h('div', { class: 'pl-procon-line' }, kind_btn, h('span', { class: 'pl-procon-text', text: item.text })),
        h('div', { class: 'pl-procon-weight' }, h('label', { text: 'Importance' }), slider, out));
      return { row, kind_btn, slider, out };
    });
    body.append(h('div', { class: 'pl-procon-list' }, ...rows.map(row => row.row)), meter, kpis, why);
    const update = () => {
      let pro = 0, con = 0;
      rows.forEach((row, index) => {
        const value = state[index];
        if (value.kind === 'pro') pro += value.weight; else con += value.weight;
        row.kind_btn.textContent = value.kind === 'pro' ? 'Pro' : 'Con';
        row.kind_btn.dataset.kind = value.kind;
        row.row.dataset.kind = value.kind;
        row.slider.value = String(value.weight);
        row.out.textContent = String(value.weight);
      });
      const total = pro + con;
      const diff = pro - con;
      const verdict = diff === 0 ? 'Balanced' : diff > 0 ? `Pros outweigh cons by ${f(diff, 0)}` : `Cons outweigh pros by ${f(Math.abs(diff), 0)}`;
      set_meter(meter.firstElementChild, total ? pro / total : 0, `Pros ${pro}, cons ${con}`);
      render_kpis(kpis, [['Pro weight', String(pro), 'sum of pro importance'], ['Con weight', String(con), 'sum of con importance'], ['Balance', verdict, diff === 0 ? 'tie' : diff > 0 ? `${f(diff, 0)} toward pro` : `${f(Math.abs(diff), 0)} toward con`]]);
      why.textContent = `${verdict}. Toggle a point between pro and con or change its importance to see how the balance shifts.`;
    };
    const reset = make_button('Reset scale');
    reset.addEventListener('click', () => {
      state.forEach((value, index) => { value.kind = initial[index].kind; value.weight = initial[index].weight; });
      update();
    });
    add_actions(body, reset);
    update();
    return true;
  }

  function build_concept(body, id, config) {
    const central = typeof config.central === 'string' && config.central.trim() ? config.central.trim() : (config.title || 'Central idea');
    const raw_nodes = list(config.nodes).map(item => typeof item === 'string'
      ? { label: item, detail: '', connects: [] }
      : { label: text_of(item, ['label', 'name', 'text', 'title']), detail: text_of(item, ['detail', 'description', 'note']) === text_of(item, ['label', 'name', 'text', 'title']) ? '' : text_of(item, ['detail', 'description', 'note']), connects: Array.isArray(item.connects) ? item.connects : Array.isArray(item.links) ? item.links : [] })
      .filter(item => item.label);
    if (raw_nodes.length < 2) return false;
    const nodes = raw_nodes.map(node => ({
      ...node,
      detail: node.detail || (typeof config.explain === 'string' && config.explain.trim() ? config.explain.trim() : `A key idea connected to ${central}.`)
    }));
    const resolve = ref => {
      if (typeof ref === 'number') return nodes[ref]?.label || '';
      const raw = normalize(ref);
      const found = nodes.findIndex(node => normalize(node.label) === raw || normalize(node.label).includes(raw));
      return found >= 0 ? nodes[found].label : '';
    };
    let index = 0;
    const hub = h('div', { class: 'pl-concept-hub' }, h('span', { class: 'pl-kit-tag', text: 'Central idea' }), h('strong', { text: central }));
    const node_host = h('div', { class: 'pl-concept-nodes' });
    const buttons = nodes.map((node, node_index) => {
      const btn = h('button', { type: 'button', class: 'pl-concept-node', 'aria-pressed': 'false', text: node.label });
      btn.addEventListener('click', () => { index = node_index; render(); });
      node_host.append(btn);
      return btn;
    });
    const detail_host = h('div', { class: 'pl-concept-detail', 'aria-live': 'polite' });
    body.append(h('div', { class: 'pl-concept-map' }, hub, node_host), detail_host);
    const render = () => {
      buttons.forEach((btn, node_index) => {
        const active = node_index === index;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
      const node = nodes[index];
      const connections = node.connects.map(resolve).filter(Boolean);
      detail_host.replaceChildren(
        h('div', { class: 'pl-kit-inline-meta' }, h('h4', { class: 'pl-kit-step-title', text: node.label }), h('span', { class: 'pl-kit-tag', text: `${index + 1} / ${nodes.length}` })),
        h('p', { class: 'pl-kit-why', text: node.detail }),
        ...(connections.length ? [h('div', { class: 'pl-concept-links' }, h('span', { class: 'hint', text: 'Connects to' }), ...connections.map(label => h('span', { class: 'pl-kit-link-chip', text: label })))] : [h('p', { class: 'hint', text: 'Select another node to compare how it relates to the central idea.' })])
      );
    };
    const reset = make_button('Start over');
    reset.addEventListener('click', () => { index = 0; render(); });
    add_actions(body, reset);
    render();
    return true;
  }

  function build_color(body, id, config) {
    const controls = create_controls([
      c('r', 'Red', 0, 255, 1, 169), c('g', 'Green', 0, 255, 1, 194), c('b', 'Blue', 0, 255, 1, 255)
    ], config.values);
    const swatch = h('div', { class: 'pl-color-swatch' }, h('span', { class: 'pl-color-sample', text: 'Aa' }), h('output', { class: 'pl-color-hex' }));
    const meter = h('div', { class: 'pl-meter pl-kit-meter', role: 'img' }, h('b'));
    const formula = h('div', { class: 'pl-kit-formula' });
    const kpis = h('div', { class: 'pl-kit-kpis' });
    const why = h('p', { class: 'pl-kit-why' });
    body.append(swatch, controls.wrap, meter, formula, kpis, why);
    const update = () => {
      const r = Math.round(controls.get('r')), g = Math.round(controls.get('g')), b = Math.round(controls.get('b'));
      const hex = '#' + [r, g, b].map(value => clamp(value, 0, 255).toString(16).padStart(2, '0')).join('');
      const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      const dark_text = luminance > 0.55;
      swatch.style.background = `rgb(${r} ${g} ${b})`;
      swatch.style.color = dark_text ? '#08080a' : '#f7f7f5';
      swatch.querySelector('.pl-color-hex').textContent = hex;
      set_meter(meter.firstElementChild, luminance, `Brightness ${Math.round(luminance * 100)}%`);
      formula.textContent = `rgb(${r}, ${g}, ${b}) = ${hex}`;
      render_kpis(kpis, [
        ['Hex', hex, 'CSS colour'],
        ['Brightness', `${Math.round(luminance * 100)}%`, 'perceived luminance'],
        ['Text on swatch', dark_text ? 'Dark' : 'Light', 'for readable contrast']
      ]);
      why.textContent = `Red contributes ${Math.round(r / 255 * 100)}%, green ${Math.round(g / 255 * 100)}% and blue ${Math.round(b / 255 * 100)}% of each channel's maximum. ${dark_text ? 'The mix is light enough for dark text.' : 'The mix is dark enough for light text.'}`;
    };
    const reset = make_button('Reset mixer');
    reset.addEventListener('click', () => { controls.reset(); update(); });
    add_actions(body, reset);
    controls.on_input(update);
    update();
    return true;
  }

  function build_pixel(body, id, config) {
    const size = clamp(Math.round(Number(config.size) || 8), 4, 12);
    const palette = (Array.isArray(config.palette) && config.palette.length ? config.palette : [...PL.palette, '#f2f2f0'])
      .map(item => typeof item === 'string' ? item.trim() : '').filter(item => /^#[0-9a-f]{3,8}$/i.test(item));
    const colors = palette.length ? palette : [...PL.palette, '#f2f2f0'];
    let selected = colors[0];
    const cells = Array.from({ length: size * size }, () => null);
    const palette_host = h('div', { class: 'pl-pixel-palette' });
    const swatches = colors.map((color, color_index) => {
      const btn = h('button', { type: 'button', class: 'pl-pixel-swatch', 'aria-label': `Paint with ${color}`, 'aria-pressed': String(color_index === 0), style: { background: color } });
      btn.addEventListener('click', () => { selected = color; update_palette(); });
      palette_host.append(btn);
      return btn;
    });
    const eraser = h('button', { type: 'button', class: 'pl-pixel-swatch pl-pixel-eraser', 'aria-label': 'Erase pixel', 'aria-pressed': 'false', text: 'Erase' });
    eraser.addEventListener('click', () => { selected = null; update_palette(); });
    palette_host.append(eraser);
    const canvas = h('div', { class: 'pl-pixel-grid', style: { '--pl-pixel-size': String(size) } });
    const cell_buttons = cells.map((_, index) => {
      const cell = h('button', { type: 'button', class: 'pl-pixel-cell', 'aria-label': `Canvas cell ${index + 1}` });
      const paint = () => {
        cells[index] = selected;
        cell.style.background = selected || '';
        cell.classList.toggle('is-filled', !!selected);
        update_status();
      };
      cell.addEventListener('click', paint);
      cell.addEventListener('pointerenter', event => { if (event.buttons === 1) paint(); });
      canvas.append(cell);
      return cell;
    });
    const status = h('output', { class: 'pl-kit-counter', 'aria-live': 'polite' });
    body.append(h('div', { class: 'pl-kit-inline-meta' }, h('span', { class: 'hint', text: 'Pick a colour, then click or drag across the canvas.' }), status), palette_host, canvas);
    const update_palette = () => {
      swatches.forEach((btn, index) => { const active = selected === colors[index]; btn.classList.toggle('is-active', active); btn.setAttribute('aria-pressed', String(active)); });
      const erase = selected === null;
      eraser.classList.toggle('is-active', erase);
      eraser.setAttribute('aria-pressed', String(erase));
    };
    const update_status = () => {
      const filled = cells.filter(Boolean).length;
      status.textContent = `${filled} of ${cells.length} painted`;
    };
    const clear = make_button('Clear canvas');
    clear.addEventListener('click', () => {
      cells.fill(null);
      cell_buttons.forEach(cell => { cell.style.background = ''; cell.classList.remove('is-filled'); });
      update_status();
    });
    add_actions(body, clear);
    update_palette();
    update_status();
    return true;
  }

  function build_dice(body, id, config) {
    const sides = clamp(Math.round(Number(config.sides) || 6), 2, 20);
    const counts = new Array(sides).fill(0);
    let rolls = 0, total = 0, last = null;
    const kpis = h('div', { class: 'pl-kit-kpis' });
    const chart = h('div', { class: 'pl-dice-chart' });
    const rows = Array.from({ length: sides }, (_, index) => {
      const bar = h('b');
      const count = h('output', { text: '0' });
      const row = h('div', { class: 'pl-dice-row' },
        h('span', { class: 'pl-dice-label', text: String(index + 1) }),
        h('div', { class: 'pl-meter pl-dice-track', 'aria-hidden': 'true' }, bar),
        count);
      chart.append(row);
      return { bar, count };
    });
    const last_line = h('p', { class: 'pl-kit-why', role: 'status', 'aria-live': 'polite', text: `Roll the ${sides}-sided die to build the outcome distribution.` });
    body.append(kpis, chart, last_line);
    const render = () => {
      const max = Math.max(1, ...counts);
      const average = rolls ? total / rolls : 0;
      let mode = 0;
      counts.forEach((count, index) => { if (count > counts[mode]) mode = index; });
      rows.forEach((row, index) => {
        row.bar.style.width = `${counts[index] / max * 100}%`;
        row.count.textContent = String(counts[index]);
      });
      render_kpis(kpis, [
        ['Rolls', String(rolls), `1–${sides} equally likely`],
        ['Average roll', rolls ? f(average, 2) : '—', `expected ${f((sides + 1) / 2, 2)}`],
        ['Most frequent', rolls ? String(mode + 1) : '—', rolls ? `${counts[mode]} time${counts[mode] === 1 ? '' : 's'}` : 'no rolls yet']
      ]);
    };
    const roll = times => {
      for (let i = 0; i < times; i++) {
        const value = 1 + Math.floor(Math.random() * sides);
        counts[value - 1]++;
        rolls++;
        total += value;
        last = value;
      }
      last_line.textContent = last === null ? 'Roll the die to build the outcome distribution.'
        : `Last roll: ${last}. After ${rolls} rolls, the average is ${f(total / rolls, 2)} compared with the theoretical ${f((sides + 1) / 2, 2)}.`;
      render();
    };
    const roll_one = make_button('Roll once', true);
    const roll_ten = make_button('Roll 10 times');
    const reset = make_button('Reset counts');
    roll_one.addEventListener('click', () => roll(1));
    roll_ten.addEventListener('click', () => roll(10));
    reset.addEventListener('click', () => {
      counts.fill(0); rolls = 0; total = 0; last = null;
      last_line.textContent = `Roll the ${sides}-sided die to build the outcome distribution.`;
      render();
    });
    add_actions(body, roll_one, roll_ten, reset);
    render();
    return true;
  }

  /* ------------------------------------------------------------------ */
  /* Three.js interactive scenes                                         */
  /* ------------------------------------------------------------------ */

  const three_hex = (value, fallback) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
  const three_checkbox = (label, checked) => {
    const input = h('input', { type: 'checkbox', checked: checked ? true : undefined });
    const wrap = h('label', { class: 'pl-kit-check' }, input, h('span', { text: label }));
    return { wrap, input };
  };
  const three_select = (label, choices, value) => {
    const select = h('select');
    for (const [val, text] of choices) select.append(h('option', { value: val, text }));
    select.value = choices.some(item => item[0] === value) ? value : (choices[0]?.[0] ?? '');
    const wrap = h('div', { class: 'pl-field pl-kit-field' }, h('label', { text: label }), select);
    return { wrap, select };
  };
  const three_label = (THREE, text, color = '#f0f0ee') => {
    const canvas = doc.createElement('canvas');
    canvas.width = 192; canvas.height = 72;
    const paint = canvas.getContext('2d');
    if (!paint) return null;
    paint.font = '700 44px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    paint.textAlign = 'center'; paint.textBaseline = 'middle';
    paint.lineWidth = 6; paint.strokeStyle = 'rgba(5,5,5,.85)';
    paint.strokeText(text, 96, 38);
    paint.fillStyle = color; paint.fillText(text, 96, 38);
    const texture = new THREE.CanvasTexture(canvas);
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(1.05, 0.39, 1);
    sprite.renderOrder = 12;
    return sprite;
  };
  const three_stage = (body, id, label, height) => {
    const host = h('div', { class: 'pl-kit-3d', 'data-three': id });
    body.append(host);
    return { host, height };
  };
  const three_reset_button = (body, on_reset) => {
    const reset = make_button('Reset values');
    reset.addEventListener('click', on_reset);
    add_actions(body, reset);
    return reset;
  };

  function build_molecule(body, id, config) {
    const fallback_atoms = [
      { element: 'O', x: 0, y: 0.35, z: 0 }, { element: 'H', x: 1.15, y: -0.55, z: 0 }, { element: 'H', x: -1.15, y: -0.55, z: 0 }
    ];
    const source_atoms = list(config.atoms).filter(atom => atom && typeof atom === 'object').slice(0, 24);
    const atoms = (source_atoms.length >= 2 ? source_atoms : fallback_atoms).map(atom => ({
      element: String(atom.element || 'C').trim().slice(0, 3) || 'C',
      x: clamp(Number(atom.x) || 0, -5, 5),
      y: clamp(Number(atom.y) || 0, -5, 5),
      z: clamp(Number(atom.z) || 0, -5, 5),
      label: typeof atom.label === 'string' && atom.label.trim() ? atom.label.trim() : ''
    }));
    const parsed_bonds = list(config.bonds).filter(bond => bond && Number.isInteger(Number(bond.a)) && Number.isInteger(Number(bond.b)))
      .map(bond => ({ a: Number(bond.a), b: Number(bond.b), order: clamp(Math.round(Number(bond.order) || 1), 1, 3) }))
      .filter(bond => bond.a >= 0 && bond.b >= 0 && bond.a < atoms.length && bond.b < atoms.length && bond.a !== bond.b);
    const bonds = parsed_bonds.length ? parsed_bonds : atoms.slice(1).map((_, index) => ({ a: index, b: index + 1, order: 1 }));
    const radius_by_element = { H: 0.34, C: 0.5, N: 0.47, O: 0.46, F: 0.4, S: 0.58, P: 0.56, Cl: 0.55 };
    const shade_by_element = { H: '#f4f6ff', C: '#6f7d95', N: '#5b8cff', O: '#ff6b6b', F: '#6ee7a8', S: '#ffd166', P: '#ff9f43', Cl: '#7ce38b', Br: '#c97a4a', I: '#a678e8' };
    const formula = typeof config.formula === 'string' && config.formula.trim() ? config.formula.trim() : atoms.map(atom => atom.element).join('');
    const controls = create_controls([
      c('atom', 'Atom size', 0.6, 1.7, 0.05, 1),
      c('bond', 'Bond thickness', 0.5, 2.2, 0.05, 1)
    ]);
    const stage = three_stage(body, id, formula, 300);
    const kpis = h('div', { class: 'pl-kit-kpis' });
    const why = h('p', { class: 'pl-kit-why' });
    body.append(controls.wrap, stage.host, kpis, why);
    render_kpis(kpis, [['Formula', formula, 'from config'], ['Atoms', String(atoms.length), 'vertices'], ['Bonds', String(bonds.length), 'connections']]);
    let api = null;
    let apply_scene = () => {};
    const apply = () => { apply_scene(); if (api && api.refresh) api.refresh(); };
    const update_why = () => {
      why.textContent = `${formula} is shown as a ball-and-stick model with ${atoms.length} atoms and ${bonds.length} bonds. Change atom size or bond thickness to separate the atoms from the bonds, and drag to inspect the geometry from another angle.`;
    };
    controls.on_input(apply);
    update_why();
    api = PL.three(stage.host, (THREE, ctx) => {
      const atom_meshes = [];
      const atom_labels = [];
      const bond_meshes = [];
      atoms.forEach((atom, index) => {
        const radius = radius_by_element[atom.element] || 0.48;
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(1, 28, 22),
          new THREE.MeshStandardMaterial({ color: three_hex(shade_by_element[atom.element], ctx.palette[index % ctx.palette.length]), roughness: 0.32, metalness: 0.18, emissive: new THREE.Color(three_hex(shade_by_element[atom.element], ctx.palette[index % ctx.palette.length])), emissiveIntensity: 0.06 })
        );
        mesh.position.set(atom.x, atom.y, atom.z);
        ctx.add(mesh);
        atom_meshes.push({ mesh, radius, atom });
        const label = three_label(THREE, atom.label || atom.element, '#f4f4f2');
        if (label) { ctx.add(label); atom_labels.push({ label, atom, radius }); }
      });
      const up = new THREE.Vector3(0, 1, 0);
      bonds.forEach((bond, index) => {
        const from = atoms[bond.a], to = atoms[bond.b];
        const start = new THREE.Vector3(from.x, from.y, from.z), end = new THREE.Vector3(to.x, to.y, to.z);
        const delta = end.clone().sub(start);
        const length = delta.length() || 0.001;
        const direction = delta.clone().normalize();
        const mid = start.clone().add(end).multiplyScalar(0.5);
        const quaternion = new THREE.Quaternion().setFromUnitVectors(up, direction);
        let perp = new THREE.Vector3().crossVectors(direction, up);
        if (perp.lengthSq() < 0.001) perp = new THREE.Vector3(1, 0, 0);
        perp.normalize();
        const offsets = bond.order === 1 ? [0] : bond.order === 2 ? [-0.11, 0.11] : [-0.18, 0, 0.18];
        offsets.forEach(offset => {
          const mesh = new THREE.Mesh(
            new THREE.CylinderGeometry(0.065, 0.065, length, 14),
            new THREE.MeshStandardMaterial({ color: 0xb9c2d6, roughness: 0.42, metalness: 0.3 })
          );
          mesh.quaternion.copy(quaternion);
          mesh.position.copy(mid).addScaledVector(perp, offset);
          ctx.add(mesh);
          bond_meshes.push(mesh);
        });
      });
      apply_scene = () => {
        const atom_scale = controls.get('atom'), bond_scale = controls.get('bond');
        atom_meshes.forEach(item => item.mesh.scale.setScalar(item.radius * atom_scale));
        atom_labels.forEach(item => item.label.position.set(item.atom.x, item.atom.y + item.radius * atom_scale + 0.34, item.atom.z));
        bond_meshes.forEach(mesh => mesh.scale.set(bond_scale, 1, bond_scale));
      };
      apply_scene();
      return null;
    }, { height: 300, label: `${formula} molecule`, camera: [0.5, 1.6, 6.2], target: [0, 0, 0], autoRotate: 0.22, hint: 'Drag or use arrow keys to rotate the molecule' });
    three_reset_button(body, () => {
      controls.reset(); controls.fields.forEach(item => item.show()); apply();
    });
    return true;
  }

  function build_solid(body, id, config) {
    const shapes = ['cube', 'sphere', 'tetrahedron', 'octahedron', 'icosahedron', 'torus', 'cone', 'cylinder'];
    const names = { cube: 'Cube', sphere: 'Sphere', tetrahedron: 'Tetrahedron', octahedron: 'Octahedron', icosahedron: 'Icosahedron', torus: 'Torus', cone: 'Cone', cylinder: 'Cylinder' };
    const requested = Array.isArray(config.shapes) && config.shapes.length
      ? config.shapes.filter(item => shapes.includes(item))
      : (shapes.includes(config.shape) ? [config.shape] : []);
    const choices = requested.length ? [...new Set(requested)].slice(0, 4) : ['cube', 'sphere', 'cone'];
    const initial = choices[0];
    const shape_control = three_select('Solid shape', choices.map(item => [item, names[item]]), initial);
    const controls = create_controls([c('opacity', 'Face opacity', 0.25, 1, 0.05, 0.78)]);
    const edges = three_checkbox('Show edges', true);
    const grid = h('div', { class: 'pl-kit-controls' }, shape_control.wrap, controls.wrap, edges.wrap);
    const stage = three_stage(body, id, config.title || 'Solid', 300);
    const kpis = h('div', { class: 'pl-kit-kpis' });
    const why = h('p', { class: 'pl-kit-why' });
    body.append(grid, stage.host, kpis, why);
    const geometry_cache = {};
    const stats_for = (THREE, geometry) => {
      const position = geometry.attributes.position;
      const vertices = position ? position.count : 0;
      const faces = geometry.index ? Math.round(geometry.index.count / 3) : Math.round(vertices / 3);
      const edge_geometry = new THREE.EdgesGeometry(geometry);
      const edges = Math.round((edge_geometry.attributes.position?.count || 0) / 2);
      edge_geometry.dispose();
      return { vertices, faces, edges };
    };
    let api = null;
    let shape_stats = {};
    let apply_scene = () => {};
    const update_copy = () => {
      const shape = shape_control.select.value;
      const stats = shape_stats[shape] || { vertices: 0, faces: 0, edges: 0 };
      render_kpis(kpis, [['Shape', names[shape] || shape, 'selected solid'], ['Faces', String(stats.faces), 'flat surfaces'], ['Vertices', String(stats.vertices), 'corners'], ['Edges', String(stats.edges), 'line segments']]);
      why.textContent = `The ${names[shape]?.toLowerCase() || shape} is shown as a translucent 3D solid. Drag to test how its silhouette changes with viewing angle; lower the face opacity or hide edges to see hidden structure.`;
    };
    const apply = () => { apply_scene(); if (api && api.refresh) api.refresh(); update_copy(); };
    shape_control.select.addEventListener('change', apply);
    controls.on_input(apply);
    edges.input.addEventListener('change', apply);
    api = PL.three(stage.host, (THREE, ctx) => {
      const groups = new Map();
      const materials = [];
      const edge_materials = [];
      const build_geometry = shape => {
        if (shape === 'cube') return new THREE.BoxGeometry(2.05, 2.05, 2.05);
        if (shape === 'sphere') return new THREE.SphereGeometry(1.35, 44, 30);
        if (shape === 'tetrahedron') return new THREE.TetrahedronGeometry(1.62);
        if (shape === 'octahedron') return new THREE.OctahedronGeometry(1.55);
        if (shape === 'icosahedron') return new THREE.IcosahedronGeometry(1.55);
        if (shape === 'torus') return new THREE.TorusGeometry(1.12, 0.42, 24, 60);
        if (shape === 'cone') return new THREE.ConeGeometry(1.22, 2.35, 40);
        return new THREE.CylinderGeometry(1.05, 1.05, 2.3, 40);
      };
      const solid_colors = { cube: 0x5aa9ff, sphere: 0xffb454, tetrahedron: 0xff6f8a, octahedron: 0x5fe3b5, icosahedron: 0xb08cff, torus: 0xff9a62, cone: 0x58c7ff, cylinder: 0x9be37a };
      const solid_edges = { cube: 0xa9d4ff, sphere: 0xffd9a3, tetrahedron: 0xffb3c1, octahedron: 0x9dffdc, icosahedron: 0xd9c8ff, torus: 0xffc7a8, cone: 0xa5e3ff, cylinder: 0xc8f5b5 };
      choices.forEach(shape => {
        const geometry = build_geometry(shape);
        geometry_cache[shape] = geometry;
        shape_stats[shape] = stats_for(THREE, geometry);
        const base_color = solid_colors[shape] || 0x5aa9ff;
        const material = new THREE.MeshStandardMaterial({ color: base_color, roughness: 0.34, metalness: 0.22, emissive: new THREE.Color(base_color), emissiveIntensity: 0.08, transparent: true, opacity: 0.78, flatShading: shape !== 'sphere' && shape !== 'torus' });
        const mesh = new THREE.Mesh(geometry, material);
        const edge_geometry = new THREE.EdgesGeometry(geometry, 18);
        const edge_material = new THREE.LineBasicMaterial({ color: solid_edges[shape] || 0xa9d4ff, transparent: true, opacity: 0.72 });
        const edge_lines = new THREE.LineSegments(edge_geometry, edge_material);
        const group = new THREE.Group();
        group.add(mesh, edge_lines);
        ctx.add(group);
        groups.set(shape, group);
        materials.push(material);
        edge_materials.push(edge_material);
      });
      apply_scene = () => {
        const selected = shape_control.select.value;
        const opacity = controls.get('opacity');
        const show_edges = edges.input.checked;
        for (const [shape, group] of groups) group.visible = shape === selected;
        materials.forEach(material => { material.opacity = opacity; });
        edge_materials.forEach(material => { material.opacity = Math.min(1, opacity + 0.12); });
        for (const group of groups.values()) group.children[1].visible = show_edges;
      };
      apply_scene();
      update_copy();
      return null;
    }, { height: 300, label: config.title || 'Geometric solid', camera: [3.6, 2.5, 4.3], target: [0, 0, 0], autoRotate: 0.26, hint: 'Drag to rotate the solid' });
    update_copy();
    three_reset_button(body, () => {
      shape_control.select.value = initial;
      controls.reset(); edges.input.checked = true;
      apply();
      update_copy();
    });
    return true;
  }

  function build_vector3d(body, id, config) {
    const raw = list(config.vectors).filter(item => item && typeof item === 'object').slice(0, 8);
    const vectors = (raw.length ? raw : [{ label: 'F', x: 3, y: 2, z: 1 }]).map(item => ({
      label: String(item.label || 'v').trim().slice(0, 14) || 'v',
      x: clamp(Number(item.x) || 0, -12, 12),
      y: clamp(Number(item.y) || 0, -12, 12),
      z: clamp(Number(item.z) || 0, -12, 12)
    }));
    const magnitudes = vectors.map(item => Math.hypot(item.x, item.y, item.z) || 0.001);
    const max_magnitude = Math.max(...magnitudes);
    const fit = Math.min(1, 3.2 / max_magnitude);
    const sum = vectors.reduce((acc, item) => ({ x: acc.x + item.x, y: acc.y + item.y, z: acc.z + item.z }), { x: 0, y: 0, z: 0 });
    const sum_magnitude = Math.hypot(sum.x, sum.y, sum.z);
    const controls = create_controls([c('scale', 'Display length', 0.5, 2, 0.05, 1)]);
    const components = three_checkbox('Show components', true);
    const grid_toggle = three_checkbox('Show grid', true);
    const grid = h('div', { class: 'pl-kit-controls' }, controls.wrap, components.wrap, grid_toggle.wrap);
    const stage = three_stage(body, id, config.title || '3D vectors', 300);
    const kpis = h('div', { class: 'pl-kit-kpis' });
    const why = h('p', { class: 'pl-kit-why' });
    body.append(grid, stage.host, kpis, why);
    render_kpis(kpis, [
      ...vectors.map((item, index) => [item.label, f(magnitudes[index], 2), `(${f(item.x, 1)}, ${f(item.y, 1)}, ${f(item.z, 1)})`]),
      ['Sum magnitude', f(sum_magnitude, 2), `(${f(sum.x, 1)}, ${f(sum.y, 1)}, ${f(sum.z, 1)})`]
    ]);
    let api = null;
    let apply_scene = () => {};
    const update_copy = () => {
      const scale = controls.get('scale');
      why.textContent = `Each arrow's length is proportional to the vector's magnitude; the display scale is ${f(scale, 2)}×. Component guides trace the x, y and z parts, so you can see how the parts add to the diagonal vector.`;
    };
    const apply = () => { apply_scene(); if (api && api.refresh) api.refresh(); update_copy(); };
    controls.on_input(apply);
    components.input.addEventListener('change', apply);
    grid_toggle.input.addEventListener('change', apply);
    api = PL.three(stage.host, (THREE, ctx) => {
      const grid = ctx.grid(7, 14, 0x5b6c9e);
      const axis_group = new THREE.Group();
      const axis_lines = [
        { color: 0xff6b7a, points: [[-3.4, 0, 0], [3.4, 0, 0]], label: 'X', at: [3.62, 0, 0], label_color: '#ff9aa3' },
        { color: 0x63e6a8, points: [[0, 0, 0], [0, 3.4, 0]], label: 'Y', at: [0, 3.62, 0], label_color: '#9ff0c8' },
        { color: 0x5aa9ff, points: [[0, 0, 0], [0, 0, 3.4]], label: 'Z', at: [0, 0, 3.62], label_color: '#9ccbff' }
      ];
      axis_lines.forEach(axis => {
        const geometry = new THREE.BufferGeometry().setFromPoints(axis.points.map(point => new THREE.Vector3(...point)));
        axis_group.add(new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: axis.color, transparent: true, opacity: 0.65 })));
        const label = three_label(THREE, axis.label, axis.label_color);
        if (label) { label.position.set(...axis.at); label.scale.set(0.52, 0.2, 1); axis_group.add(label); }
      });
      ctx.add(axis_group);
      const entries = vectors.map((vector, index) => {
        const direction = new THREE.Vector3(vector.x, vector.y, vector.z).normalize();
        const vector_color = three_hex(ctx.palette[index % ctx.palette.length], '#58c7ff');
        const arrow = new THREE.ArrowHelper(direction, new THREE.Vector3(0, 0, 0), 1, new THREE.Color(vector_color), 0.28, 0.17);
        const group = new THREE.Group();
        group.add(arrow);
        const component_path = [[0, 0, 0], [vector.x, 0, 0], [vector.x, vector.y, 0], [vector.x, vector.y, vector.z]].map(point => new THREE.Vector3(...point));
        const component_geometry = new THREE.BufferGeometry().setFromPoints(component_path);
        const component_line = new THREE.Line(component_geometry, new THREE.LineBasicMaterial({ color: vector_color, transparent: true, opacity: 0.5 }));
        component_line.scale.setScalar(fit);
        group.add(component_line);
        ctx.add(group);
        const label = three_label(THREE, vector.label, vector_color);
        if (label) ctx.add(label);
        return { vector, group, component_line, label, magnitude: magnitudes[index] };
      });
      apply_scene = () => {
        const scale = controls.get('scale');
        grid.visible = grid_toggle.input.checked;
        entries.forEach(entry => {
          const display = entry.magnitude * fit * scale;
          const arrow = entry.group.children[0];
          arrow.setLength(display, Math.min(0.36, display * 0.3), Math.min(0.2, display * 0.16));
          entry.component_line.visible = components.input.checked;
          if (entry.label) {
            const unit = { x: entry.vector.x / entry.magnitude, y: entry.vector.y / entry.magnitude, z: entry.vector.z / entry.magnitude };
            entry.label.position.set(unit.x * (display + 0.34), unit.y * (display + 0.34), unit.z * (display + 0.34));
          }
        });
      };
      apply_scene();
      return null;
    }, { height: 300, label: config.title || '3D vectors', camera: [4.7, 3.7, 5.1], target: [0, 0.3, 0], autoRotate: 0.16, hint: 'Drag to rotate the axes and vectors' });
    update_copy();
    three_reset_button(body, () => { controls.reset(); components.input.checked = true; grid_toggle.input.checked = true; apply(); });
    return true;
  }

  function build_orbital(body, id, config) {
    const valid = ['s', 'p', 'd'];
    const list_orbitals = Array.isArray(config.orbitals) ? config.orbitals.filter(item => valid.includes(item)) : (valid.includes(config.orbital) ? [config.orbital] : []);
    const choices = list_orbitals.length ? [...new Set(list_orbitals)] : ['s', 'p', 'd'];
    const initial = choices[0];
    const names = { s: 's orbital', p: 'p orbital', d: 'd orbital' };
    const notes = { s: '0 angular nodes', p: '1 angular node (nodal plane)', d: '2 angular nodes' };
    const orbital_control = three_select('Orbital', choices.map(item => [item, names[item]]), initial);
    const controls = create_controls([c('opacity', 'Cloud opacity', 0.2, 0.9, 0.05, 0.6), c('size', 'Orbital size', 0.6, 1.5, 0.05, 1)]);
    const nodes = three_checkbox('Show nodes', true);
    const top = h('div', { class: 'pl-kit-controls' }, orbital_control.wrap, controls.wrap, nodes.wrap);
    const stage = three_stage(body, id, config.title || 'Atomic orbital', 300);
    const kpis = h('div', { class: 'pl-kit-kpis' });
    const why = h('p', { class: 'pl-kit-why' });
    body.append(top, stage.host, kpis, why);
    let api = null;
    let apply_scene = () => {};
    const update_copy = () => {
      const selected = orbital_control.select.value;
      render_kpis(kpis, [['Orbital', names[selected], 'selected shape'], ['Angular nodes', String(valid.indexOf(selected)), 'surfaces where density is zero'], ['Size', `${f(controls.get('size'), 2)}×`, 'relative scale']]);
      why.textContent = selected === 's'
        ? 'An s orbital is spherically symmetric, so electron density depends on distance from the nucleus but not direction. It has no planar nodes.'
        : selected === 'p'
          ? 'A p orbital has two opposite lobes separated by a nodal plane through the nucleus. Rotate the view to see the gap where electron density falls to zero.'
          : 'A d orbital has four lobes of electron density and two angular nodes. Rotate the view to compare the lobes and the ring of density around the centre.';
    };
    const apply = () => { apply_scene(); if (api && api.refresh) api.refresh(); update_copy(); };
    orbital_control.select.addEventListener('change', apply);
    controls.on_input(apply);
    nodes.input.addEventListener('change', apply);
    api = PL.three(stage.host, (THREE, ctx) => {
      const groups = new Map();
      const orbital_colors = { s: 0x58c7ff, p: [0xff6f8a, 0x58c7ff], d: [0xb08cff, 0x5fe3b5] };
      const make_cloud_material = color => new THREE.MeshStandardMaterial({ color, roughness: 0.28, metalness: 0.2, emissive: new THREE.Color(color), emissiveIntensity: 0.12, transparent: true, opacity: 0.6, depthWrite: false });
      const make_node_material = opacity => new THREE.MeshBasicMaterial({ color: 0xcfe4ff, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false });
      const node_rings = new Map();
      const cloud_materials = [];
      choices.forEach(orbital => {
        const group = new THREE.Group();
        if (orbital === 's') {
          const material = make_cloud_material(orbital_colors.s);
          group.add(new THREE.Mesh(new THREE.SphereGeometry(1.15, 40, 28), material));
          cloud_materials.push(material);
        } else if (orbital === 'p') {
          [-1, 1].forEach((sign, lobe_index) => {
            const material = make_cloud_material(orbital_colors.p[lobe_index]);
            const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.72, 30, 22), material);
            lobe.scale.set(0.88, 1.5, 0.88);
            lobe.position.y = sign * 1.0;
            group.add(lobe);
            cloud_materials.push(material);
          });
        } else {
          [-1, 1].forEach((sign, lobe_index) => {
            const material = make_cloud_material(orbital_colors.d[lobe_index]);
            const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.66, 28, 22), material);
            lobe.scale.set(0.76, 1.28, 0.76);
            lobe.position.y = sign * 0.98;
            group.add(lobe);
            cloud_materials.push(material);
          });
          const ring_material = make_cloud_material(0xffc857);
          const ring = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.23, 20, 56), ring_material);
          ring.rotation.x = Math.PI / 2;
          group.add(ring);
          cloud_materials.push(ring_material);
        }
        ctx.add(group);
        groups.set(orbital, group);
        const node_group = new THREE.Group();
        if (orbital !== 's') {
          const disc = new THREE.Mesh(new THREE.CircleGeometry(1.55, 56), make_node_material(0.055));
          disc.rotation.x = -Math.PI / 2;
          const outline = new THREE.Mesh(new THREE.RingGeometry(1.54, 1.57, 64), make_node_material(0.34));
          outline.rotation.x = -Math.PI / 2;
          node_group.add(disc, outline);
          if (orbital === 'd') {
            const second = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.75, 48), make_node_material(0.2));
            second.rotation.x = Math.PI / 2;
            second.position.y = 0.01;
            node_group.add(second);
          }
        }
        group.add(node_group);
        node_rings.set(orbital, node_group);
      });
      apply_scene = () => {
        const selected = orbital_control.select.value;
        for (const [orbital, group] of groups) group.visible = orbital === selected;
        const size = controls.get('size'), opacity = controls.get('opacity');
        for (const group of groups.values()) group.scale.setScalar(size);
        cloud_materials.forEach(material => { material.opacity = opacity; });
        if (node_rings.has(selected)) node_rings.get(selected).visible = nodes.input.checked;
      };
      apply_scene();
      return null;
    }, { height: 300, label: config.title || 'Atomic orbital', camera: [3.7, 2.5, 4.8], target: [0, 0, 0], autoRotate: 0.32, hint: 'Drag to rotate the orbital' });
    update_copy();
    three_reset_button(body, () => { orbital_control.select.value = initial; controls.reset(); nodes.input.checked = true; apply(); });
    return true;
  }

  function build_orbit(body, id, config) {
    const raw_bodies = list(config.bodies).filter(body => body && typeof body === 'object').slice(0, 10);
    const source = raw_bodies.length >= 2 ? raw_bodies : [
      { name: 'Earth', radius: 2.2, size: 0.28, speed: 0.7 },
      { name: 'Mars', radius: 3.2, size: 0.22, speed: 0.45 }
    ];
    const bodies = source.map((body, index) => ({
      name: String(body.name || `Body ${index + 1}`).trim().slice(0, 24) || `Body ${index + 1}`,
      radius: clamp(Number(body.radius) || (2 + index), 0.7, 7.4),
      size: clamp(Number(body.size) || 0.26, 0.1, 0.7),
      speed: clamp(Number(body.speed) || 0.6, -3, 3),
      color: three_hex(body.color, ['#5aa9ff', '#ff8a5c', '#ffd166', '#a78bfa', '#4fd6a5', '#ff7eb6', '#7dd3fc', '#fb923c'][index % 8])
    }));
    const central = typeof config.central === 'string' && config.central.trim() ? config.central.trim().slice(0, 24) : 'Central body';
    const controls = create_controls([c('speed', 'Time speed', 0, 2.5, 0.05, 1), c('spacing', 'Orbit spacing', 0.7, 1.4, 0.05, 1)]);
    const paths = three_checkbox('Show orbit paths', true);
    const top = h('div', { class: 'pl-kit-controls' }, controls.wrap, paths.wrap);
    const stage = three_stage(body, id, config.title || 'Orbital system', 320);
    const kpis = h('div', { class: 'pl-kit-kpis' });
    const why = h('p', { class: 'pl-kit-why' });
    body.append(top, stage.host, kpis, why);
    render_kpis(kpis, [
      ['Central body', central, 'fixed at the centre'],
      ['Orbiting bodies', String(bodies.length), bodies.map(body => body.name).join(', ').slice(0, 48)],
      ['Fastest', [...bodies].sort((a, b) => Math.abs(b.speed) - Math.abs(a.speed))[0].name, 'highest angular speed']
    ]);
    let api = null;
    let apply_scene = () => {};
    const update_copy = () => {
      const speed = controls.get('speed'), spacing = controls.get('spacing');
      why.textContent = speed === 0
        ? 'Time is paused: drag to orbit the system and compare the planets’ positions. Raise time speed to start their motion again.'
        : `At ${f(speed, 2)}× time speed, bodies with larger orbital speed complete more of each orbit in the same time. Orbit spacing is ${f(spacing, 2)}×, which changes only the drawn distance from ${central}, not the shown speed.`;
    };
    const apply = () => { apply_scene(); if (api && api.refresh) api.refresh(); update_copy(); };
    controls.on_input(apply);
    paths.input.addEventListener('change', apply);
    api = PL.three(stage.host, (THREE, ctx) => {
      const central_mesh = new THREE.Mesh(new THREE.SphereGeometry(0.56, 32, 24), new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: 0xff8a1f, emissiveIntensity: 1.15, roughness: 0.45 }));
      ctx.add(central_mesh);
      const entries = bodies.map((body, index) => {
        const angle = index * 2.15 + 0.4;
        const body_color = new THREE.Color(body.color);
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(body.size, 24, 18), new THREE.MeshStandardMaterial({ color: body_color, emissive: body_color, emissiveIntensity: 0.14, roughness: 0.4, metalness: 0.14 }));
        const ring_geometry = new THREE.RingGeometry(body.radius - 0.014, body.radius + 0.014, 96);
        const ring = new THREE.Mesh(ring_geometry, new THREE.MeshBasicMaterial({ color: body_color, transparent: true, opacity: 0.42, side: THREE.DoubleSide }));
        ring.rotation.x = Math.PI / 2;
        ctx.add(mesh, ring);
        const label = three_label(THREE, body.name, body.color);
        if (label) ctx.add(label);
        return { body, mesh, ring, label, angle };
      });
      const position = () => {
        const spacing = controls.get('spacing');
        entries.forEach(entry => {
          const radius = entry.body.radius * spacing;
          entry.ring.scale.setScalar(spacing);
          entry.ring.visible = paths.input.checked;
          entry.mesh.position.set(Math.cos(entry.angle) * radius, 0, Math.sin(entry.angle) * radius);
          if (entry.label) {
            entry.label.position.set(entry.mesh.position.x, entry.mesh.position.y + entry.body.size + 0.38, entry.mesh.position.z);
            entry.label.scale.set(Math.min(1.25, Math.max(0.7, entry.body.name.length * 0.15)), 0.34, 1);
          }
        });
      };
      apply_scene = position;
      position();
      return {
        update(_time, dt) {
          if (!(dt > 0)) return;
          const speed = controls.get('speed');
          if (speed <= 0) return;
          entries.forEach(entry => { entry.angle += dt * speed * entry.body.speed * 0.62; });
          position();
        }
      };
    }, { height: 320, label: config.title || 'Orbital system', camera: [0, 5.5, 8.6], target: [0, 0, 0], autoRotate: 0.14, hint: 'Drag to tilt the orbital plane' });
    update_copy();
    three_reset_button(body, () => { controls.reset(); paths.input.checked = true; apply(); });
    return true;
  }

  function build_surface(body, id, config) {
    const valid = ['paraboloid', 'saddle', 'plane', 'ripple', 'gaussian'];
    const formulas = {
      paraboloid: 'z = 0.35(x² + y²)',
      saddle: 'z = 0.38(x² − y²)',
      plane: 'z = 0.55x + 0.3y',
      ripple: 'z = 0.9 cos(2.1r) e^(−0.1r²)',
      gaussian: 'z = 2.3 e^(−(x² + y²)/2.2)'
    };
    const requested = Array.isArray(config.surfaces) ? config.surfaces.filter(item => valid.includes(item)) : (valid.includes(config.surface) ? [config.surface] : []);
    const choices = requested.length ? [...new Set(requested)].slice(0, 4) : ['paraboloid', 'saddle', 'ripple'];
    const names = { paraboloid: 'Paraboloid', saddle: 'Saddle', plane: 'Tilted plane', ripple: 'Ripple', gaussian: 'Gaussian hill' };
    const initial = choices[0];
    const surface_control = three_select('Surface family', choices.map(item => [item, names[item]]), initial);
    const controls = create_controls([c('height', 'Height scale', 0.5, 1.8, 0.05, 1), c('opacity', 'Surface opacity', 0.35, 1, 0.05, 0.85)]);
    const wire = three_checkbox('Wireframe', false);
    const top = h('div', { class: 'pl-kit-controls' }, surface_control.wrap, controls.wrap, wire.wrap);
    const stage = three_stage(body, id, config.title || '3D surface', 320);
    const kpis = h('div', { class: 'pl-kit-kpis' });
    const why = h('p', { class: 'pl-kit-why' });
    body.append(top, stage.host, kpis, why);
    let api = null;
    let apply_scene = () => {};
    const z_ranges = {};
    const evaluate = (kind, x, y) => {
      if (kind === 'paraboloid') return 0.35 * (x * x + y * y);
      if (kind === 'saddle') return 0.38 * (x * x - y * y);
      if (kind === 'plane') return 0.55 * x + 0.3 * y;
      if (kind === 'ripple') return 0.9 * Math.cos(Math.hypot(x, y) * 2.1) * Math.exp(-0.1 * (x * x + y * y));
      return 2.3 * Math.exp(-(x * x + y * y) / 2.2);
    };
    const update_copy = () => {
      const selected = surface_control.select.value;
      const height = controls.get('height');
      const range = z_ranges[selected] || { min: 0, max: 0 };
      render_kpis(kpis, [
        ['Surface', names[selected], 'selected family'],
        ['Equation', formulas[selected], 'domain x, y ∈ [−2.6, 2.6]'],
        ['Height range', `${f(range.min * height, 2)} to ${f(range.max * height, 2)}`, 'after height scaling']
      ]);
      why.textContent = selected === 'paraboloid'
        ? 'A circular paraboloid curves upward equally in every horizontal direction. Raising the height scale stretches the bowl vertically without changing its domain.'
        : selected === 'saddle'
          ? 'A saddle curves upward along one axis and downward along the other. Rotate the surface to see how the same point can slope in opposite directions.'
          : selected === 'plane'
            ? 'A plane has constant steepness in each direction: moving along x changes z by 0.55 per unit and moving along y changes z by 0.30 per unit.'
            : selected === 'ripple'
              ? 'A ripple alternates crests and troughs with distance from the centre while fading toward the edge. Height scaling changes their amplitude.'
              : 'A Gaussian hill peaks at the centre and falls off smoothly in a bell shape. Its symmetry means every horizontal direction sees the same profile through the peak.';
    };
    const apply = () => { apply_scene(); if (api && api.refresh) api.refresh(); update_copy(); };
    surface_control.select.addEventListener('change', apply);
    controls.on_input(apply);
    wire.input.addEventListener('change', apply);
    api = PL.three(stage.host, (THREE, ctx) => {
      const groups = new Map();
      const materials = new Map();
      const surface_palettes = {
        paraboloid: ['#1f6fff', '#5fe3ff'], saddle: ['#ff4d6d', '#ffb703'], plane: ['#ffb703', '#fb5607'],
        ripple: ['#36c5ff', '#b388ff'], gaussian: ['#7c4dff', '#ff8fab']
      };
      const build_geometry = kind => {
        const segments = 38;
        const size = 5.2;
        const vertices = [], indices = [];
        let min = Infinity, max = -Infinity;
        for (let row = 0; row <= segments; row++) {
          const y = -size / 2 + (row / segments) * size;
          for (let col = 0; col <= segments; col++) {
            const x = -size / 2 + (col / segments) * size;
            const z = evaluate(kind, x, y);
            min = Math.min(min, z); max = Math.max(max, z);
            vertices.push(x, z, y);
          }
        }
        for (let row = 0; row < segments; row++) {
          for (let col = 0; col < segments; col++) {
            const a = row * (segments + 1) + col, b = a + 1, c = a + segments + 1, d = c + 1;
            indices.push(a, c, b, b, c, d);
          }
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
        geometry.setIndex(indices);
        geometry.computeVertexNormals();
        const palette = surface_palettes[kind] || ['#36c5ff', '#b388ff'];
        const from = new THREE.Color(palette[0]), to = new THREE.Color(palette[1]), shade = new THREE.Color();
        const colors = [];
        for (let i = 1; i < vertices.length; i += 3) {
          const t = max === min ? 0.5 : (vertices[i] - min) / (max - min);
          shade.copy(from).lerp(to, t);
          colors.push(shade.r, shade.g, shade.b);
        }
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
        z_ranges[kind] = { min, max };
        return geometry;
      };
      choices.forEach((kind, index) => {
        const geometry = build_geometry(kind);
        const material = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, emissive: 0x1a1f3a, emissiveIntensity: 0.25, roughness: 0.36, metalness: 0.16, side: THREE.DoubleSide, transparent: true, opacity: 0.85, flatShading: false });
        const mesh = new THREE.Mesh(geometry, material);
        const group = new THREE.Group();
        group.add(mesh);
        ctx.add(group);
        groups.set(kind, group);
        materials.set(kind, material);
      });
      apply_scene = () => {
        const selected = surface_control.select.value;
        const height = controls.get('height'), opacity = controls.get('opacity');
        for (const [kind, group] of groups) {
          group.visible = kind === selected;
          group.scale.set(1, height, 1);
        }
        for (const material of materials.values()) {
          material.opacity = opacity;
          material.wireframe = wire.input.checked;
        }
      };
      apply_scene();
      return null;
    }, { height: 320, label: config.title || '3D surface', camera: [4.7, 4.2, 5.8], target: [0, 0.5, 0], autoRotate: 0.28, hint: 'Drag to rotate the 3D surface' });
    update_copy();
    three_reset_button(body, () => { surface_control.select.value = initial; controls.reset(); wire.input.checked = false; apply(); });
    return true;
  }

  function build_three(body, id, config) {
    if (id === 'molecule-viewer') return build_molecule(body, id, config);
    if (id === 'solid-viewer') return build_solid(body, id, config);
    if (id === 'vector-3d') return build_vector3d(body, id, config);
    if (id === 'orbital-viewer') return build_orbital(body, id, config);
    if (id === 'orbit-viewer') return build_orbit(body, id, config);
    if (id === 'surface-3d') return build_surface(body, id, config);
    return false;
  }

  /* MORE_KINDS */

  /* ------------------------------------------------------------------ */
  /* Component kinds                                                     */
  /* ------------------------------------------------------------------ */

  const KIND_BY_ID = new Map();
  const register_kind = (kind, ids) => { for (const id of ids) KIND_BY_ID.set(id, kind); };
  register_kind('choice', ['quiz-check', 'exit-ticket', 'true-false', 'misconception-check', 'vocab-quiz', 'formula-chooser', 'cause-picker', 'prediction-check', 'multi-select', 'odd-one-out']);
  register_kind('sort', ['categorize', 'sort-bins', 'evidence-sorter', 'pros-cons-sort', 'primary-secondary-sort', 'fact-opinion-sort', 'cause-effect-sort', 'examples-non-examples']);
  register_kind('sequence', ['steps-sequencer', 'timeline-order', 'pipeline-order', 'paragraph-order', 'event-order', 'derivation-order', 'sentence-builder', 'word-order']);
  register_kind('match', ['matching-pairs', 'match-terms', 'match-symbols', 'match-examples', 'match-causes', 'match-formulas', 'match-meaning', 'match-processes']);
  register_kind('flashcards', ['flashcard-deck', 'term-cards', 'formula-cards', 'qa-cards', 'cloze-cards', 'rapid-recall']);
  register_kind('retrieval', ['retrieval-practice']);
  register_kind('confidence', ['confidence-check']);
  register_kind('steps', ['worked-example', 'socratic-steps', 'derivation-steps', 'debug-steps', 'scenario-branch', 'case-study-steps']);
  register_kind('timeline', ['timeline-scrubber', 'event-chain']);
  register_kind('cloze', ['cloze-passage', 'fill-blanks', 'missing-word']);
  register_kind('input', ['short-answer', 'spelling-practice', 'definition-builder', 'formula-input', 'unit-input']);
  register_kind('highlight', ['word-highlight']);
  register_kind('letter', ['letter-reveal']);
  register_kind('checklist', ['checklist', 'goal-tracker', 'study-plan-builder', 'rubric-check']);
  register_kind('priority', ['priority-matrix']);
  register_kind('decision', ['decision-matrix']);
  register_kind('proscons', ['pros-cons-weigh']);
  register_kind('concept', ['concept-map']);
  register_kind('color', ['color-mixer']);
  register_kind('pixel', ['pixel-art']);
  register_kind('dice', ['dice-lab']);
  register_kind('three', ['molecule-viewer', 'solid-viewer', 'vector-3d', 'orbital-viewer', 'orbit-viewer', 'surface-3d']);

  const BUILDERS = {
    numeric: build_numeric,
    plot: build_plot,
    choice: build_choice,
    sort: build_sort,
    sequence: build_sequence,
    match: build_match,
    flashcards: build_flashcards,
    retrieval: build_retrieval,
    confidence: build_confidence,
    steps: build_steps,
    timeline: build_timeline,
    cloze: build_cloze,
    input: build_input,
    highlight: build_highlight,
    letter: build_letter,
    checklist: build_checklist,
    priority: build_priority,
    decision: build_decision,
    proscons: build_proscons,
    concept: build_concept,
    color: build_color,
    pixel: build_pixel,
    dice: build_dice,
    three: build_three
  };

  const legacy_ids = new Set(['tabs', 'stepper', 'choice', 'reveal', 'hotspots', 'accordion']);
  function mount_component(container) {
    if (!container || container.dataset.plReady || container.dataset.plMounted) return;
    const id = container.getAttribute('data-pl') || '';
    if (!id || legacy_ids.has(id)) return;
    const kind = NUMERIC[id] ? 'numeric' : PLOTS[id] ? 'plot' : KIND_BY_ID.get(id);
    const builder = kind && BUILDERS[kind];
    if (!builder) return;
    const config = read_config(container);
    if (!config || typeof config !== 'object' || Array.isArray(config)) return;
    container.dataset.plMounted = '1';
    const title = (typeof config.title === 'string' && config.title.trim()) || titleize(id);
    const prompt = typeof config.prompt === 'string' ? config.prompt.trim() : '';
    const head = h('header', { class: 'pl-kit-head' },
      h('div', { class: 'pl-kit-heading' },
        h('span', { class: 'pl-kit-tag', text: 'Interactive' }),
        h('h3', { class: 'pl-kit-title', text: title }),
        ...(prompt ? [h('p', { class: 'pl-kit-prompt', text: prompt })] : [])));
    const body = h('div', { class: 'pl-kit-body' });
    const root = h('section', { class: 'pl-kit', 'aria-label': title }, head, body);
    container.replaceChildren(root);
    try {
      const built = builder(body, id, config);
      if (built === false) {
        body.append(h('p', { class: 'pl-kit-why', text: 'Set a title and at least one supporting detail in the component config to use this block.' }));
      }
    } catch (error) {
      console.error('PL component failed to mount', id, error);
      body.replaceChildren(h('p', { class: 'pl-kit-why', text: 'This interactive block could not be displayed.' }));
    }
  }

  function mount_components(root = doc) {
    if (!root || typeof root.querySelectorAll !== 'function') return;
    root.querySelectorAll('[data-pl]').forEach(mount_component);
  }

  PL.on_mount(mount_components);
  if (doc.readyState !== 'loading') setTimeout(() => mount_components(), 0);
  window.PL.mount_components = mount_components;
})();
