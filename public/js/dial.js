import { ZONE_RADII, clampDial } from '/shared/gameLogic.js';
import { sound } from './sound.js';

const CX = 180;
const CY = 186;
const R = 146;
const SVG_NS = 'http://www.w3.org/2000/svg';

function polarPoint(value, radius = R) {
  const degFromUp = (value - 50) * 1.8;
  const rad = ((degFromUp - 90) * Math.PI) / 180;
  return {
    x: CX + radius * Math.cos(rad),
    y: CY + radius * Math.sin(rad)
  };
}

function wedgePath(startVal, endVal, radius = R) {
  const s = Math.max(-5, Math.min(105, startVal));
  const e = Math.max(-5, Math.min(105, endVal));
  const p1 = polarPoint(s, radius);
  const p2 = polarPoint(e, radius);
  const largeArc = Math.abs(e - s) * 1.8 > 180 ? 1 : 0;
  return `M ${CX} ${CY} L ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)} Z`;
}

function el(tag, attrs = {}, text = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  if (text !== null) {
    node.textContent = text;
  }
  return node;
}

export class WavelengthDial {
  constructor(container, { onChange } = {}) {
    this.container = container;
    this.onChange = onChange;
    this.dragging = false;
    this.state = {
      value: 50,
      target: null,
      showTarget: false,
      interactive: false,
      myColor: '#ff5e7e',
      showMyNeedle: false,
      revealNeedles: [] // [{ playerId, name, color, value, isClosest }]
    };

    this._buildSvg();
  }

  _buildSvg() {
    this.container.innerHTML = '';
    const svg = el('svg', {
      viewBox: '0 0 360 220',
      class: 'wavelength-svg',
      role: 'img',
      'aria-label': 'Wavelength Spectrum Dial'
    });

    const defs = el('defs');

    // Clip path for semicircular wheel
    const clip = el('clipPath', { id: 'wl-wheel-clip' });
    clip.appendChild(
      el('path', {
        d: `M ${CX - R} ${CY} A ${R} ${R} 0 0 1 ${CX + R} ${CY} L ${CX} ${CY} Z`
      })
    );
    defs.appendChild(clip);

    // Subtle wheel gradient
    const bgGrad = el('linearGradient', { id: 'wl-wheel-bg', x1: '0%', y1: '0%', x2: '100%', y2: '0%' });
    bgGrad.appendChild(el('stop', { offset: '0%', 'stop-color': '#2e1d35' }));
    bgGrad.appendChild(el('stop', { offset: '50%', 'stop-color': '#18223d' }));
    bgGrad.appendChild(el('stop', { offset: '100%', 'stop-color': '#132f48' }));
    defs.appendChild(bgGrad);

    // Shutter metallic gradient
    const shutterGrad = el('linearGradient', { id: 'wl-shutter-grad', x1: '0%', y1: '0%', x2: '0%', y2: '100%' });
    shutterGrad.appendChild(el('stop', { offset: '0%', 'stop-color': '#253358' }));
    shutterGrad.appendChild(el('stop', { offset: '100%', 'stop-color': '#141d36' }));
    defs.appendChild(shutterGrad);

    svg.appendChild(defs);

    // Outer decorative bezel
    svg.appendChild(
      el('path', {
        d: `M ${CX - R - 8} ${CY} A ${R + 8} ${R + 8} 0 0 1 ${CX + R + 8} ${CY} L ${CX - R - 8} ${CY} Z`,
        fill: '#0e1529',
        stroke: 'rgba(255,255,255,0.12)',
        'stroke-width': '1.5'
      })
    );

    // Wheel base semicircle
    svg.appendChild(
      el('path', {
        d: `M ${CX - R} ${CY} A ${R} ${R} 0 0 1 ${CX + R} ${CY} Z`,
        fill: 'url(#wl-wheel-bg)'
      })
    );

    // Target wedges group (clipped to wheel)
    this.wedgesGroup = el('g', { 'clip-path': 'url(#wl-wheel-clip)' });
    svg.appendChild(this.wedgesGroup);

    // Subtle tick marks along rim
    const ticksGroup = el('g');
    for (let v = 0; v <= 100; v += 5) {
      const isMajor = v % 25 === 0;
      const pOut = polarPoint(v, R);
      const pIn = polarPoint(v, isMajor ? R - 11 : R - 6);
      ticksGroup.appendChild(
        el('line', {
          x1: pIn.x.toFixed(2),
          y1: pIn.y.toFixed(2),
          x2: pOut.x.toFixed(2),
          y2: pOut.y.toFixed(2),
          stroke: isMajor ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.18)',
          'stroke-width': isMajor ? '2' : '1'
        })
      );
    }
    svg.appendChild(ticksGroup);

    // Shutter cover (hides target when guessing)
    this.shutterGroup = el('g', { class: 'shutter-group', 'clip-path': 'url(#wl-wheel-clip)' });
    this.shutterGroup.appendChild(
      el('path', {
        d: `M ${CX - R} ${CY} A ${R} ${R} 0 0 1 ${CX + R} ${CY} Z`,
        fill: 'url(#wl-shutter-grad)'
      })
    );
    for (const ringR of [118, 88, 58]) {
      this.shutterGroup.appendChild(
        el('path', {
          d: `M ${CX - ringR} ${CY} A ${ringR} ${ringR} 0 0 1 ${CX + ringR} ${CY}`,
          fill: 'none',
          stroke: 'rgba(255,255,255,0.06)',
          'stroke-width': '1.5'
        })
      );
    }
    this.shutterLabel = el(
      'text',
      {
        x: CX,
        y: CY - 62,
        'text-anchor': 'middle',
        fill: 'rgba(255,255,255,0.45)',
        'font-size': '12',
        'font-weight': '700',
        'letter-spacing': '2'
      },
      'TARGET HIDDEN'
    );
    this.shutterGroup.appendChild(this.shutterLabel);
    svg.appendChild(this.shutterGroup);

    // Reveal needles layer
    this.revealGroup = el('g');
    svg.appendChild(this.revealGroup);

    // Single player interactive needle layer
    this.myNeedleGroup = el('g');
    this.myNeedleLine = el('line', {
      x1: CX,
      y1: CY,
      x2: CX,
      y2: CY - R + 6,
      stroke: '#ff5e7e',
      'stroke-width': '4.5',
      'stroke-linecap': 'round'
    });
    this.myNeedleKnob = el('circle', {
      cx: CX,
      cy: CY - R + 6,
      r: '10',
      fill: '#ff5e7e',
      stroke: '#ffffff',
      'stroke-width': '2.5'
    });
    this.myNeedleGroup.appendChild(this.myNeedleLine);
    this.myNeedleGroup.appendChild(this.myNeedleKnob);
    svg.appendChild(this.myNeedleGroup);

    // Center hub cap
    svg.appendChild(
      el('circle', {
        cx: CX,
        cy: CY,
        r: '15',
        fill: '#0f172a',
        stroke: 'rgba(255,255,255,0.35)',
        'stroke-width': '2.5'
      })
    );
    svg.appendChild(
      el('circle', {
        cx: CX,
        cy: CY,
        r: '5',
        fill: '#ffffff'
      })
    );

    // Left/Right baseline endpoints
    svg.appendChild(
      el(
        'text',
        {
          x: CX - R - 2,
          y: CY + 18,
          'text-anchor': 'start',
          fill: '#fb7185',
          'font-size': '11',
          'font-weight': '700'
        },
        '0'
      )
    );
    svg.appendChild(
      el(
        'text',
        {
          x: CX + R + 2,
          y: CY + 18,
          'text-anchor': 'end',
          fill: '#38bdf8',
          'font-size': '11',
          'font-weight': '700'
        },
        '100'
      )
    );

    this.svg = svg;
    this.container.appendChild(svg);
    this._bindPointerEvents();
  }

  _bindPointerEvents() {
    const updateFromClient = (clientX, clientY) => {
      const rect = this.svg.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const svgX = ((clientX - rect.left) / rect.width) * 360;
      const svgY = ((clientY - rect.top) / rect.height) * 220;

      const dx = svgX - CX;
      const dy = Math.min(0, svgY - CY);
      // If user drags slightly below horizontal baseline near edges, keep snapping cleanly to 0 or 100
      let angleRad = Math.atan2(dy, dx);
      if (svgY > CY + 4) {
        angleRad = dx < 0 ? -Math.PI : 0;
      }
      const degFromUp = (angleRad * 180) / Math.PI + 90;
      const val = clampDial(50 + degFromUp / 1.8);

      if (val !== this.state.value) {
        this.state.value = val;
        this._renderMyNeedle();
        sound.playDialTick(val);
        if (this.onChange) this.onChange(val);
      }
    };

    this.svg.addEventListener('pointerdown', (e) => {
      if (!this.state.interactive) return;
      e.preventDefault();
      this.dragging = true;
      this.svg.setPointerCapture(e.pointerId);
      updateFromClient(e.clientX, e.clientY);
    });

    this.svg.addEventListener('pointermove', (e) => {
      if (!this.dragging || !this.state.interactive) return;
      e.preventDefault();
      updateFromClient(e.clientX, e.clientY);
    });

    const endDrag = (e) => {
      if (!this.dragging) return;
      this.dragging = false;
      try {
        this.svg.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if not captured
      }
    };

    this.svg.addEventListener('pointerup', endDrag);
    this.svg.addEventListener('pointercancel', endDrag);
  }

  update(nextState) {
    Object.assign(this.state, nextState);
    this._renderWedges();
    this._renderShutter();
    this._renderMyNeedle();
    this._renderRevealNeedles();
  }

  _renderWedges() {
    this.wedgesGroup.innerHTML = '';
    if (this.state.target === null || this.state.target === undefined) return;

    const t = this.state.target;

    // Outer (2 pts)
    this.wedgesGroup.appendChild(
      el('path', {
        d: wedgePath(t - ZONE_RADII.outer, t + ZONE_RADII.outer),
        fill: '#38bdf8',
        opacity: '0.88'
      })
    );
    // Inner (3 pts)
    this.wedgesGroup.appendChild(
      el('path', {
        d: wedgePath(t - ZONE_RADII.inner, t + ZONE_RADII.inner),
        fill: '#fb923c',
        opacity: '0.95'
      })
    );
    // Bullseye (4 pts)
    this.wedgesGroup.appendChild(
      el('path', {
        d: wedgePath(t - ZONE_RADII.bullseye, t + ZONE_RADII.bullseye),
        fill: '#fbbf24'
      })
    );

    // Zone labels
    const labelSpots = [
      { v: t, text: '4', color: '#0f172a' },
      { v: t - (ZONE_RADII.bullseye + ZONE_RADII.inner) / 2, text: '3', color: '#0f172a' },
      { v: t + (ZONE_RADII.bullseye + ZONE_RADII.inner) / 2, text: '3', color: '#0f172a' },
      { v: t - (ZONE_RADII.inner + ZONE_RADII.outer) / 2, text: '2', color: '#0f172a' },
      { v: t + (ZONE_RADII.inner + ZONE_RADII.outer) / 2, text: '2', color: '#0f172a' }
    ];

    for (const spot of labelSpots) {
      if (spot.v < 3 || spot.v > 97) continue;
      const pt = polarPoint(spot.v, R - 26);
      this.wedgesGroup.appendChild(
        el(
          'text',
          {
            x: pt.x.toFixed(2),
            y: (pt.y + 4).toFixed(2),
            'text-anchor': 'middle',
            fill: spot.color,
            'font-size': '13',
            'font-weight': '800'
          },
          spot.text
        )
      );
    }
  }

  _renderShutter() {
    if (this.state.showTarget) {
      this.shutterGroup.classList.add('open');
    } else {
      this.shutterGroup.classList.remove('open');
    }
  }

  _renderMyNeedle() {
    if (!this.state.showMyNeedle) {
      this.myNeedleGroup.style.display = 'none';
      return;
    }
    this.myNeedleGroup.style.display = '';
    const tip = polarPoint(this.state.value, R - 4);
    this.myNeedleLine.setAttribute('x2', tip.x.toFixed(2));
    this.myNeedleLine.setAttribute('y2', tip.y.toFixed(2));
    this.myNeedleLine.setAttribute('stroke', this.state.myColor);

    this.myNeedleKnob.setAttribute('cx', tip.x.toFixed(2));
    this.myNeedleKnob.setAttribute('cy', tip.y.toFixed(2));
    this.myNeedleKnob.setAttribute('fill', this.state.myColor);
    this.myNeedleKnob.setAttribute('r', this.state.interactive ? '11' : '7');
    this.svg.style.cursor = this.state.interactive ? 'grab' : 'default';
  }

  _renderRevealNeedles() {
    this.revealGroup.innerHTML = '';
    const needles = this.state.revealNeedles || [];
    if (needles.length === 0) return;

    // Sort by value so nearby needles can alternate badge radii cleanly
    const sorted = [...needles].sort((a, b) => a.value - b.value);
    const radiiSlots = [R + 12, R - 18, R - 44];

    sorted.forEach((n, idx) => {
      let slotIndex = 0;
      if (idx > 0 && Math.abs(n.value - sorted[idx - 1].value) < 9) {
        slotIndex = idx % radiiSlots.length;
      }
      const badgeR = radiiSlots[slotIndex];
      const tip = polarPoint(n.value, R + 2);
      const badgePt = polarPoint(n.value, badgeR);

      const g = el('g', { class: 'reveal-needle-group' });
      g.appendChild(
        el('line', {
          x1: CX,
          y1: CY,
          x2: tip.x.toFixed(2),
          y2: tip.y.toFixed(2),
          stroke: n.color,
          'stroke-width': n.isClosest ? '4.5' : '3',
          'stroke-linecap': 'round',
          opacity: n.isClosest ? '1' : '0.92'
        })
      );

      // Badge circle with initial(s)
      const initials = (n.name || '?').trim().slice(0, 2).toUpperCase();
      g.appendChild(
        el('circle', {
          cx: badgePt.x.toFixed(2),
          cy: badgePt.y.toFixed(2),
          r: n.isClosest ? '13' : '11',
          fill: n.color,
          stroke: n.isClosest ? '#fbbf24' : '#0b1020',
          'stroke-width': n.isClosest ? '3' : '2'
        })
      );
      g.appendChild(
        el(
          'text',
          {
            x: badgePt.x.toFixed(2),
            y: (badgePt.y + 4).toFixed(2),
            'text-anchor': 'middle',
            fill: '#0b1020',
            'font-size': '9.5',
            'font-weight': '800'
          },
          initials
        )
      );

      if (n.isClosest) {
        g.appendChild(
          el(
            'text',
            {
              x: badgePt.x.toFixed(2),
              y: (badgePt.y - 16).toFixed(2),
              'text-anchor': 'middle',
              'font-size': '13'
            },
            '👑'
          )
        );
      }

      this.revealGroup.appendChild(g);
    });
  }
}
