import React, { useEffect, useRef } from 'react';
import type { AgentInfo, NoiseState, OceanState, SideQuest } from '../../types';
import { AGENT_CREATURE_META } from '../../types';

interface OceanCanvasProps {
  ocean: OceanState;
  agents: AgentInfo[];
  quests: SideQuest[];
  noiseState: NoiseState;
  noiseLevel: number;
  burstSeq: number;
  variant?: 'full' | 'banner' | 'micro';
  onSelectQuest: (questId: string) => void;
  selectedQuestId: string | null;
}

interface HitRegion {
  questId: string;
  x: number;
  y: number;
  r: number;
}

interface AmbientFish {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  hue: string;
  phase: number;
  shelterSide: -1 | 1;
  species: 'fry' | 'clownfish' | 'blue_tang' | 'butterflyfish';
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'bubble' | 'spark' | 'ripple';
}

interface AgentActorState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
}

const BIOME_PALETTES = {
  coral_bay: {
    top: '#3da9b8',
    mid: '#166384',
    deep: '#082940',
    sandA: '#133e54',
    sandB: '#0c2b3d',
    ray: 'rgba(186, 248, 255, 0.085)',
    caustic: 'rgba(130, 236, 245, 0.14)',
    aurora: false,
  },
  azure_trench: {
    top: '#247aa6',
    mid: '#11426d',
    deep: '#061a32',
    sandA: '#0e2d4c',
    sandB: '#071c32',
    ray: 'rgba(130, 210, 255, 0.065)',
    caustic: 'rgba(92, 188, 255, 0.12)',
    aurora: false,
  },
  aurora_sea: {
    top: '#1e6e8c',
    mid: '#163063',
    deep: '#08122b',
    sandA: '#13244a',
    sandB: '#09142c',
    ray: 'rgba(155, 255, 232, 0.07)',
    caustic: 'rgba(167, 139, 250, 0.15)',
    aurora: true,
  },
};

function drawRoundPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  opts: { bg: string; border: string; color: string; dotColor?: string },
) {
  ctx.save();
  ctx.font = '500 11.5px "Noto Sans SC", -apple-system, sans-serif';
  const metrics = ctx.measureText(text);
  const padX = opts.dotColor ? 11 : 9;
  const dotSpace = opts.dotColor ? 11 : 0;
  const w = metrics.width + padX * 2 + dotSpace;
  const h = 23;
  const x = cx - w / 2;
  const y = cy - h / 2;

  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 999);
  ctx.fillStyle = opts.bg;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = opts.border;
  ctx.stroke();

  let tx = x + padX;
  if (opts.dotColor) {
    ctx.beginPath();
    ctx.arc(tx + 3, cy, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = opts.dotColor;
    ctx.fill();
    tx += dotSpace;
  }

  ctx.fillStyle = opts.color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, tx, cy + 0.5);
  ctx.restore();
}

function drawCoralBranch(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  len: number,
  angle: number,
  depth: number,
  color: string,
  sway: number,
) {
  if (depth <= 0 || len < 5) return;
  const nx = x + Math.cos(angle + sway * 0.04) * len;
  const ny = y + Math.sin(angle + sway * 0.04) * len;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(
    (x + nx) / 2 + Math.sin(angle) * 3,
    (y + ny) / 2,
    nx,
    ny,
  );
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, depth * 2.1);
  ctx.lineCap = 'round';
  ctx.stroke();

  if (depth === 1) {
    ctx.beginPath();
    ctx.arc(nx, ny, 2.4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 224, 200, 0.55)';
    ctx.fill();
  }

  drawCoralBranch(ctx, nx, ny, len * 0.72, angle - 0.42, depth - 1, color, sway * 1.15);
  drawCoralBranch(ctx, nx, ny, len * 0.68, angle + 0.39, depth - 1, color, sway * 1.15);
}

function drawTreasureChest(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, t: number, glow = true) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  if (glow) {
    const pulse = 0.55 + Math.sin(t * 3.8) * 0.25;
    const rad = ctx.createRadialGradient(0, -2, 3, 0, -2, 28);
    rad.addColorStop(0, `rgba(255, 214, 102, ${pulse})`);
    rad.addColorStop(1, 'rgba(255, 214, 102, 0)');
    ctx.fillStyle = rad;
    ctx.beginPath();
    ctx.arc(0, -2, 28, 0, Math.PI * 2);
    ctx.fill();
  }

  // Chest body
  ctx.fillStyle = '#8b4f26';
  ctx.strokeStyle = '#f6c453';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(-13, -4, 26, 15, 3);
  ctx.fill();
  ctx.stroke();

  // Slightly ajar golden lid
  ctx.fillStyle = '#a8622f';
  ctx.beginPath();
  ctx.roundRect(-14, -12, 28, 9, [7, 7, 2, 2]);
  ctx.fill();
  ctx.stroke();

  // Glowing seam
  ctx.fillStyle = '#ffe58f';
  ctx.fillRect(-12, -4, 24, 2.2);

  // Center clasp
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.roundRect(-3, -6, 6, 7, 1.5);
  ctx.fill();

  ctx.restore();
}

function drawOctopus(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  t: number,
  accent: string,
  status: string,
  facing: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing * scale, scale);

  // Soft bioluminescent aura
  const aura = ctx.createRadialGradient(0, -4, 6, 0, -4, 46);
  aura.addColorStop(0, status === 'error' ? 'rgba(255, 118, 97, 0.36)' : 'rgba(255, 138, 101, 0.24)');
  aura.addColorStop(1, 'rgba(255, 138, 101, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, -4, 46, 0, Math.PI * 2);
  ctx.fill();

  // 8 animated undulating tentacles
  const speed = status === 'tool_use' ? 5.6 : 3.2;
  for (let i = 0; i < 6; i++) {
    const spread = (i - 2.5) * 8.2;
    const wave = Math.sin(t * speed + i * 0.9) * (status === 'tool_use' ? 9 : 6);
    ctx.beginPath();
    ctx.moveTo(spread * 0.65, 8);
    ctx.bezierCurveTo(
      spread + wave,
      20,
      spread * 1.15 - wave * 0.7,
      30,
      spread * 1.2 + wave * 1.15,
      37 + Math.cos(t * speed + i) * 3,
    );
    ctx.strokeStyle = i % 2 === 0 ? accent : '#e96d54';
    ctx.lineWidth = i === 0 || i === 5 ? 4.2 : 5.2;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Mantle / head
  const grad = ctx.createRadialGradient(-6, -15, 3, 0, -6, 26);
  grad.addColorStop(0, '#ffbfa3');
  grad.addColorStop(0.55, accent);
  grad.addColorStop(1, '#c95645');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, -7, 21, 20, -0.06, 0, Math.PI * 2);
  ctx.fill();

  // Subtle head spots
  ctx.fillStyle = 'rgba(255, 240, 224, 0.28)';
  ctx.beginPath();
  ctx.arc(-8, -15, 4, 0, Math.PI * 2);
  ctx.arc(4, -19, 2.7, 0, Math.PI * 2);
  ctx.fill();

  // Expressive eyes
  ctx.fillStyle = '#0e2230';
  ctx.beginPath();
  ctx.arc(-6, -2, 3.6, 0, Math.PI * 2);
  ctx.arc(9, -2, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-5, -3.2, 1.3, 0, Math.PI * 2);
  ctx.arc(10, -3.2, 1.3, 0, Math.PI * 2);
  ctx.fill();

  // Rosy cheeks
  ctx.fillStyle = 'rgba(255, 200, 180, 0.35)';
  ctx.beginPath();
  ctx.ellipse(-12, 3, 3.5, 1.9, 0, 0, Math.PI * 2);
  ctx.ellipse(14, 3, 3.5, 1.9, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawDolphin(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  t: number,
  accent: string,
  status: string,
  facing: number,
) {
  ctx.save();
  ctx.translate(x, y);
  const tilt = Math.sin(t * 2.5) * 0.08 + (status === 'tool_use' ? 0.26 : 0);
  ctx.scale(facing * scale, scale);
  ctx.rotate(tilt);

  const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, 50);
  aura.addColorStop(0, status === 'error' ? 'rgba(255, 118, 97, 0.36)' : 'rgba(104, 225, 253, 0.24)');
  aura.addColorStop(1, 'rgba(104, 225, 253, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, 50, 0, Math.PI * 2);
  ctx.fill();

  const tailSwing = Math.sin(t * (status === 'tool_use' ? 6.5 : 3.8)) * 6;

  // Tail fluke
  ctx.fillStyle = '#3ab6da';
  ctx.beginPath();
  ctx.moveTo(-28, tailSwing * 0.4);
  ctx.quadraticCurveTo(-40, tailSwing - 13, -44, tailSwing - 11);
  ctx.quadraticCurveTo(-36, tailSwing, -44, tailSwing + 10);
  ctx.quadraticCurveTo(-39, tailSwing + 12, -28, tailSwing * 0.4);
  ctx.fill();

  // Dorsal fin
  ctx.fillStyle = '#30a4c9';
  ctx.beginPath();
  ctx.moveTo(-6, -12);
  ctx.quadraticCurveTo(-14, -27, -2, -24);
  ctx.quadraticCurveTo(4, -18, 6, -11);
  ctx.fill();

  // Streamlined body
  const bodyGrad = ctx.createLinearGradient(0, -16, 0, 14);
  bodyGrad.addColorStop(0, '#9bf0ff');
  bodyGrad.addColorStop(0.55, accent);
  bodyGrad.addColorStop(1, '#2689b3');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-30, tailSwing * 0.3);
  ctx.bezierCurveTo(-14, -20, 18, -18, 30, -2);
  // Rostrum (snout)
  ctx.quadraticCurveTo(41, -1, 41, 3);
  ctx.quadraticCurveTo(36, 7, 26, 7);
  ctx.bezierCurveTo(14, 15, -12, 13, -30, tailSwing * 0.3);
  ctx.fill();

  // Belly highlight
  ctx.fillStyle = 'rgba(235, 252, 255, 0.72)';
  ctx.beginPath();
  ctx.ellipse(6, 5.5, 17, 5, -0.05, 0, Math.PI * 2);
  ctx.fill();

  // Pectoral flipper
  ctx.fillStyle = '#2d9ec2';
  ctx.beginPath();
  ctx.moveTo(4, 6);
  ctx.quadraticCurveTo(-8, 19, -15, 17);
  ctx.quadraticCurveTo(-6, 10, -2, 6);
  ctx.fill();

  // Eye
  ctx.fillStyle = '#0c2335';
  ctx.beginPath();
  ctx.arc(21, -2, 2.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(21.8, -2.9, 1, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawTurtle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  t: number,
  accent: string,
  status: string,
  facing: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing * scale, scale);

  const aura = ctx.createRadialGradient(0, 0, 5, 0, 0, 44);
  aura.addColorStop(0, status === 'error' ? 'rgba(255, 118, 97, 0.36)' : 'rgba(110, 231, 168, 0.24)');
  aura.addColorStop(1, 'rgba(110, 231, 168, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.fill();

  const flap = Math.sin(t * (status === 'tool_use' ? 5.5 : 2.8)) * 0.42;

  // Back flipper
  ctx.save();
  ctx.translate(-20, 7);
  ctx.rotate(-0.4 + flap * 0.5);
  ctx.fillStyle = '#3da97b';
  ctx.beginPath();
  ctx.ellipse(-6, 4, 10, 4.5, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Head
  ctx.fillStyle = '#62cf9d';
  ctx.beginPath();
  ctx.ellipse(24, -1, 11, 7.5, 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0e2922';
  ctx.beginPath();
  ctx.arc(27.5, -2.5, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(28.3, -3.2, 0.85, 0, Math.PI * 2);
  ctx.fill();

  // Shell
  const shellGrad = ctx.createRadialGradient(-4, -12, 4, -2, -2, 26);
  shellGrad.addColorStop(0, '#9bf5c1');
  shellGrad.addColorStop(0.6, '#2d936c');
  shellGrad.addColorStop(1, '#1c5e4b');
  ctx.fillStyle = shellGrad;
  ctx.beginPath();
  ctx.ellipse(-2, -1, 22, 15, 0, Math.PI, 0, false);
  ctx.quadraticCurveTo(18, 9, -2, 10);
  ctx.quadraticCurveTo(-24, 9, -24, -1);
  ctx.fill();

  // Shell scute pattern
  ctx.strokeStyle = 'rgba(209, 255, 232, 0.34)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(-2, -4, 9, 6, 0, 0, Math.PI * 2);
  ctx.moveTo(-11, -4);
  ctx.lineTo(-19, -1);
  ctx.moveTo(7, -4);
  ctx.lineTo(15, -1);
  ctx.moveTo(-2, -10);
  ctx.lineTo(-2, -15);
  ctx.stroke();

  // Front flipper
  ctx.save();
  ctx.translate(7, 6);
  ctx.rotate(flap);
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.ellipse(3, 8, 13, 5.2, 0.65, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

function drawSeal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  t: number,
  accent: string,
  status: string,
  facing: number,
) {
  ctx.save();
  ctx.translate(x, y);
  const bobTilt = Math.sin(t * 2.2) * 0.06 + (status === 'tool_use' ? 0.2 : 0);
  ctx.scale(facing * scale, scale);
  ctx.rotate(bobTilt);

  const aura = ctx.createRadialGradient(0, -2, 5, 0, -2, 48);
  aura.addColorStop(0, status === 'error' ? 'rgba(255, 118, 97, 0.36)' : 'rgba(167, 139, 250, 0.26)');
  aura.addColorStop(1, 'rgba(167, 139, 250, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, -2, 48, 0, Math.PI * 2);
  ctx.fill();

  const tailSwing = Math.sin(t * (status === 'tool_use' ? 6.0 : 3.2)) * 5;

  // Tail flippers
  ctx.fillStyle = '#6f5bc2';
  ctx.beginPath();
  ctx.moveTo(-25, 3 + tailSwing * 0.2);
  ctx.quadraticCurveTo(-39, -6 + tailSwing, -43, -3 + tailSwing);
  ctx.quadraticCurveTo(-35, 4 + tailSwing * 0.6, -42, 11 + tailSwing);
  ctx.quadraticCurveTo(-34, 12 + tailSwing * 0.4, -24, 8 + tailSwing * 0.2);
  ctx.fill();

  // Smooth plump body
  const bodyGrad = ctx.createRadialGradient(6, -10, 4, -2, 2, 34);
  bodyGrad.addColorStop(0, '#ded6ff');
  bodyGrad.addColorStop(0.55, accent);
  bodyGrad.addColorStop(1, '#5d4b9f');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-26, 4 + tailSwing * 0.2);
  ctx.bezierCurveTo(-16, -17, 12, -20, 25, -9);
  ctx.quadraticCurveTo(35, -3, 33, 5);
  ctx.quadraticCurveTo(30, 12, 16, 13);
  ctx.bezierCurveTo(-2, 15, -18, 12, -26, 4 + tailSwing * 0.2);
  ctx.fill();

  // Soft belly highlight
  ctx.fillStyle = 'rgba(244, 240, 255, 0.56)';
  ctx.beginPath();
  ctx.ellipse(5, 7, 15, 5, -0.04, 0, Math.PI * 2);
  ctx.fill();

  // Subtle dorsal shimmer spots
  ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
  ctx.beginPath();
  ctx.arc(-8, -7, 3, 0, Math.PI * 2);
  ctx.arc(0, -10, 2.2, 0, Math.PI * 2);
  ctx.arc(-14, -2, 2.1, 0, Math.PI * 2);
  ctx.fill();

  // Side flipper
  const flap = Math.sin(t * (status === 'tool_use' ? 5.8 : 2.9)) * 0.28;
  ctx.save();
  ctx.translate(6, 7);
  ctx.rotate(0.28 + flap);
  ctx.fillStyle = '#735ec7';
  ctx.beginPath();
  ctx.ellipse(-4, 6, 10, 4.4, 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Nose & whiskers
  ctx.fillStyle = '#251a48';
  ctx.beginPath();
  ctx.ellipse(31.5, 1.5, 2.8, 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(245, 240, 255, 0.65)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(29, 3.2);
  ctx.lineTo(39, 1.8);
  ctx.moveTo(29, 4.6);
  ctx.lineTo(38, 6.2);
  ctx.stroke();

  // Glossy eye
  ctx.fillStyle = '#181332';
  ctx.beginPath();
  ctx.arc(21.5, -3.5, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(22.4, -4.5, 1.1, 0, Math.PI * 2);
  ctx.fill();

  // Rosy cheek
  ctx.fillStyle = 'rgba(255, 196, 224, 0.38)';
  ctx.beginPath();
  ctx.ellipse(18.5, 2.2, 3.1, 1.7, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawMoonJelly(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, scale: number, tint: string) {
  ctx.save();
  ctx.translate(x, y);
  const pulse = 1 + Math.sin(t * 2.1) * 0.08;
  ctx.scale(scale * pulse, scale / pulse);

  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 4.5, 4);
    ctx.bezierCurveTo(
      i * 5 + Math.sin(t * 2.6 + i) * 5,
      18,
      i * 5 - Math.cos(t * 2.2 + i) * 5,
      28,
      i * 6 + Math.sin(t * 2 + i) * 7,
      36,
    );
    ctx.strokeStyle = `${tint}66`;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  const grad = ctx.createRadialGradient(0, -4, 2, 0, 0, 18);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
  grad.addColorStop(0.6, `${tint}99`);
  grad.addColorStop(1, `${tint}22`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 2, 16, Math.PI, 0, false);
  ctx.quadraticCurveTo(0, 10, -16, 2);
  ctx.fill();

  ctx.restore();
}

function drawMantaRay(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, scale: number) {
  ctx.save();
  ctx.translate(x, y);
  const wing = Math.sin(t * 1.4) * 9;
  ctx.scale(scale, scale);

  ctx.fillStyle = 'rgba(72, 196, 212, 0.42)';
  ctx.strokeStyle = 'rgba(155, 245, 255, 0.55)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(28, 0);
  ctx.quadraticCurveTo(4, -28 + wing, -18, -32 + wing);
  ctx.quadraticCurveTo(-8, -6, -16, 0);
  ctx.lineTo(-42, Math.sin(t * 2.2) * 4);
  ctx.lineTo(-16, 2);
  ctx.quadraticCurveTo(-8, 8, -18, 30 - wing * 0.7);
  ctx.quadraticCurveTo(4, 24 - wing * 0.7, 28, 0);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function measureRoundPill(ctx: CanvasRenderingContext2D, text: string, hasDot: boolean): number {
  ctx.save();
  ctx.font = '500 11.5px "Noto Sans SC", -apple-system, sans-serif';
  const w = ctx.measureText(text).width + (hasDot ? 33 : 18);
  ctx.restore();
  return w;
}

export const OceanCanvas: React.FC<OceanCanvasProps> = ({
  ocean,
  agents,
  quests,
  noiseState,
  noiseLevel,
  burstSeq,
  variant = 'full',
  onSelectQuest,
  selectedQuestId,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitRegionsRef = useRef<HitRegion[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const actorsRef = useRef<Map<string, AgentActorState>>(new Map());
  const fishRef = useRef<AmbientFish[]>([]);
  const propsRef = useRef({
    ocean,
    agents,
    quests,
    noiseState,
    noiseLevel,
    selectedQuestId,
    variant,
  });
  propsRef.current = {
    ocean,
    agents,
    quests,
    noiseState,
    noiseLevel,
    selectedQuestId,
    variant,
  };

  const lastBurstRef = useRef(burstSeq);

  // Trigger celebratory golden pearl burst on unlock/reward
  useEffect(() => {
    if (burstSeq > lastBurstRef.current) {
      lastBurstRef.current = burstSeq;
      const canvas = canvasRef.current;
      const w = canvas?.clientWidth || window.innerWidth;
      const h = canvas?.clientHeight || window.innerHeight;
      const cx = w * 0.5;
      const cy = h * 0.48;
      const colors = ['#ffe58f', '#ffca6b', '#8ef6e4', '#ff9b7b', '#ffffff'];
      for (let i = 0; i < 42; i++) {
        const angle = (Math.PI * 2 * i) / 42 + (Math.random() - 0.5) * 0.3;
        const speed = 1.6 + Math.random() * 4.2;
        particlesRef.current.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 1.2,
          size: 2.2 + Math.random() * 4,
          alpha: 1,
          life: 0,
          maxLife: 55 + Math.random() * 45,
          color: colors[i % colors.length],
          kind: i % 3 === 0 ? 'bubble' : 'spark',
        });
      }
      particlesRef.current.push({
        x: cx,
        y: cy,
        vx: 0,
        vy: 0,
        size: 16,
        alpha: 0.9,
        life: 0,
        maxLife: 55,
        color: '#ffe082',
        kind: 'ripple',
      });
    }
  }, [burstSeq]);

  // Trigger surface sonar ripples on sudden noise spike
  useEffect(() => {
    if (noiseState === 'spike' || noiseState === 'noisy') {
      const w = window.innerWidth;
      particlesRef.current.push({
        x: w * (0.3 + Math.random() * 0.4),
        y: 68,
        vx: 0,
        vy: 0,
        size: 20,
        alpha: 0.65,
        life: 0,
        maxLife: 70,
        color: noiseState === 'noisy' ? '#ffb385' : '#9eeaf9',
        kind: 'ripple',
      });
    }
  }, [noiseState]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = canvas.parentElement?.clientWidth || window.innerWidth;
    let height = canvas.parentElement?.clientHeight || window.innerHeight;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.parentElement?.getBoundingClientRect();
      width = Math.max(240, Math.round(rect?.width || window.innerWidth));
      height = Math.max(140, Math.round(rect?.height || window.innerHeight));
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);
    window.addEventListener('resize', resize);

    // Initialize ambient schooling fish
    const initFish = () => {
      const list: AmbientFish[] = [];
      const fishCount = propsRef.current.variant === 'banner' ? 12 : 20;
      for (let i = 0; i < fishCount; i++) {
        list.push({
          x: Math.random() * width,
          y: Math.min(height - 40, Math.max(28, height * (0.2 + Math.random() * 0.52))),
          vx: (Math.random() > 0.5 ? 1 : -1) * (0.45 + Math.random() * 0.65),
          vy: (Math.random() - 0.5) * 0.2,
          size: 4 + Math.random() * 3,
          hue: i % 3 === 0 ? '#a8f0ff' : i % 3 === 1 ? '#72d5e8' : '#e0f7fa',
          phase: Math.random() * Math.PI * 2,
          shelterSide: i % 2 === 0 ? -1 : 1,
          species: 'fry',
        });
      }
      fishRef.current = list;
    };
    initFish();

    // Ensure unlocked fish species appear in school
    const syncUnlockedSpecies = (unlocked: string[]) => {
      const targetSpecies: Array<{ id: string; species: AmbientFish['species']; color: string; size: number }> = [
        { id: 'clownfish', species: 'clownfish', color: '#ff8a5b', size: 10 },
        { id: 'blue_tang', species: 'blue_tang', color: '#3ea6ff', size: 11 },
        { id: 'butterflyfish', species: 'butterflyfish', color: '#ffd166', size: 10.5 },
      ];
      for (const spec of targetSpecies) {
        if (unlocked.includes(spec.id) && !fishRef.current.some((f) => f.species === spec.species)) {
          fishRef.current.push({
            x: width * (0.35 + Math.random() * 0.35),
            y: height * (0.32 + Math.random() * 0.3),
            vx: 0.75,
            vy: 0.08,
            size: spec.size,
            hue: spec.color,
            phase: Math.random() * Math.PI * 2,
            shelterSide: Math.random() > 0.5 ? 1 : -1,
            species: spec.species,
          });
        }
      }
    };

    const startTime = performance.now();

    const frame = (now: number) => {
      const t = (now - startTime) * 0.001;
      const {
        ocean: curOcean,
        agents: curAgents,
        quests: curQuests,
        noiseState: curNoise,
        selectedQuestId: curSel,
        variant: curVariant,
      } = propsRef.current;
      const isMicro = curVariant === 'micro';
      const isBanner = curVariant === 'banner' || isMicro;
      const pal = BIOME_PALETTES[curOcean.biome] || BIOME_PALETTES.coral_bay;
      syncUnlockedSpecies(curOcean.unlockedCreatures);

      // 1. Pelagic gradient backdrop
      const bg = ctx.createLinearGradient(0, 0, 0, height);
      bg.addColorStop(0, pal.top);
      bg.addColorStop(0.42, pal.mid);
      bg.addColorStop(1, pal.deep);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      // Optional aurora ribbons for aurora_sea biome
      if (pal.aurora) {
        ctx.save();
        for (let i = 0; i < 3; i++) {
          const grad = ctx.createLinearGradient(0, 0, width, 240);
          grad.addColorStop(0, 'rgba(94, 234, 212, 0)');
          grad.addColorStop(0.35, i === 1 ? 'rgba(167, 139, 250, 0.16)' : 'rgba(94, 234, 212, 0.15)');
          grad.addColorStop(0.7, 'rgba(56, 189, 248, 0.12)');
          grad.addColorStop(1, 'rgba(94, 234, 212, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          for (let x = 0; x <= width; x += 60) {
            const wy = 90 + i * 38 + Math.sin(x * 0.005 + t * 0.65 + i * 1.4) * 34;
            ctx.lineTo(x, wy);
          }
          ctx.lineTo(width, 0);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // 2. Drifting volumetric light shafts from surface
      ctx.save();
      const shaftCount = 7;
      const noiseDim = curNoise === 'noisy' ? 0.38 : curNoise === 'spike' ? 0.72 : 1;
      for (let i = 0; i < shaftCount; i++) {
        const baseX = (i / (shaftCount - 1)) * width * 1.1 - width * 0.05;
        const drift = Math.sin(t * 0.25 + i * 1.3) * 36;
        const topW = 55 + (i % 3) * 28;
        const botW = topW * 2.35;
        const grad = ctx.createLinearGradient(baseX + drift, 0, baseX + drift + 70, height * 0.85);
        grad.addColorStop(0, pal.ray);
        grad.addColorStop(0.65, `rgba(140, 230, 245, ${0.025 * noiseDim})`);
        grad.addColorStop(1, 'rgba(140, 230, 245, 0)');
        ctx.globalAlpha = noiseDim;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(baseX + drift, 0);
        ctx.lineTo(baseX + drift + topW, 0);
        ctx.lineTo(baseX + drift + botW + 50, height * 0.92);
        ctx.lineTo(baseX + drift - botW * 0.2 + 50, height * 0.92);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Waterline shimmer
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (let x = 0; x <= width; x += 28) {
        ctx.lineTo(x, 12 + Math.sin(x * 0.014 + t * 1.5) * 4 + Math.cos(x * 0.03 - t * 1.1) * 2);
      }
      ctx.lineTo(width, 0);
      ctx.closePath();
      ctx.fillStyle = pal.caustic;
      ctx.fill();
      ctx.restore();

      // 3. Ambient rising plankton / micro-bubbles
      if (Math.random() < 0.24) {
        particlesRef.current.push({
          x: Math.random() * width,
          y: height - 25,
          vx: (Math.random() - 0.5) * 0.25,
          vy: -(0.4 + Math.random() * 0.75),
          size: 1.5 + Math.random() * 2.8,
          alpha: 0.22 + Math.random() * 0.3,
          life: 0,
          maxLife: 240 + Math.random() * 140,
          color: '#d8f8ff',
          kind: 'bubble',
        });
      }

      // 4. Distant seabed dune layer
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let x = 0; x <= width; x += 40) {
        const y = height - 88 + Math.sin(x * 0.0045 + 0.6) * 22 + Math.cos(x * 0.009) * 10;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fillStyle = pal.sandA;
      ctx.fill();

      // 5. Sunken ancient ruins (repaired gradually as student learns/reviews!)
      const ruinsX = width * 0.54;
      const ruinsY = height - 82;
      ctx.save();
      const ruinsCount = 5;
      const repaired = curOcean.repairedRuins || 0;
      for (let i = 0; i < ruinsCount; i++) {
        const px = ruinsX + (i - 2) * 58;
        const pH = i === 1 || i === 3 ? 68 : i === 2 ? 84 : 48;
        const isLit = i < repaired;
        ctx.fillStyle = isLit ? 'rgba(94, 152, 174, 0.52)' : 'rgba(26, 62, 82, 0.55)';
        ctx.beginPath();
        ctx.roundRect(px - 8, ruinsY - pH, 16, pH + 22, [4, 4, 0, 0]);
        ctx.fill();
        if (isLit) {
          const glow = 0.45 + Math.sin(t * 2 + i) * 0.2;
          ctx.fillStyle = `rgba(126, 232, 250, ${glow})`;
          ctx.beginPath();
          ctx.roundRect(px - 2.2, ruinsY - pH + 14, 4.4, pH * 0.48, 2);
          ctx.fill();
        }
      }
      // Arch lintel when repaired >= 3
      if (repaired >= 3) {
        ctx.fillStyle = 'rgba(104, 176, 198, 0.46)';
        ctx.beginPath();
        ctx.roundRect(ruinsX - 72, ruinsY - 76, 144, 12, 4);
        ctx.fill();
      }
      ctx.restore();

      // 6. Growing Coral Reefs (scaled by focusSecondsTotal!)
      const focusMins = curOcean.focusSecondsTotal / 60;
      const coralDepth = isBanner ? 2 : focusMins >= 25 ? 4 : focusMins >= 8 ? 3 : 2;
      const coralLen = isBanner ? Math.min(20, 14 + focusMins * 0.2) : Math.min(36, 21 + focusMins * 0.55);
      const sway = Math.sin(t * 0.9);
      const coralSpots = [
        { x: width * 0.14, y: height - 58, color: '#ff8a75', angle: -Math.PI / 2 - 0.12 },
        { x: width * 0.27, y: height - 48, color: '#f7b267', angle: -Math.PI / 2 + 0.1 },
        { x: width * 0.42, y: height - 44, color: '#f4978e', angle: -Math.PI / 2 - 0.05 },
        { x: width * 0.72, y: height - 48, color: '#e980a8', angle: -Math.PI / 2 - 0.08 },
        { x: width * 0.87, y: height - 50, color: '#6ee7c2', angle: -Math.PI / 2 + 0.14 },
      ];
      for (const spot of coralSpots) {
        drawCoralBranch(ctx, spot.x, spot.y, coralLen, spot.angle, coralDepth, spot.color, sway);
      }

      // 7. Foreground sand bed
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let x = 0; x <= width; x += 36) {
        const y = height - 44 + Math.sin(x * 0.006 + 2.1) * 14 + Math.cos(x * 0.014) * 5;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fillStyle = pal.sandB;
      ctx.fill();

      // 8. Swaying kelp fronds along edges (shelter for fish during noise!)
      const kelpPositions = isBanner ? [28, 56, width - 32, width - 60] : [42, 76, 110, width - 52, width - 88, width - 122];
      kelpPositions.forEach((kx, idx) => {
        const blades = isBanner ? 3 : 5;
        const segH = isBanner ? 20 : 34 + (idx % 2) * 8;
        ctx.beginPath();
        let px = kx;
        let py = height - 24;
        ctx.moveTo(px, py);
        for (let s = 1; s <= blades; s++) {
          const offset = Math.sin(t * 1.15 + idx * 0.8 + s * 0.6) * (6 + s * 4.5);
          px = kx + offset;
          py -= segH;
          ctx.lineTo(px, py);
        }
        ctx.strokeStyle = idx % 2 === 0 ? 'rgba(42, 138, 122, 0.5)' : 'rgba(28, 112, 110, 0.45)';
        ctx.lineWidth = 8;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();
      });

      // 9. Rare unlocked ambient companions (jellyfish / manta ray)
      if (curOcean.unlockedCreatures.includes('moon_jelly')) {
        drawMoonJelly(
          ctx,
          width * 0.72 + Math.sin(t * 0.35) * 45,
          height * 0.28 + Math.cos(t * 0.55) * 26,
          t,
          0.95,
          '#b4c5ff',
        );
      }
      if (curOcean.unlockedCreatures.includes('lantern_squid')) {
        drawMoonJelly(
          ctx,
          width * 0.36 + Math.cos(t * 0.3) * 35,
          height * 0.24 + Math.sin(t * 0.5) * 20,
          t + 2,
          0.78,
          '#d8a4ff',
        );
      }
      if (curOcean.unlockedCreatures.includes('manta_ray')) {
        const mx = ((t * 28) % (width + 240)) - 120;
        const my = height * 0.22 + Math.sin(t * 0.45) * 30;
        drawMantaRay(ctx, mx, my, t, 1.1);
      }

      // 10. Ambient fish school with real noise reaction physics
      const school = fishRef.current;
      for (const f of school) {
        if (curNoise === 'noisy') {
          // Hide inside kelp/coral shelter
          const tx = f.shelterSide < 0 ? 85 + (f.phase * 12) % 70 : width - 85 - (f.phase * 12) % 70;
          const ty = height - 105 - (f.phase * 10) % 50;
          f.vx += (tx - f.x) * 0.0028;
          f.vy += (ty - f.y) * 0.0028;
          f.vx *= 0.92;
          f.vy *= 0.92;
        } else if (curNoise === 'spike') {
          // Sudden scatter burst
          const dx = f.x - width * 0.5;
          const dy = f.y - 80;
          const dist = Math.hypot(dx, dy) || 1;
          f.vx += (dx / dist) * 0.45;
          f.vy += Math.abs(dy / dist) * 0.22;
          const spd = Math.hypot(f.vx, f.vy);
          if (spd > 4.6) {
            f.vx = (f.vx / spd) * 4.6;
            f.vy = (f.vy / spd) * 4.6;
          }
        } else {
          // Serene gliding
          const desiredSpd = f.species === 'fry' ? 0.85 : 1.05;
          const dir = f.vx >= 0 ? 1 : -1;
          f.vx += (dir * desiredSpd - f.vx) * 0.025;
          f.vy += (Math.sin(t * 0.9 + f.phase) * 0.22 - f.vy) * 0.05;
          if (f.x < 36) f.vx = Math.abs(f.vx);
          if (f.x > width - 36) f.vx = -Math.abs(f.vx);
          const minY = isBanner ? 24 : 76;
          const maxY = isBanner ? height - 34 : height - 105;
          if (f.y < minY) f.vy = Math.abs(f.vy) + 0.15;
          if (f.y > maxY) f.vy = -Math.abs(f.vy) - 0.15;
        }

        f.x += f.vx;
        f.y += f.vy;

        ctx.save();
        ctx.translate(f.x, f.y);
        const angle = Math.atan2(f.vy, f.vx);
        if (Math.cos(angle) < 0) {
          ctx.scale(-1, 1);
          ctx.rotate(-angle + Math.PI);
        } else {
          ctx.rotate(angle);
        }
        const wag = Math.sin(t * 7 + f.phase) * (f.size * 0.35);

        ctx.globalAlpha = curNoise === 'noisy' ? 0.38 : f.species === 'fry' ? 0.62 : 0.94;
        ctx.fillStyle = f.hue;
        ctx.beginPath();
        ctx.ellipse(0, 0, f.size, f.size * 0.56, 0, 0, Math.PI * 2);
        ctx.fill();

        // Tail
        ctx.beginPath();
        ctx.moveTo(-f.size * 0.85, 0);
        ctx.lineTo(-f.size * 1.55, -f.size * 0.52 + wag);
        ctx.lineTo(-f.size * 1.55, f.size * 0.52 + wag);
        ctx.closePath();
        ctx.fill();

        // Clownfish stripes / tang details
        if (f.species === 'clownfish') {
          ctx.fillStyle = '#fff5ea';
          ctx.fillRect(-f.size * 0.25, -f.size * 0.52, f.size * 0.22, f.size * 1.04);
          ctx.fillRect(f.size * 0.28, -f.size * 0.44, f.size * 0.18, f.size * 0.88);
        } else if (f.species === 'blue_tang') {
          ctx.fillStyle = '#ffd166';
          ctx.beginPath();
          ctx.moveTo(-f.size * 0.85, 0);
          ctx.lineTo(-f.size * 1.55, -f.size * 0.48 + wag);
          ctx.lineTo(-f.size * 1.55, f.size * 0.48 + wag);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // 11. Hero Agent Companions inside full container bounds (no side-rail clutter!)
      const hitRegions: HitRegion[] = [];
      const activeOrWaiting = curQuests
        .filter((q) => q.status === 'queued' || q.status === 'working' || q.status === 'tool_use' || q.status === 'waiting_challenge' || q.status === 'error')
        .slice(0, isBanner ? 3 : 5);

      const representedAgents = new Set(activeOrWaiting.map((q) => q.agent));
      const idlePositions: Record<string, { x: number; y: number }> = {
        pi: { x: width * 0.2, y: height * (isBanner ? 0.52 : 0.45) },
        omp: { x: width * 0.42, y: height * (isBanner ? 0.45 : 0.35) },
        codex: { x: width * 0.64, y: height * (isBanner ? 0.54 : 0.54) },
        agy: { x: width * 0.83, y: height * (isBanner ? 0.47 : 0.4) },
      };

      for (const a of curAgents) {
        if (representedAgents.has(a.id)) continue;
        const pos = idlePositions[a.id];
        if (!pos) continue;
        const meta = AGENT_CREATURE_META[a.id];
        const bobX = pos.x + Math.sin(t * 0.42 + pos.x * 0.01) * (isBanner ? 18 : 28);
        const bobY = pos.y + Math.cos(t * 0.65 + pos.y * 0.01) * (isBanner ? 8 : 14);
        const facing = Math.cos(t * 0.42 + pos.x * 0.01) >= 0 ? 1 : -1;

        ctx.save();
        ctx.globalAlpha = a.available ? 0.72 : 0.3;
        const sc = isBanner ? 0.66 : 0.92;
        if (a.creature === 'octopus') {
          drawOctopus(ctx, bobX, bobY, sc, t, meta.accent, 'idle', 1);
        } else if (a.creature === 'dolphin') {
          drawDolphin(ctx, bobX, bobY, sc, t, meta.accent, 'idle', facing);
        } else if (a.creature === 'seal') {
          drawSeal(ctx, bobX, bobY, sc, t, meta.accent, 'idle', facing);
        } else {
          drawTurtle(ctx, bobX, bobY, sc, t, meta.accent, 'idle', facing);
        }
        ctx.restore();
      }

      const safeLeft = 36;
      const safeRight = width - 36;
      const spanW = Math.max(220, safeRight - safeLeft);
      const safeMidX = safeLeft + spanW * 0.5;
      const placedPills: Array<{ x: number; y: number; w: number; h: number }> = [];

      const count = activeOrWaiting.length;
      activeOrWaiting.forEach((q, idx) => {
        const meta = AGENT_CREATURE_META[q.agent];
        const frac = count === 1 ? 0.5 : idx / (count - 1);
        const laneX = safeLeft + spanW * (0.16 + frac * 0.68);
        const laneWaveY = isBanner || count <= 1 ? 0 : idx % 2 === 0 ? -36 : 40;
        let targetX = laneX;
        let targetY = height * (isBanner ? 0.55 : 0.44) + laneWaveY;

        if (q.status === 'queued' || q.status === 'working') {
          targetX = Math.max(safeLeft + 46, Math.min(safeRight - 46, laneX + Math.sin(t * 0.58 + idx * 2.1) * (isBanner ? 22 : 34)));
          targetY = height * (isBanner ? 0.55 : 0.45) + laneWaveY + Math.cos(t * 0.82 + idx * 1.4) * (isBanner ? 8 : 16);
        } else if (q.status === 'tool_use') {
          targetX = Math.max(safeLeft + 46, Math.min(safeRight - 46, laneX + Math.sin(t * 0.85 + idx) * 24));
          targetY = isBanner ? height * 0.62 : height - 150 + Math.sin(t * 2.4) * 9;
        } else if (q.status === 'waiting_challenge') {
          targetX = laneX + Math.sin(t * 0.72 + idx) * 7;
          targetY = height * (isBanner ? 0.54 : 0.41) + laneWaveY + Math.cos(t * 1.2 + idx) * 7;
        } else if (q.status === 'error') {
          targetX = safeMidX + (idx % 2 === 0 ? -56 : 56);
          targetY = height * 0.54 + Math.sin(t * 2) * 5;
        }

        let actor = actorsRef.current.get(q.id);
        if (!actor) {
          actor = { x: targetX, y: targetY + 24, vx: 0, vy: 0, phase: Math.random() * Math.PI * 2 };
          actorsRef.current.set(q.id, actor);
        }
        const prevX = actor.x;
        actor.x += (targetX - actor.x) * 0.045;
        actor.y += (targetY - actor.y) * 0.045;
        const facing = actor.x - prevX >= -0.05 ? 1 : -1;

        if (curSel === q.id && !isBanner) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(actor.x, actor.y, 50 + Math.sin(t * 3) * 3, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([6, 6]);
          ctx.stroke();
          ctx.restore();
        }

        if (q.status === 'error') {
          const r = 22 + ((t * 38) % 36);
          const alpha = Math.max(0, 0.7 - (r - 22) / 36);
          ctx.beginPath();
          ctx.arc(actor.x, actor.y, r, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(255, 130, 102, ${alpha})`;
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        if (q.status === 'tool_use') {
          const beam = ctx.createLinearGradient(actor.x, actor.y + 8, actor.x, height - 20);
          beam.addColorStop(0, 'rgba(255, 226, 130, 0.3)');
          beam.addColorStop(1, 'rgba(255, 226, 130, 0)');
          ctx.fillStyle = beam;
          ctx.beginPath();
          ctx.moveTo(actor.x - 8, actor.y + 10);
          ctx.lineTo(actor.x + 8, actor.y + 10);
          ctx.lineTo(actor.x + 32, height - 20);
          ctx.lineTo(actor.x - 32, height - 20);
          ctx.closePath();
          ctx.fill();
        }

        const scale = isMicro ? 0.44 : isBanner ? 0.72 : q.status === 'waiting_challenge' ? 1.12 : 1.04;
        if (q.agent === 'codex') {
          drawOctopus(ctx, actor.x, actor.y, scale, t, meta.accent, q.status, 1);
        } else if (q.agent === 'omp') {
          drawDolphin(ctx, actor.x, actor.y, scale, t, meta.accent, q.status, facing);
        } else if (q.agent === 'agy') {
          drawSeal(ctx, actor.x, actor.y, scale, t, meta.accent, q.status, facing);
        } else {
          drawTurtle(ctx, actor.x, actor.y, scale, t, meta.accent, q.status, facing);
        }

        if (q.status === 'waiting_challenge') {
          drawTreasureChest(ctx, actor.x + (isMicro ? 14 : isBanner ? 24 : 34), actor.y + 3 + Math.sin(t * 2.4) * 2, isMicro ? 0.44 : isBanner ? 0.65 : 0.92, t, true);
        }

        if (!isMicro) {
          const shortQ = q.question.length > 8 ? `${q.question.slice(0, 7)}…` : q.question;
          const label =
            q.status === 'waiting_challenge'
              ? `宝箱 · ${shortQ}`
              : q.status === 'tool_use'
              ? `工具 · ${q.toolName || 'tool'}`
              : q.status === 'error'
              ? `求助 · ${shortQ}`
              : `${meta.name} · ${shortQ}`;

          const pillW = measureRoundPill(ctx, label, true);
          const pillH = 23;
          let pillX = Math.max(safeLeft + pillW / 2 - 4, Math.min(safeRight - pillW / 2 + 4, actor.x));
          let pillY = actor.y - (isBanner ? 34 : 46);
          for (const prev of placedPills) {
            const overlapX = Math.abs(pillX - prev.x) < (pillW + prev.w) / 2 + 8;
            const overlapY = Math.abs(pillY - prev.y) < pillH + 6;
            if (overlapX && overlapY) pillY = prev.y - pillH - 6;
          }
          pillY = Math.max(isBanner ? 18 : 30, pillY);
          placedPills.push({ x: pillX, y: pillY, w: pillW, h: pillH });

          drawRoundPill(ctx, label, pillX, pillY, {
            bg: q.status === 'waiting_challenge' ? 'rgba(40, 32, 12, 0.8)' : 'rgba(8, 28, 44, 0.76)',
            border:
              q.status === 'waiting_challenge'
                ? 'rgba(255, 214, 102, 0.68)'
                : q.status === 'error'
                ? 'rgba(255, 120, 100, 0.65)'
                : 'rgba(255, 255, 255, 0.2)',
            color: q.status === 'waiting_challenge' ? '#ffe8a3' : '#e8f7fb',
            dotColor:
              q.status === 'waiting_challenge'
                ? '#ffd166'
                : q.status === 'error'
                ? '#ff7864'
                : meta.accent,
          });
        }

        hitRegions.push({ questId: q.id, x: actor.x, y: actor.y, r: isBanner ? 38 : 54 });
      });
      hitRegionsRef.current = hitRegions;

      // 12. Update & draw particles (bubbles, sparks, ripples)
      const nextParticles: Particle[] = [];
      for (const p of particlesRef.current) {
        p.life += 1;
        if (p.life >= p.maxLife) continue;
        const progress = p.life / p.maxLife;
        p.x += p.vx;
        p.y += p.vy;
        if (p.kind === 'bubble') {
          p.x += Math.sin(t * 2 + p.y * 0.04) * 0.25;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(210, 248, 255, ${p.alpha * (1 - progress)})`;
          ctx.lineWidth = 1;
          ctx.stroke();
        } else if (p.kind === 'spark') {
          p.vy += 0.04;
          p.vx *= 0.985;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (1 - progress * 0.5), 0, Math.PI * 2);
          ctx.fillStyle = p.color;
          ctx.globalAlpha = Math.max(0, 1 - progress);
          ctx.fill();
          ctx.globalAlpha = 1;
        } else if (p.kind === 'ripple') {
          const rad = p.size + progress * 190;
          ctx.beginPath();
          ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
          ctx.strokeStyle = p.color;
          ctx.globalAlpha = p.alpha * (1 - progress);
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        nextParticles.push(p);
      }
      particlesRef.current = nextParticles;

      // Soft dim veil when sustained noisy environment detected
      if (curNoise === 'noisy') {
        ctx.fillStyle = 'rgba(5, 18, 30, 0.28)';
        ctx.fillRect(0, 0, width, height);
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, []);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    for (const hit of hitRegionsRef.current) {
      if (Math.hypot(mx - hit.x, my - hit.y) <= hit.r) {
        onSelectQuest(hit.questId);
        return;
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const hovering = hitRegionsRef.current.some((h) => Math.hypot(mx - h.x, my - h.y) <= h.r);
    e.currentTarget.style.cursor = hovering ? 'pointer' : 'default';
  };

  return (
    <canvas
      ref={canvasRef}
      onClick={handleClick}
      onMouseMove={handleMouseMove}
      aria-label="QuietSea 海洋生态画布"
      className={`ocean-canvas ${variant === 'banner' ? 'ocean-canvas-banner' : 'ocean-canvas-full'}`}
    />
  );
};
