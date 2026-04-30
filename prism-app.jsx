/* global React, ReactDOM, useTweaks, TweaksPanel, TweakSection, TweakSlider, TweakToggle, TweakRadio */
const { useState, useEffect, useRef, useMemo } = React;

const TRACK_A = { title: 'NIGHTSHADE BLOOM', artist: 'KAIRA / 04', key: '7A · A min', duration: 374, bpm: 124.0, color: '#ff3fa8' };
const TRACK_B = { title: 'OBSIDIAN MIRROR', artist: 'VESPER × NULL.SET', key: '7A · A min', duration: 412, bpm: 124.0, color: '#2ce8ff' };

const DEFAULTS = /*EDITMODE-BEGIN*/{
  "demoMode": "live",
  "showSkeleton": true,
  "showLegend": true,
  "skeletonColor": "rainbow",
  "particleDensity": 0.7,
  "showCorona": true,
  "showOrbits": true
}/*EDITMODE-END*/;

const HAND_BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[0,17],[17,18],[18,19],[19,20]];
const BASE_HAND = [
  [0,0.85,0],
  [-0.42,0.55,0],[-0.55,0.20,0],[-0.62,-0.10,0],[-0.65,-0.35,0],
  [-0.22,0.20,0],[-0.25,-0.20,0],[-0.27,-0.50,0],[-0.28,-0.78,0],
  [-0.05,0.20,0],[-0.07,-0.25,0],[-0.08,-0.60,0],[-0.08,-0.92,0],
  [0.13,0.22,0],[0.18,-0.20,0],[0.21,-0.52,0],[0.23,-0.80,0],
  [0.30,0.30,0],[0.40,-0.05,0],[0.46,-0.32,0],[0.50,-0.55,0],
];
const FINGERS = { thumb:[1,2,3,4], index:[5,6,7,8], middle:[9,10,11,12], ring:[13,14,15,16], pinky:[17,18,19,20] };
function curl(pts, idxs, amt) {
  const mcp = pts[idxs[0]];
  for (let i = 1; i < idxs.length; i++) {
    const idx = idxs[i];
    const t = (i / (idxs.length-1)) * amt;
    pts[idx] = [pts[idx][0]*(1-t)+mcp[0]*t, pts[idx][1]*(1-t)+(mcp[1]+0.15)*t, 0];
  }
}
function buildHand(g, spread=0) {
  const pts = BASE_HAND.map(p=>[...p]);
  pts.forEach((p,i)=>{ if(i>0) p[0]+=p[0]*spread*0.6; });
  if (g==='fist') { curl(pts,FINGERS.thumb,0.6); ['index','middle','ring','pinky'].forEach(f=>curl(pts,FINGERS[f],0.95)); }
  else if (g==='peace') { curl(pts,FINGERS.thumb,0.5); curl(pts,FINGERS.ring,0.92); curl(pts,FINGERS.pinky,0.92); }
  else if (g==='pinch') {
    pts[4]=[-0.19,-0.26,0]; pts[3]=[-0.34,0.10,0];
    pts[8]=[-0.11,-0.34,0]; pts[7]=[-0.19,-0.40,0];
    curl(pts,FINGERS.middle,0.4); curl(pts,FINGERS.ring,0.55); curl(pts,FINGERS.pinky,0.55);
  } else if (g==='point') {
    curl(pts,FINGERS.thumb,0.4);
    ['middle','ring','pinky'].forEach(f=>curl(pts,FINGERS[f],0.92));
  }
  return pts;
}
const mirror = pts => pts.map(p=>[-p[0],p[1],p[2]]);

const DEMO = [
  { t: 0,  L:{g:'open',x:0.30,y:0.60}, R:{g:'open',x:0.70,y:0.55}, narr:'TRACKING ESTABLISHED · BOTH HANDS' },
  { t: 3,  L:{g:'open',x:0.18,y:0.60}, R:{g:'open',x:0.70,y:0.40}, narr:'CROSSFADE → ORBIT A · VOLUME UP' },
  { t: 6,  L:{g:'open',x:0.50,y:0.60}, R:{g:'open',x:0.70,y:0.28}, narr:'CENTER MIX · 50/50 BLEND' },
  { t: 9,  L:{g:'pinch',x:0.50,y:0.60}, R:{g:'open',x:0.70,y:0.28}, narr:'PINCH · SCRATCHING ORBIT A' },
  { t: 12, L:{g:'open',x:0.50,y:0.60}, R:{g:'peace',x:0.70,y:0.28}, narr:'PEACE · 4-BAR LOOP ENGAGED' },
  { t: 15, L:{g:'open',x:0.82,y:0.60}, R:{g:'peace',x:0.70,y:0.28}, narr:'CROSSFADE → ORBIT B (LOOP HOLDING)' },
  { t: 18, L:{g:'point',x:0.50,y:0.55,s:0.5}, R:{g:'point',x:0.50,y:0.45,s:0.5}, narr:'SPREAD · HIGH-PASS SWEEP' },
  { t: 21, L:{g:'point',x:0.50,y:0.55,s:-0.3}, R:{g:'point',x:0.50,y:0.45,s:-0.3}, narr:'COMPRESS · LOW-PASS' },
  { t: 24, L:{g:'fist',x:0.40,y:0.60}, R:{g:'fist',x:0.60,y:0.60}, narr:'⚡ DOUBLE FIST · DROP TRIGGERED' },
  { t: 27, L:{g:'open',x:0.35,y:0.60}, R:{g:'open',x:0.65,y:0.30}, narr:'POST-DROP · RECOVERY' },
];
const LOOP = 30;

function HandSkeleton({ gesture, x, y, side, spread, color, conf, detected }) {
  const pts = useMemo(() => {
    let p = buildHand(gesture, spread || 0);
    if (side === 'left') p = mirror(p);
    return p;
  }, [gesture, spread, side]);
  if (!detected) return null;
  const sz = 130;
  const cx = x * 1920, cy = y * 1080;
  return (
    <g style={{ opacity: 0.9 + (conf || 0.9) * 0.1 }}>
      {HAND_BONES.map(([a,b],i)=>(
        <line key={i} x1={cx+pts[a][0]*sz} y1={cy+pts[a][1]*sz} x2={cx+pts[b][0]*sz} y2={cy+pts[b][1]*sz}
          stroke={color} strokeWidth="2" strokeLinecap="round" />
      ))}
      {pts.map((p,i)=>{
        const tip = [4,8,12,16,20].includes(i);
        const wrist = i===0;
        const r = wrist?5:tip?4:3;
        return <circle key={i} cx={cx+p[0]*sz} cy={cy+p[1]*sz} r={r}
          fill={tip?color:'#0a0418'} stroke={color} strokeWidth="1.2"
          style={{ filter: tip?`drop-shadow(0 0 8px ${color})`:'none' }} />;
      })}
    </g>
  );
}

function genWaveData(seed, n=90) {
  const out = []; let s = seed;
  const r = ()=>{ s = (s*9301+49297)%233280; return s/233280; };
  for (let i = 0; i < n; i++) {
    const t = i/n;
    let env;
    if (t<0.08) env = t/0.08*0.5;
    else if (t<0.22) env = 0.5+(t-0.08)/0.14*0.4;
    else if (t<0.45) env = 0.95+Math.sin(t*80)*0.05;
    else if (t<0.55) env = 0.55;
    else if (t<0.85) env = 0.92+Math.sin(t*80)*0.07;
    else env = Math.max(0.05, 0.85-(t-0.85)*4);
    out.push(env * (0.65 + r()*0.35));
  }
  return out;
}

function PolarWaveform({ cx, cy, r0, r1, position, data, color, gain, scratch, isA }) {
  const n = data.length;
  return (
    <g>
      <circle cx={cx} cy={cy} r={r0} fill="none" stroke={color} strokeOpacity="0.18" strokeWidth="1" strokeDasharray="2 4" />
      <circle cx={cx} cy={cy} r={r1} fill="none" stroke={color} strokeOpacity="0.18" strokeWidth="1" strokeDasharray="2 4" />
      {data.map((v, i) => {
        const t = i / n;
        const dir = isA ? -1 : 1;
        const angle = -Math.PI/2 + dir * t * Math.PI;
        const played = t < position;
        const current = Math.abs(t - position) < 0.005;
        const len = (r1 - r0) * v * gain;
        const innerR = r0;
        const outerR = r0 + len + (current ? 10 : 0) + scratch * 4;
        const x1 = cx + Math.cos(angle) * innerR;
        const y1 = cy + Math.sin(angle) * innerR;
        const x2 = cx + Math.cos(angle) * outerR;
        const y2 = cy + Math.sin(angle) * outerR;
        return (
          <line key={i} x1={x1} y1={y1} x2={x2} y2={y2}
            stroke={current ? '#ffffff' : color}
            strokeWidth={current ? 3 : 1.5}
            strokeOpacity={played ? 0.3 : 0.95}
            strokeLinecap="round"
            style={current ? { filter: `drop-shadow(0 0 12px ${color})` } : undefined}
          />
        );
      })}
    </g>
  );
}

function SpectrumCorona({ cx, cy, r, t, energy, drop }) {
  const bars = 64;
  return (
    <g style={{ filter: `blur(${0.5 + drop}px)` }}>
      {[...Array(bars)].map((_, i) => {
        const angle = (i / bars) * Math.PI * 2;
        const freqEnergy = Math.exp(-i / bars * 3) * 0.6 + 0.4;
        const wobble = Math.sin(t * 8 + i * 0.5) * 0.5 + 0.5;
        const len = (15 + freqEnergy * wobble * 35) * energy * (1 + drop * 1.5);
        const x1 = cx + Math.cos(angle) * r;
        const y1 = cy + Math.sin(angle) * r;
        const x2 = cx + Math.cos(angle) * (r + len);
        const y2 = cy + Math.sin(angle) * (r + len);
        const hue = (i / bars) * 360;
        return (
          <line key={i}
            x1={x1} y1={y1} x2={x2} y2={y2}
            stroke={`hsl(${hue}, 90%, 65%)`}
            strokeWidth="1.8" strokeOpacity={0.65 + drop * 0.35}
          />
        );
      })}
    </g>
  );
}

function CenterOracle({ cx, cy, bpm, beat, crossfade }) {
  const beatPulse = Math.exp(-((beat % 0.25) * 8));
  return (
    <g>
      <circle cx={cx} cy={cy} r="98" fill="none" stroke="var(--lilac)" strokeWidth="1" strokeOpacity="0.5" />
      <circle cx={cx} cy={cy} r="92" fill="none" stroke="var(--lilac)" strokeWidth="1" strokeOpacity="0.2" strokeDasharray="1 8" />
      <circle cx={cx} cy={cy} r="80"
        fill="rgba(10, 4, 24, 0.85)"
        stroke="#ffffff" strokeWidth="1.5"
        style={{ filter: `drop-shadow(0 0 ${12 + beatPulse * 28}px rgba(255, 255, 255, 0.7))` }} />
      {/* tick marks 0-15 with rainbow gradient */}
      {[...Array(16)].map((_, i) => {
        const a = (i / 16) * Math.PI * 2 - Math.PI / 2;
        const r1 = 80, r2 = i % 4 === 0 ? 70 : 75;
        const x1 = cx + Math.cos(a) * r1;
        const y1 = cy + Math.sin(a) * r1;
        const x2 = cx + Math.cos(a) * r2;
        const y2 = cy + Math.sin(a) * r2;
        const isCurr = Math.floor(beat * 16) % 16 === i;
        const tickHue = (i / 16) * 360;
        const color = isCurr ? '#ffffff' : i % 4 === 0 ? `hsl(${tickHue}, 85%, 70%)` : 'rgba(201, 139, 255, 0.5)';
        return (
          <line key={i} x1={x1} y1={y1} x2={x2} y2={y2}
            stroke={color}
            strokeWidth={isCurr ? 2.5 : i % 4 === 0 ? 1.5 : 1}
            strokeOpacity={isCurr ? 1 : 0.8}
            style={{ filter: isCurr ? `drop-shadow(0 0 8px #fff)` : i%4===0 ? `drop-shadow(0 0 4px hsl(${tickHue}, 85%, 70%))` : 'none' }} />
        );
      })}
      {/* crossfade dot inside */}
      <line x1={cx - 50} y1={cy + 22} x2={cx + 50} y2={cy + 22} stroke="rgba(201, 139, 255, 0.5)" strokeWidth="0.5" />
      <circle cx={cx + crossfade * 50} cy={cy + 22} r="3.5"
        fill={crossfade < 0 ? '#ff3fa8' : crossfade > 0 ? '#2ce8ff' : '#ffffff'}
        style={{ filter: `drop-shadow(0 0 6px currentColor)` }} />
      {/* BPM */}
      <text x={cx} y={cy - 14} textAnchor="middle"
        style={{ fontFamily: 'var(--display)', fontSize: 38, fontWeight: 300, letterSpacing: '-0.03em', fill: '#ffffff', filter: 'drop-shadow(0 0 10px rgba(255,255,255,0.6))' }}
        className="num">
        {bpm.toFixed(1)}
      </text>
      <text x={cx} y={cy + 4} textAnchor="middle"
        style={{ fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: '0.32em', fill: 'var(--ink-dim)' }}>
        BPM · 4/4
      </text>
      <text x={cx} y={cy + 38} textAnchor="middle"
        style={{ fontFamily: 'var(--mono)', fontSize: 8, letterSpacing: '0.28em',
          fill: crossfade < -0.05 ? '#ff3fa8' : crossfade > 0.05 ? '#2ce8ff' : 'var(--lilac)' }}>
        ◆ XFADE {crossfade >= 0 ? '+' : ''}{crossfade.toFixed(2)} ◆
      </text>
    </g>
  );
}

function LoopRing({ cx, cy, r, active, t, beat }) {
  if (!active) return null;
  const rotation = (t * 30) % 360;
  return (
    <g style={{ transform: `rotate(${rotation}deg)`, transformOrigin: `${cx}px ${cy}px` }}>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--lime)" strokeWidth="1.5" strokeOpacity="0.8"
        strokeDasharray="20 8" style={{ filter: 'drop-shadow(0 0 10px var(--lime-glow))' }} />
      {[0,1,2,3].map(i => {
        const a = (i / 4) * Math.PI * 2 - Math.PI / 2;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        const lit = Math.floor(beat * 4) === i;
        return (
          <g key={i}>
            <circle cx={x} cy={y} r={lit ? 8 : 4} fill="var(--lime)" fillOpacity={lit ? 1 : 0.6}
              style={{ filter: 'drop-shadow(0 0 10px var(--lime-glow))' }} />
            <circle cx={x} cy={y} r={lit ? 14 : 8} fill="none" stroke="var(--lime)" strokeWidth="1" strokeOpacity={lit ? 0.5 : 0.2} />
          </g>
        );
      })}
    </g>
  );
}

function FilterCurve({ cx, cy, r, value }) {
  if (Math.abs(value) < 0.02) return null;
  const startA = -Math.PI / 2 - 0.15;
  const sweep = value * 0.6;
  const endA = startA + sweep;
  const x1 = cx + Math.cos(startA) * r;
  const y1 = cy + Math.sin(startA) * r;
  const x2 = cx + Math.cos(endA) * r;
  const y2 = cy + Math.sin(endA) * r;
  const large = Math.abs(sweep) > Math.PI ? 1 : 0;
  const dir = sweep > 0 ? 1 : 0;
  const col = value > 0 ? 'var(--rose)' : 'var(--lilac)';
  return (
    <g>
      <path d={`M ${x1} ${y1} A ${r} ${r} 0 ${large} ${dir} ${x2} ${y2}`}
        fill="none" stroke={col} strokeWidth="3.5" strokeLinecap="round"
        style={{ filter: `drop-shadow(0 0 10px ${col})` }} />
      <circle cx={x2} cy={y2} r="6" fill={col}
        style={{ filter: `drop-shadow(0 0 10px ${col})` }} />
    </g>
  );
}

function ParticleField({ cx, cy, t, density, drop }) {
  const n = Math.floor(50 * density);
  return (
    <g style={{ opacity: 0.75 }}>
      {[...Array(n)].map((_, i) => {
        const seed = i * 137.5;
        const angle = (seed + t * (10 + (i%5)*3)) * 0.0174533 % (Math.PI * 2);
        const dist = 380 + Math.sin(t * 0.5 + i) * 60 + drop * 80;
        const x = cx + Math.cos(angle) * dist;
        const y = cy + Math.sin(angle) * dist;
        const size = 1 + Math.sin(t * 2 + i) * 0.5 + drop * 1.5;
        const op = 0.3 + Math.sin(t + i) * 0.3 + drop * 0.5;
        const hue = (i * 31 + t * 20) % 360;
        const c = `hsl(${hue}, 90%, 70%)`;
        return <circle key={i} cx={x} cy={y} r={size} fill={c} opacity={op} />;
      })}
    </g>
  );
}

function TrackCard({ track, side, gain, position }) {
  const isA = side === 'left';
  return (
    <div style={{
      position: 'absolute', top: 56, [side]: 56, width: 380,
      pointerEvents: 'none', textAlign: side === 'left' ? 'left' : 'right',
    }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, justifyContent: side==='right' ? 'flex-end' : 'flex-start', marginBottom: 8 }}>
        <div style={{
          fontFamily: 'var(--serif)', fontStyle: 'italic',
          fontSize: 64, fontWeight: 400,
          color: track.color,
          lineHeight: 0.9, letterSpacing: '-0.02em',
          textShadow: `0 0 28px ${track.color}, 0 0 48px ${track.color}88`,
        }}>{isA ? 'A' : 'B'}</div>
        <div style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '0.24em', color: 'var(--ink-dim)' }}>
          ORBIT<br/>{isA ? 'PORT' : 'STBD'}
        </div>
      </div>
      <div style={{ height: 1, background: `linear-gradient(${side==='left'?'90deg':'270deg'}, ${track.color} 0%, transparent 100%)`, marginBottom: 10, boxShadow: `0 0 8px ${track.color}` }} />
      <div style={{
        fontFamily: 'var(--display)', fontSize: 22, fontWeight: 600,
        letterSpacing: '0.02em', color: 'var(--ink)',
        lineHeight: 1.05, marginBottom: 4,
      }}>{track.title}</div>
      <div style={{ fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '0.18em', color: 'var(--ink-dim)', marginBottom: 14 }}>
        {track.artist}
      </div>
      <MiniWave color={track.color} position={position} side={side} />
      <div style={{ display: 'flex', gap: 18, marginTop: 12, justifyContent: side==='right' ? 'flex-end' : 'flex-start', flexWrap: 'wrap' }}>
        <Stat label="KEY" value={track.key} />
        <Stat label="BPM" value={track.bpm.toFixed(1)} />
        <Stat label="POS" value={`${fmtT(position * track.duration)}/${fmtT(track.duration)}`} />
        <Stat label="GAIN" value={`${(gain * 100).toFixed(0)}%`} active={gain > 0.5} color={track.color} />
      </div>
    </div>
  );
}

function DeckControls({ deck, side, deckData, sendWS }) {
  const color = side === 'left' ? 'var(--magenta)' : 'var(--cyan)';
  const colorHex = side === 'left' ? '#ff3fa8' : '#2ce8ff';
  const eq = { lo: deckData?.eqLo ?? 0, mid: deckData?.eqMid ?? 0, hi: deckData?.eqHi ?? 0 };
  const hotCues = deckData?.hotCues || {};

  function send(obj) { sendWS(obj); }
  function setEQ(band, val) { send({ type:'eq', deck, band, value: parseFloat(val) }); }
  function toggleFX(fx) { send({ type:'fx', deck, fx, on: !deckData?.[fx === 'echo' ? 'fxEcho' : 'fxFlanger'] }); }
  function hotcue(index, action) { send({ type:'hotcue', deck, index, action }); }
  function sync() { send({ type:'sync', deck }); }
  function nudge(dir) { send({ type:'nudge', deck, dir }); }
  function togglePlay() { send({ type:'command', action: `toggle_${deck}` }); }

  const knob = (band, label) => (
    <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:4 }}>
      <div style={{ fontSize:8, letterSpacing:'0.2em', color:'var(--ink-faint)' }}>{label}</div>
      <input type="range" min={-12} max={12} step={0.5} value={eq[band]}
        onChange={e => setEQ(band, e.target.value)}
        style={{ writingMode:'vertical-lr', direction:'rtl', height:60, width:20, cursor:'pointer',
          accentColor: colorHex }} />
      <div style={{ fontSize:8, color: Math.abs(eq[band]) > 0.5 ? colorHex : 'var(--ink-faint)',
        fontFamily:'var(--mono)' }} className="num">
        {eq[band] > 0 ? '+' : ''}{eq[band].toFixed(1)}
      </div>
    </div>
  );

  return (
    <div style={{
      position:'absolute', top:370, [side==='left'?'left':'right']: 56, width:380,
      fontFamily:'var(--mono)',
    }}>
      {/* Play / Sync / Nudge row */}
      <div style={{ display:'flex', gap:8, marginBottom:12, justifyContent: side==='right'?'flex-end':'flex-start' }}>
        <button onClick={togglePlay} style={btnStyle(deckData?.playing ? colorHex : 'rgba(255,255,255,0.3)', deckData?.playing)}>
          {deckData?.playing ? '⏸' : '▶'}
        </button>
        <button onClick={sync} style={btnStyle('#c98bff', false)}>SYNC</button>
        <button onMouseDown={() => nudge(-1)} onMouseUp={() => nudge(0)} style={btnStyle('#ff8a3d', false)}>◀ NUDGE</button>
        <button onMouseDown={() => nudge(1)} onMouseUp={() => nudge(0)} style={btnStyle('#ff8a3d', false)}>NUDGE ▶</button>
      </div>

      {/* EQ row */}
      <div style={{ display:'flex', gap:16, alignItems:'flex-end', marginBottom:12,
        justifyContent: side==='right'?'flex-end':'flex-start' }}>
        <div style={{ fontSize:9, letterSpacing:'0.2em', color:'var(--ink-dim)', marginBottom:4 }}>EQ</div>
        {knob('lo','LO')}
        {knob('mid','MID')}
        {knob('hi','HI')}
        {/* FX */}
        <div style={{ display:'flex', flexDirection:'column', gap:4, marginLeft:8 }}>
          <button onClick={() => toggleFX('echo')}
            style={btnStyle('#b8ff3f', deckData?.fxEcho)}>ECHO</button>
          <button onClick={() => toggleFX('flanger')}
            style={btnStyle('#c98bff', deckData?.fxFlanger)}>FLNG</button>
        </div>
      </div>

      {/* Hot cues */}
      <div style={{ display:'flex', gap:6, justifyContent: side==='right'?'flex-end':'flex-start' }}>
        <div style={{ fontSize:9, letterSpacing:'0.2em', color:'var(--ink-dim)', alignSelf:'center', marginRight:4 }}>CUE</div>
        {[0,1,2,3].map(i => (
          <div key={i} style={{ display:'flex', flexDirection:'column', gap:3 }}>
            <button onClick={() => hotcue(i, 'jump')}
              style={{ ...btnStyle(colorHex, i in hotCues), minWidth:42, fontSize:10 }}>
              {i in hotCues ? `▶${i+1}` : `${i+1}`}
            </button>
            <button onClick={() => hotcue(i, 'set')}
              style={{ ...btnStyle('rgba(255,255,255,0.3)', false), fontSize:8, padding:'2px 6px' }}>
              SET
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function btnStyle(color, active) {
  return {
    background: active ? `${color}22` : 'rgba(255,255,255,0.04)',
    border: `1px solid ${active ? color : 'rgba(255,255,255,0.12)'}`,
    color: active ? color : 'var(--ink-dim)',
    padding:'4px 10px', borderRadius:4, cursor:'pointer',
    fontSize:9, fontFamily:'var(--mono)', letterSpacing:'0.15em',
    textShadow: active ? `0 0 8px ${color}` : 'none',
  };
}

function Stat({ label, value, active, color }) {
  return (
    <div>
      <div style={{ fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: '0.22em', color: 'var(--ink-faint)' }}>{label}</div>
      <div className="num" style={{
        fontFamily: 'var(--mono)', fontSize: 13, fontWeight: 500,
        color: active ? (color || '#ffffff') : 'var(--ink)',
        letterSpacing: '0.05em',
        textShadow: active ? `0 0 10px ${color || 'rgba(255,255,255,0.7)'}` : 'none',
      }}>{value}</div>
    </div>
  );
}

function MiniWave({ color, position, side }) {
  const data = useMemo(() => genWaveData(side === 'left' ? 71 : 137, 90), [side]);
  return (
    <div style={{ position: 'relative', height: 36, display: 'flex', alignItems: 'center', gap: 1 }}>
      {data.map((v, i) => {
        const t = i / data.length;
        const played = t < position;
        const curr = Math.abs(t - position) < 0.012;
        return (
          <div key={i} style={{
            flex: 1, height: `${v * 100}%`, minHeight: 1,
            background: curr ? '#ffffff' : color,
            opacity: played ? 0.3 : curr ? 1 : 0.85,
            boxShadow: curr ? `0 0 8px ${color}` : 'none',
          }} />
        );
      })}
      <div style={{
        position: 'absolute', top: -3, bottom: -3,
        left: `${position * 100}%`, width: 1, background: '#ffffff',
        boxShadow: `0 0 8px ${color}`,
      }} />
    </div>
  );
}

const fmtT = s => `${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`;

function StatusBar({ fps, latency, isLive, wsConnected, recording, recTime, onToggleRecord }) {
  return (
    <div style={{
      position: 'absolute', top: 0, left: 0, right: 0, height: 36,
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '0 32px',
      borderBottom: '1px solid var(--hair)',
      background: 'rgba(10, 4, 24, 0.8)', backdropFilter: 'blur(10px)',
      zIndex: 30,
      fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '0.22em', color: 'var(--ink-dim)',
    }}>
      <div style={{ display: 'flex', gap: 28, alignItems: 'center' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--lime)', boxShadow: '0 0 10px var(--lime)', animation: 'pulse 2s infinite' }} />
          REC <span style={{ color: 'var(--lime)' }}>CAM01·1080P·60FPS</span>
        </span>
        <span>EUNICE.HAND <span style={{ color: 'var(--cyan)' }} className="num">v2.4.1</span></span>
        <span><span className="num">{fps}</span>FPS</span>
        <span><span className="num">{latency}</span>MS</span>
      </div>
      {/* DJINN logo with rainbow gradient */}
      <div style={{
        fontFamily: 'var(--display)', fontSize: 16, fontWeight: 700,
        letterSpacing: '0.5em',
        background: 'linear-gradient(90deg, #ff3fa8 0%, #c98bff 25%, #ffffff 50%, #2ce8ff 75%, #b8ff3f 100%)',
        WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent',
        filter: 'drop-shadow(0 0 14px rgba(255, 255, 255, 0.4))',
        paddingLeft: '0.5em',
      }}>
        D · J · I · N · N
      </div>
      <div style={{ display: 'flex', gap: 20, alignItems: 'center' }}>
        <span>MODE <span style={{ color: 'var(--magenta)' }}>PRISM</span></span>
        <span>SR <span className="num">44k</span></span>
        <RecordButton recording={recording} recTime={recTime} onStart={onToggleRecord} onStop={onToggleRecord} />
        <span style={{ color: isLive ? (wsConnected ? 'var(--lime)' : 'var(--orange)') : 'var(--ink-dim)' }}>
          {isLive ? (wsConnected ? '● LIVE' : '◌ CONN…') : '◆ DEMO'}
        </span>
      </div>
    </div>
  );
}

function NarrationLine({ text }) {
  return (
    <div style={{
      position: 'absolute', top: 980, left: '50%', transform: 'translateX(-50%)',
      fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '0.32em',
      color: '#ffffff',
      padding: '8px 24px',
      border: '1px solid var(--hair-bright)',
      background: 'rgba(10, 4, 24, 0.7)', backdropFilter: 'blur(6px)',
      textShadow: '0 0 10px var(--accent-glow)',
      whiteSpace: 'nowrap', pointerEvents: 'none', zIndex: 11,
    }}>
      <span style={{ color: 'var(--magenta)' }}>›</span> {text}
    </div>
  );
}

function HandReadout({ side, gesture, conf, x, y, role, accent }) {
  const corner = side === 'left' ? { left: 56, bottom: 80 } : { right: 56, bottom: 80 };
  return (
    <div style={{
      position: 'absolute', ...corner,
      width: 280, pointerEvents: 'none',
      textAlign: side === 'left' ? 'left' : 'right',
    }}>
      <div style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '0.24em', color: accent }}>
        {side === 'left' ? 'L · ' : 'R · '}{role}
      </div>
      <div style={{
        fontFamily: 'var(--display)', fontSize: 36, fontWeight: 500,
        letterSpacing: '-0.01em', color: '#ffffff',
        textTransform: 'uppercase', lineHeight: 1,
        textShadow: `0 0 20px ${accent}`,
        margin: '4px 0',
      }}>{gesture}</div>
      <div style={{ fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: '0.2em', color: 'var(--ink-dim)' }} className="num">
        CONF {(conf * 100).toFixed(1)}%  ·  X{x.toFixed(2)} Y{y.toFixed(2)}
      </div>
    </div>
  );
}

function VolumeArc({ cx, cy, r, value, active }) {
  const startA = -Math.PI * 0.45;
  const endA = Math.PI * 0.45;
  const span = endA - startA;
  const filled = startA + span * value;
  const bgPath = `M ${cx + Math.cos(startA)*r} ${cy + Math.sin(startA)*r} A ${r} ${r} 0 0 1 ${cx + Math.cos(endA)*r} ${cy + Math.sin(endA)*r}`;
  const filledPath = `M ${cx + Math.cos(startA)*r} ${cy + Math.sin(startA)*r} A ${r} ${r} 0 0 1 ${cx + Math.cos(filled)*r} ${cy + Math.sin(filled)*r}`;
  return (
    <g>
      <defs>
        <linearGradient id="volGrad" x1="0%" y1="100%" x2="0%" y2="0%">
          <stop offset="0%" stopColor="#2ce8ff" />
          <stop offset="50%" stopColor="#b8ff3f" />
          <stop offset="80%" stopColor="#ff8a3d" />
          <stop offset="100%" stopColor="#ff3fa8" />
        </linearGradient>
      </defs>
      <path d={bgPath} fill="none" stroke="var(--hair-bright)" strokeWidth="2" strokeOpacity="0.4" />
      <path d={filledPath} fill="none" stroke="url(#volGrad)" strokeWidth="3.5" strokeLinecap="round"
        style={{ filter: 'drop-shadow(0 0 10px rgba(255, 138, 61, 0.7))' }} />
      {[...Array(11)].map((_, i) => {
        const a = startA + (i / 10) * span;
        const x1 = cx + Math.cos(a) * (r - 8);
        const y1 = cy + Math.sin(a) * (r - 8);
        const x2 = cx + Math.cos(a) * (r - 4);
        const y2 = cy + Math.sin(a) * (r - 4);
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--lilac)" strokeOpacity={i % 5 === 0 ? 0.8 : 0.4} strokeWidth="1" />;
      })}
      <circle cx={cx + Math.cos(filled)*r} cy={cy + Math.sin(filled)*r} r="7" fill="#ffffff"
        style={{ filter: `drop-shadow(0 0 14px ${value > 0.7 ? '#ff3fa8' : '#2ce8ff'})` }} />
      <text x={cx + Math.cos(0) * (r + 28)} y={cy} dominantBaseline="middle"
        style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '0.22em', fill: 'var(--lilac)' }}>
        VOL · R-Y
      </text>
      <text x={cx + Math.cos(0) * (r + 28)} y={cy + 16} dominantBaseline="middle"
        style={{ fontFamily: 'var(--mono)', fontSize: 18, fontWeight: 600,
          fill: value > 0.7 ? '#ff3fa8' : value > 0.4 ? '#ff8a3d' : '#2ce8ff',
          filter: 'drop-shadow(0 0 8px currentColor)' }}
        className="num">
        {(value * 100).toFixed(0)}%
      </text>
    </g>
  );
}

function CrossfadeArc({ cx, cy, r, value, active }) {
  const startA = Math.PI * 0.55;
  const endA = Math.PI * 1.45;
  const span = endA - startA;
  const t = (value + 1) / 2;
  const filled = startA + span * t;
  const bgPath = `M ${cx + Math.cos(startA)*r} ${cy + Math.sin(startA)*r} A ${r} ${r} 0 0 1 ${cx + Math.cos(endA)*r} ${cy + Math.sin(endA)*r}`;
  return (
    <g>
      <defs>
        <linearGradient id="xfadeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#ff3fa8" />
          <stop offset="50%" stopColor="#c98bff" />
          <stop offset="100%" stopColor="#2ce8ff" />
        </linearGradient>
      </defs>
      <path d={bgPath} fill="none" stroke="var(--hair-bright)" strokeWidth="2" strokeOpacity="0.4" />
      {[...Array(11)].map((_, i) => {
        const a = startA + (i / 10) * span;
        const x1 = cx + Math.cos(a) * (r - 8);
        const y1 = cy + Math.sin(a) * (r - 8);
        const x2 = cx + Math.cos(a) * (r - 4);
        const y2 = cy + Math.sin(a) * (r - 4);
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--lilac)" strokeOpacity={i === 5 ? 1 : i % 5 === 0 ? 0.8 : 0.4} strokeWidth={i === 5 ? 2 : 1} />;
      })}
      <path d={`M ${cx + Math.cos(startA)*r} ${cy + Math.sin(startA)*r} A ${r} ${r} 0 0 1 ${cx + Math.cos(filled)*r} ${cy + Math.sin(filled)*r}`}
        fill="none" stroke="url(#xfadeGrad)" strokeWidth="3.5" strokeLinecap="round"
        style={{ filter: 'drop-shadow(0 0 10px rgba(201, 139, 255, 0.7))' }} />
      <circle cx={cx + Math.cos(filled)*r} cy={cy + Math.sin(filled)*r} r="7" fill="#ffffff"
        style={{ filter: `drop-shadow(0 0 14px ${value < 0 ? '#ff3fa8' : '#2ce8ff'})` }} />
      <text x={cx + Math.cos(Math.PI) * (r + 28)} y={cy} dominantBaseline="middle" textAnchor="end"
        style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '0.22em', fill: 'var(--lilac)' }}>
        XFADE · L-X
      </text>
      <text x={cx + Math.cos(Math.PI) * (r + 28)} y={cy + 16} dominantBaseline="middle" textAnchor="end"
        style={{ fontFamily: 'var(--mono)', fontSize: 18, fontWeight: 600,
          fill: value < -0.05 ? '#ff3fa8' : value > 0.05 ? '#2ce8ff' : '#ffffff',
          filter: 'drop-shadow(0 0 8px currentColor)' }}
        className="num">
        {value >= 0 ? '+' : ''}{value.toFixed(2)}
      </text>
    </g>
  );
}

function Legend({ active }) {
  const items = [
    { id:'open',   glyph:'✋', name:'OPEN',   desc:'IDLE · POSITION', color:'#ffffff' },
    { id:'pinch',  glyph:'🤏', name:'PINCH',  desc:'SCRATCH · SCRUB', color:'#ff3fa8' },
    { id:'peace',  glyph:'✌',  name:'PEACE',  desc:'LOOP · 4 BAR',    color:'#b8ff3f' },
    { id:'point',  glyph:'☝',  name:'SPREAD', desc:'FILTER · SWEEP',  color:'#c98bff' },
    { id:'fist',   glyph:'✊', name:'FIST',   desc:'DROP · 2× = BOOST', color:'#ff8a3d' },
  ];
  return (
    <div style={{
      position: 'absolute', bottom: 0, left: 0, right: 0,
      display: 'flex', justifyContent: 'center',
      borderTop: '1px solid var(--hair)',
      background: 'rgba(10, 4, 24, 0.8)', backdropFilter: 'blur(10px)',
      pointerEvents: 'none', zIndex: 12,
    }}>
      {items.map((it, i) => {
        const on = active === it.id;
        return (
          <div key={it.id} style={{
            padding: '12px 32px',
            borderRight: i < items.length - 1 ? '1px solid var(--hair)' : 'none',
            display: 'flex', alignItems: 'center', gap: 14,
            opacity: on ? 1 : 0.55,
            background: on ? `${it.color}11` : 'transparent',
            transition: 'opacity 0.2s, background 0.2s',
          }}>
            <span style={{ fontSize: 22, filter: on ? 'none' : 'grayscale(0.4)' }}>{it.glyph}</span>
            <div>
              <div style={{
                fontFamily: 'var(--mono)', fontSize: 11, fontWeight: 600,
                letterSpacing: '0.28em', color: on ? it.color : 'var(--ink-dim)',
                textShadow: on ? `0 0 8px ${it.color}` : 'none',
              }}>{it.name}</div>
              <div style={{
                fontFamily: 'var(--mono)', fontSize: 9,
                letterSpacing: '0.2em', color: 'var(--ink-faint)',
              }}>{it.desc}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CameraPlate({ t }) {
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 1, overflow: 'hidden' }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" style={{ position:'absolute', inset:0, width:'100%', height:'100%', opacity: 0.3 }}>
        <defs>
          <radialGradient id="bodyG3" cx="50%" cy="100%" r="80%">
            <stop offset="0%" stopColor="rgba(60, 30, 80, 0.65)" />
            <stop offset="60%" stopColor="rgba(20, 10, 40, 0.85)" />
            <stop offset="100%" stopColor="rgba(0, 0, 0, 1)" />
          </radialGradient>
        </defs>
        <path d="M -10 110 Q 25 65 50 65 Q 75 65 110 110 Z" fill="url(#bodyG3)" />
        <ellipse cx="50" cy="42" rx="8" ry="10" fill="rgba(40, 20, 55, 0.85)" />
        <rect x="46" y="50" width="8" height="14" fill="rgba(28, 14, 40, 0.85)" />
        <path d="M 40 38 Q 50 26 60 38" stroke="rgba(255, 63, 168, 0.18)" strokeWidth="1" fill="none" />
        <ellipse cx="40" cy="40" rx="2.5" ry="3" fill="rgba(255, 63, 168, 0.2)" />
        <ellipse cx="60" cy="40" rx="2.5" ry="3" fill="rgba(44, 232, 255, 0.2)" />
      </svg>
      <svg style={{ position:'absolute', inset:0, width:'100%', height:'100%', opacity: 0.22 }}>
        <defs>
          <pattern id="grid3" width="100" height="100" patternUnits="userSpaceOnUse">
            <path d="M 100 0 L 0 0 0 100" fill="none" stroke="rgba(201, 139, 255, 0.18)" strokeWidth="0.5" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#grid3)" />
      </svg>
      <div style={{ position:'absolute', inset:0, background:'radial-gradient(ellipse at 50% 50%, transparent 30%, rgba(0,0,0,0.78) 100%)' }} />
    </div>
  );
}

function DropFlash({ intensity, active }) {
  if (intensity < 0.01) return null;
  return (
    <>
      <div style={{
        position:'absolute', inset:0, pointerEvents:'none', zIndex: 25,
        background: `radial-gradient(ellipse at 50% 50%, rgba(255, 138, 61, ${intensity * 0.4}) 0%, rgba(255, 63, 168, ${intensity * 0.25}) 25%, transparent 60%)`,
      }} />
      <div style={{
        position:'absolute', inset:0, pointerEvents:'none', zIndex: 26,
        boxShadow: `inset 0 0 ${100 + intensity * 200}px ${intensity * 80}px rgba(255, 138, 61, ${intensity * 0.5})`,
      }} />
      {active && (
        <div style={{
          position:'absolute', top:'46%', left:'50%', transform:'translate(-50%, -50%)',
          fontFamily: 'var(--display)', fontSize: 180, fontWeight: 700,
          letterSpacing: '0.06em',
          background: 'linear-gradient(135deg, #ff3fa8 0%, #ff8a3d 50%, #b8ff3f 100%)',
          WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent',
          filter: 'drop-shadow(0 0 60px rgba(255, 138, 61, 0.9))',
          opacity: intensity, mixBlendMode: 'screen', pointerEvents: 'none', zIndex: 27,
        }}>DROP</div>
      )}
    </>
  );
}

const fmtBPM = b => b > 0 ? b.toFixed(1) : '---';
const fmtDur = s => s > 0 ? `${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}` : '--:--';

function LibraryPanel({ show, onClose, library, onLoad, wsConnected }) {
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState({});

  async function handleDrop(e) {
    e.preventDefault(); setDragging(false);
    const files = Array.from(e.dataTransfer.files).filter(f => /\.(mp3|wav|flac|m4a|ogg|aac)$/i.test(f.name));
    for (const file of files) {
      setUploading(u => ({...u, [file.name]: true}));
      try {
        await fetch(`http://localhost:8791/upload?name=${encodeURIComponent(file.name)}`, {
          method: 'POST', body: file,
          headers: {'Content-Type': 'application/octet-stream'},
        });
      } catch(e) { console.error(e); }
      setUploading(u => ({...u, [file.name]: false}));
    }
  }

  if (!show) return null;
  return (
    <div style={{
      position: 'absolute', top: 36, left: 0, bottom: 0, width: 420,
      background: 'rgba(10, 4, 24, 0.96)', backdropFilter: 'blur(20px)',
      borderRight: '1px solid var(--hair-bright)',
      zIndex: 50, display: 'flex', flexDirection: 'column',
      fontFamily: 'var(--mono)',
    }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '14px 20px', borderBottom: '1px solid var(--hair)' }}>
        <div>
          <div style={{ fontSize: 11, letterSpacing: '0.28em', color: 'var(--magenta)', marginBottom: 2 }}>SONG LIBRARY</div>
          <div style={{ fontSize: 9, letterSpacing: '0.2em', color: 'var(--ink-dim)' }}>{library.length} TRACKS · DROP TO ADD</div>
        </div>
        <button onClick={onClose} style={{ background:'none', border:'1px solid var(--hair)', color:'var(--ink-dim)',
          padding:'4px 10px', borderRadius:4, cursor:'pointer', fontSize:10, letterSpacing:'0.15em' }}>ESC</button>
      </div>

      {/* Drop zone */}
      <div
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        style={{
          margin: '12px 16px', padding: '16px', borderRadius: 8, textAlign: 'center',
          border: `1.5px dashed ${dragging ? 'var(--magenta)' : 'var(--hair-bright)'}`,
          background: dragging ? 'rgba(255,63,168,0.06)' : 'transparent',
          color: dragging ? 'var(--magenta)' : 'var(--ink-dim)',
          fontSize: 10, letterSpacing: '0.22em', cursor: 'default',
          transition: 'all 0.15s',
        }}>
        {dragging ? '⬇ RELEASE TO UPLOAD' : '+ DRAG MP3 / WAV / FLAC HERE'}
      </div>

      {/* Song list */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '0 8px 16px' }}>
        {library.length === 0 ? (
          <div style={{ textAlign:'center', color:'var(--ink-faint)', fontSize:10, letterSpacing:'0.2em', marginTop:32 }}>
            NO SONGS YET<br/>DROP FILES ABOVE
          </div>
        ) : library.map(song => (
          <div key={song.filename} style={{
            display: 'flex', alignItems: 'center', gap: 10,
            padding: '10px 12px', borderRadius: 6, marginBottom: 2,
            background: uploading[song.filename] ? 'rgba(255,138,61,0.06)' : 'rgba(255,255,255,0.02)',
            borderBottom: '1px solid var(--hair)',
          }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 11, color: 'var(--ink)', letterSpacing: '0.05em',
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {uploading[song.filename] ? '⟳ ANALYSING…' : song.filename.replace(/\.[^.]+$/, '')}
              </div>
              <div style={{ fontSize: 9, color: 'var(--ink-dim)', letterSpacing: '0.18em', marginTop: 3, display:'flex', gap:12 }}>
                <span style={{ color: song.bpm > 0 ? 'var(--lime)' : 'var(--ink-faint)' }}>
                  {fmtBPM(song.bpm)} BPM
                </span>
                <span>{fmtDur(song.duration)}</span>
                {song.isSet && <span style={{ color:'var(--orange)' }}>● SET</span>}
              </div>
            </div>
            <button onClick={() => onLoad('A', song.filename)} style={{
              background: 'rgba(255,63,168,0.15)', border: '1px solid var(--magenta)',
              color: 'var(--magenta)', padding: '5px 10px', borderRadius: 4,
              cursor: 'pointer', fontSize: 10, fontFamily: 'var(--mono)', letterSpacing: '0.1em',
            }}>A</button>
            <button onClick={() => onLoad('B', song.filename)} style={{
              background: 'rgba(44,232,255,0.15)', border: '1px solid var(--cyan)',
              color: 'var(--cyan)', padding: '5px 10px', borderRadius: 4,
              cursor: 'pointer', fontSize: 10, fontFamily: 'var(--mono)', letterSpacing: '0.1em',
            }}>B</button>
          </div>
        ))}
      </div>

      {/* Status */}
      <div style={{ padding: '10px 20px', borderTop: '1px solid var(--hair)',
        fontSize: 9, letterSpacing: '0.2em', color: wsConnected ? 'var(--lime)' : 'var(--orange)' }}>
        {wsConnected ? '● BACKEND CONNECTED · L TO CLOSE' : '◌ BACKEND OFFLINE'}
      </div>
    </div>
  );
}

function RecordButton({ recording, recTime, onStart, onStop }) {
  const fmtT = s => `${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      {recording && (
        <span style={{ fontSize: 10, letterSpacing: '0.15em', color: 'var(--orange)',
          animation: 'pulse 1s infinite', fontFamily: 'var(--mono)' }} className="num">
          {fmtT(recTime)}
        </span>
      )}
      <button onClick={recording ? onStop : onStart} style={{
        background: recording ? 'rgba(255,63,168,0.2)' : 'rgba(255,138,61,0.15)',
        border: `1px solid ${recording ? 'var(--magenta)' : 'var(--orange)'}`,
        color: recording ? 'var(--magenta)' : 'var(--orange)',
        padding: '3px 10px', borderRadius: 4, cursor: 'pointer',
        fontSize: 9, fontFamily: 'var(--mono)', letterSpacing: '0.2em',
        display: 'flex', alignItems: 'center', gap: 5,
      }}>
        <span style={{ width:7, height:7, borderRadius: recording ? 1 : '50%',
          background: recording ? 'var(--magenta)' : 'var(--orange)', display:'inline-block' }} />
        {recording ? 'STOP' : 'REC'}
      </button>
    </div>
  );
}

function App() {
  const [tweaks, setTweak] = useTweaks(DEFAULTS);
  const t0 = useRef(performance.now());
  const [now, setNow] = useState(0);
  const [L, setL] = useState({ g:'open', x:0.30, y:0.60, spread:0, conf:0.94, detected:true });
  const [R, setR] = useState({ g:'open', x:0.70, y:0.55, spread:0, conf:0.91, detected:true });
  const [narration, setNarration] = useState('AWAITING GESTURES…');
  const mouseRef = useRef({ x: 0.5, y: 0.5, down: false });
  const [manualL, setManualL] = useState('open');
  const [manualR, setManualR] = useState('open');
  const wsDataRef = useRef(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [library, setLibrary] = useState([]);
  const [showLibrary, setShowLibrary] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recTime, setRecTime] = useState(0);
  const wsRef = useRef(null);

  useEffect(() => {
    function onMove(e) {
      const stage = document.getElementById('stage');
      if (stage) {
        const rect = stage.getBoundingClientRect();
        mouseRef.current.x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        mouseRef.current.y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      }
    }
    function onDown() { mouseRef.current.down = true; }
    function onUp() { mouseRef.current.down = false; }
    function onKey(e) {
      if (e.key === '1') setManualL('open');
      if (e.key === '2') setManualL('pinch');
      if (e.key === '3') setManualL('fist');
      if (e.key === '4') setManualL('point');
      if (e.key === '8') setManualR('open');
      if (e.key === '9') setManualR('peace');
      if (e.key === '0') setManualR('fist');
      if (e.key === '-') setManualR('point');
      if (e.key === 't' || e.key === 'T') window.postMessage({ type: '__activate_edit_mode' }, '*');
      if (e.key === 'l' || e.key === 'L') setShowLibrary(v => !v);
      if (e.key === 'Escape') setShowLibrary(false);
    }
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    if (tweaks.demoMode !== 'live') { setWsConnected(false); wsDataRef.current = null; wsRef.current = null; return; }
    let ws, timer;
    function connect() {
      ws = new WebSocket('ws://localhost:8790');
      wsRef.current = ws;
      ws.onopen = () => { setWsConnected(true); };
      ws.onmessage = e => {
        try {
          const d = JSON.parse(e.data);
          wsDataRef.current = d;
          if (d.library) setLibrary(d.library);
          if (typeof d.recording === 'boolean') setRecording(d.recording);
          if (typeof d.recTime === 'number') setRecTime(d.recTime);
        } catch {}
      };
      ws.onclose = () => { setWsConnected(false); wsRef.current = null; timer = setTimeout(connect, 2000); };
      ws.onerror = () => ws.close();
    }
    connect();
    return () => { clearTimeout(timer); try { ws.close(); } catch {} };
  }, [tweaks.demoMode]);

  useEffect(() => {
    let raf;
    function tick() {
      const t = (performance.now() - t0.current) / 1000;
      setNow(t);
      if (tweaks.demoMode === 'auto') {
        const phase = t % LOOP;
        let prev = DEMO[0], next = DEMO[0];
        for (let i = 0; i < DEMO.length; i++) {
          if (DEMO[i].t <= phase) prev = DEMO[i];
          if (DEMO[i].t > phase) { next = DEMO[i]; break; }
          if (i === DEMO.length - 1) next = { ...DEMO[0], t: LOOP };
        }
        const span = next.t - prev.t;
        const k = span > 0 ? Math.min(1, (phase - prev.t) / span) : 0;
        const ease = k < 0.5 ? 2*k*k : 1 - Math.pow(-2*k+2, 2)/2;
        const lerp = (a, b) => a + (b - a) * ease;
        setL({ g: ease > 0.7 ? next.L.g : prev.L.g, x: lerp(prev.L.x, next.L.x), y: lerp(prev.L.y, next.L.y), spread: lerp(prev.L.s || 0, next.L.s || 0), conf: 0.92 + Math.sin(t * 1.7) * 0.04, detected: true });
        setR({ g: ease > 0.7 ? next.R.g : prev.R.g, x: lerp(prev.R.x, next.R.x), y: lerp(prev.R.y, next.R.y), spread: lerp(prev.R.s || 0, next.R.s || 0), conf: 0.89 + Math.sin(t * 2.1) * 0.05, detected: true });
        setNarration(prev.narr);
      } else if (tweaks.demoMode === 'live') {
        const d = wsDataRef.current;
        if (d) {
          const g = d.gestures || {};
          const lG = g.scratch ? 'pinch' : (d.deck_a?.loopOn ? 'peace' : 'open');
          const rG = g.filterType ? 'point' : 'open';
          const rSpread = g.filterType === 'high' ? 0.4 : g.filterType === 'low' ? -0.4 : 0;
          setL({ g: lG, x: g.crossfade ?? 0.5, y: 0.5, spread: 0, conf: 0.95, detected: !!g.leftHand });
          setR({ g: rG, x: 0.7, y: 0.85 - (g.volume ?? 0.8) * 0.65, spread: rSpread, conf: 0.92, detected: !!g.rightHand });
          setNarration(g.leftHand || g.rightHand ? 'LIVE · HAND TRACKING ACTIVE' : 'LIVE · NO HANDS DETECTED');
        } else {
          setNarration('LIVE · CONNECTING TO BACKEND…');
        }
      } else {
        const m = mouseRef.current;
        setL({ g: m.down ? 'pinch' : manualL, x: Math.max(0.05, Math.min(0.5, m.x)), y: Math.max(0.2, Math.min(0.85, m.y)), spread: Math.sin(t * 1.3) * 0.15, conf: 0.92, detected: m.x < 0.55 });
        setR({ g: manualR, x: Math.max(0.5, Math.min(0.95, m.x + 0.4)), y: Math.max(0.2, Math.min(0.85, m.y)), spread: 0, conf: 0.89, detected: m.x >= 0.05 });
        setNarration('INTERACTIVE · MOUSE = L · CLICK = PINCH · 1234 L · 89 0- R');
      }
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [tweaks.demoMode, manualL, manualR]);

  function sendWS(obj) {
    if (wsRef.current && wsRef.current.readyState === 1)
      wsRef.current.send(JSON.stringify(obj));
  }

  function loadSong(deck, filename) { sendWS({ type: 'load', deck, path: filename }); }

  async function toggleRecord() {
    const endpoint = recording ? '/record/stop' : '/record/start';
    try { await fetch(`http://localhost:8791${endpoint}`, { method: 'POST' }); } catch(e) { console.error(e); }
  }

  const crossfade = L.detected ? Math.max(-1, Math.min(1, (L.x - 0.5) * 2.5)) : 0;
  const volume = R.detected ? Math.max(0, Math.min(1, (0.85 - R.y) / 0.65)) : 0.5;
  const filter = (L.g === 'point' || R.g === 'point') ? (R.spread || L.spread || 0) * 2 : 0;
  const loopActive = R.g === 'peace' || L.g === 'peace';
  const dropActive = L.g === 'fist' && R.g === 'fist';
  const scratchA = L.g === 'pinch' ? Math.sin(now * 12) : 0;
  const scratchB = R.g === 'pinch' ? Math.sin(now * 12) : 0;
  const liveD = tweaks.demoMode === 'live' ? wsDataRef.current : null;
  const bpm = liveD ? (liveD.deck_a?.bpm || liveD.deck_b?.bpm || 124.0) : 124.0 + Math.sin(now * 0.1) * 0.4;
  const beat = (now * (bpm / 60)) % 1;
  const posA = liveD ? (liveD.deck_a?.progress ?? 0) : (now * 0.012 + scratchA * 0.005) % 1;
  const posB = liveD ? (liveD.deck_b?.progress ?? 0) : (now * 0.011 + scratchB * 0.005) % 1;
  const gainA = (1 - Math.max(0, crossfade)) * volume;
  const gainB = (1 + Math.min(0, crossfade)) * volume;

  const [dropI, setDropI] = useState(0);
  useEffect(() => {
    let raf; const target = dropActive ? 1 : 0;
    function ramp() {
      setDropI(p => {
        const n = p + (target - p) * 0.15;
        if (Math.abs(n - target) > 0.01) raf = requestAnimationFrame(ramp);
        return n;
      });
    }
    ramp();
    return () => cancelAnimationFrame(raf);
  }, [dropActive]);

  const skelPalette = {
    rainbow: null, // each hand gets its own
    magenta: '#ff3fa8', cyan: '#2ce8ff', lime: '#b8ff3f', orange: '#ff8a3d', white: '#ffffff',
  };
  const lColor = tweaks.skeletonColor === 'rainbow' ? '#ff3fa8' : skelPalette[tweaks.skeletonColor];
  const rColor = tweaks.skeletonColor === 'rainbow' ? '#2ce8ff' : skelPalette[tweaks.skeletonColor];

  const mkTrack = (deckData, fallback) => deckData?.filename ? {
    ...fallback,
    title: deckData.filename.replace(/\.[^.]+$/, '').toUpperCase(),
    artist: deckData.playing ? '▶ PLAYING' : '⏸ PAUSED',
    bpm: deckData.bpm || fallback.bpm,
    duration: deckData.duration || fallback.duration,
  } : fallback;
  const trackA = mkTrack(liveD?.deck_a, TRACK_A);
  const trackB = mkTrack(liveD?.deck_b, TRACK_B);

  const cx = 960, cy = 540;
  const energyA = gainA * (0.7 + Math.sin(now * (bpm/60) * Math.PI * 2) * 0.15);
  const energyB = gainB * (0.7 + Math.sin(now * (bpm/60) * Math.PI * 2 + 0.1) * 0.15);

  const dataA = useMemo(() => genWaveData(71, 90), []);
  const dataB = useMemo(() => genWaveData(137, 90), []);

  const activeGesture = dropActive ? 'fist' : loopActive ? 'peace' :
    (L.g === 'pinch' || R.g === 'pinch') ? 'pinch' :
    (L.g === 'point' || R.g === 'point') ? 'point' : 'open';

  return (
    <>
      <LibraryPanel show={showLibrary} onClose={() => setShowLibrary(false)}
        library={library} onLoad={loadSong} wsConnected={wsConnected} />
      <CameraPlate t={now} />
      <svg viewBox="0 0 1920 1080" preserveAspectRatio="none"
        style={{ position:'absolute', inset:0, width:'100%', height:'100%', pointerEvents:'none', zIndex: 5 }}>
        {tweaks.showOrbits && (
          <g opacity="0.5">
            <circle cx={cx} cy={cy} r="450" fill="none" stroke="var(--hair)" strokeDasharray="1 12" />
            <circle cx={cx} cy={cy} r="400" fill="none" stroke="var(--hair)" />
            <circle cx={cx} cy={cy} r="280" fill="none" stroke="var(--hair-bright)" strokeDasharray="2 6" />
            <circle cx={cx} cy={cy} r="180" fill="none" stroke="var(--hair-bright)" />
          </g>
        )}
        {tweaks.showCorona && (
          <SpectrumCorona cx={cx} cy={cy} r={130} t={now} energy={(energyA + energyB) / 2} drop={dropI} />
        )}
        <PolarWaveform cx={cx} cy={cy} r0={300} r1={420} position={posA} data={dataA} color={TRACK_A.color} gain={energyA} scratch={scratchA} isA={true} />
        <PolarWaveform cx={cx} cy={cy} r0={300} r1={420} position={posB} data={dataB} color={TRACK_B.color} gain={energyB} scratch={scratchB} isA={false} />
        <FilterCurve cx={cx} cy={cy} r={290} value={filter} />
        <CrossfadeArc cx={cx} cy={cy} r={500} value={crossfade} active={L.detected} />
        <VolumeArc cx={cx} cy={cy} r={500} value={volume} active={R.detected} />
        <LoopRing cx={cx} cy={cy} r={235} active={loopActive} t={now} beat={beat} />
        <CenterOracle cx={cx} cy={cy} bpm={bpm} beat={beat} crossfade={crossfade} />
        <ParticleField cx={cx} cy={cy} t={now} density={tweaks.particleDensity} drop={dropI} />
        {tweaks.showSkeleton && (
          <>
            <HandSkeleton {...L} side="left" color={lColor} />
            <HandSkeleton {...R} side="right" color={rColor} />
            {L.g === 'pinch' && [...Array(5)].map((_, i) => (
              <circle key={`la${i}`} cx={L.x*1920} cy={L.y*1080} r={20+i*15+Math.sin(now*12+i)*8}
                fill="none" stroke={lColor} strokeWidth={1.5-i*0.25}
                opacity={0.5 - i*0.08} style={{ filter:`drop-shadow(0 0 8px ${lColor})` }}/>
            ))}
            {R.g === 'pinch' && [...Array(5)].map((_, i) => (
              <circle key={`ra${i}`} cx={R.x*1920} cy={R.y*1080} r={20+i*15+Math.sin(now*12+i)*8}
                fill="none" stroke={rColor} strokeWidth={1.5-i*0.25}
                opacity={0.5 - i*0.08} style={{ filter:`drop-shadow(0 0 8px ${rColor})` }}/>
            ))}
          </>
        )}
      </svg>
      <div style={{ position:'absolute', inset:0, zIndex: 10 }}>
        <StatusBar fps={(58 + Math.sin(now * 3) * 2).toFixed(0)} latency={liveD ? '~30' : '14'} isLive={tweaks.demoMode === 'live'} wsConnected={wsConnected}
          recording={recording} recTime={recTime} onToggleRecord={toggleRecord} />
        <TrackCard track={trackA} side="left" gain={gainA} position={posA} />
        <TrackCard track={trackB} side="right" gain={gainB} position={posB} />
        <DeckControls deck="A" side="left" deckData={liveD?.deck_a} sendWS={sendWS} />
        <DeckControls deck="B" side="right" deckData={liveD?.deck_b} sendWS={sendWS} />
        <HandReadout side="left" gesture={L.g} conf={L.conf} x={L.x} y={L.y} role="CROSSFADE · SCRATCH" accent={TRACK_A.color} />
        <HandReadout side="right" gesture={R.g} conf={R.conf} x={R.x} y={R.y} role="VOLUME · LOOP · FX" accent={TRACK_B.color} />
        <NarrationLine text={narration} />
        {tweaks.showLegend && <Legend active={activeGesture} />}
        <DropFlash intensity={dropI} active={dropActive} />
        {tweaks.demoMode === 'live' && liveD?.frame && (
          <div style={{ position:'absolute', bottom:64, right:20, zIndex:11 }}>
            <img src={`data:image/jpeg;base64,${liveD.frame}`}
              style={{ width:240, height:180, borderRadius:6, display:'block',
                border:'1px solid var(--hair-bright)', opacity:0.9,
                objectFit:'cover', boxShadow:'0 0 20px rgba(44,232,255,0.15)' }} />
            <div style={{ position:'absolute', top:6, left:8, fontSize:8,
              letterSpacing:'0.2em', color:'var(--lime)', fontFamily:'var(--mono)',
              textShadow:'0 0 6px var(--lime)' }}>● CAM LIVE</div>
          </div>
        )}
        {/* Library toggle button */}
        <button onClick={() => setShowLibrary(v => !v)} style={{
          position:'absolute', top:44, left:20, zIndex:20,
          background: showLibrary ? 'rgba(255,63,168,0.2)' : 'rgba(255,255,255,0.05)',
          border: `1px solid ${showLibrary ? 'var(--magenta)' : 'var(--hair-bright)'}`,
          color: showLibrary ? 'var(--magenta)' : 'var(--ink-dim)',
          padding:'5px 14px', borderRadius:4, cursor:'pointer',
          fontSize:9, fontFamily:'var(--mono)', letterSpacing:'0.22em',
        }}>
          ♫ LIBRARY
        </button>
      </div>
      <TweaksPanel title="DJINN · PRISM" defaultOpen={false}>
        <TweakSection title="Demo">
          <TweakRadio value={tweaks.demoMode} onChange={v=>setTweak('demoMode', v)}
            options={[{value:'auto',label:'Auto-cycle'},{value:'mouse',label:'Interactive'},{value:'live',label:'Live / WS'}]} />
        </TweakSection>
        <TweakSection title="Visualization">
          <TweakToggle label="Hand skeleton" value={tweaks.showSkeleton} onChange={v=>setTweak('showSkeleton', v)} />
          <TweakToggle label="Spectrum corona" value={tweaks.showCorona} onChange={v=>setTweak('showCorona', v)} />
          <TweakToggle label="Orbit guides" value={tweaks.showOrbits} onChange={v=>setTweak('showOrbits', v)} />
          <TweakToggle label="Gesture legend" value={tweaks.showLegend} onChange={v=>setTweak('showLegend', v)} />
          <TweakSlider label="Particle density" value={tweaks.particleDensity} onChange={v=>setTweak('particleDensity', v)} min={0} max={1} step={0.05} />
        </TweakSection>
        <TweakSection title="Skeleton color">
          <TweakRadio value={tweaks.skeletonColor} onChange={v=>setTweak('skeletonColor', v)}
            options={[
              {value:'rainbow',label:'Per-deck'},
              {value:'magenta',label:'Magenta'},
              {value:'cyan',label:'Cyan'},
              {value:'lime',label:'Lime'},
              {value:'orange',label:'Orange'},
              {value:'white',label:'White'},
            ]} />
        </TweakSection>
      </TweaksPanel>
    </>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
