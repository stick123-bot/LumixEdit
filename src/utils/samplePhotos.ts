/**
 * Generates an artistic portrait illustration photo on-the-fly for quick demo testing
 * when the user clicks "示例样片试玩" without needing external network assets.
 */
export function createDemoPortraitDataUrl(): string {
  const c = document.createElement('canvas');
  c.width = 1080;
  c.height = 1440;
  const ctx = c.getContext('2d')!;

  // Soft sunset studio backdrop
  const bg = ctx.createLinearGradient(0, 0, 1080, 1440);
  bg.addColorStop(0, '#2a243b');
  bg.addColorStop(0.48, '#5e4368');
  bg.addColorStop(1, '#d98a7c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1440);

  // Bokeh studio lights
  const bokehs = [
    { x: 210, y: 280, r: 160, color: 'rgba(255, 190, 150, 0.22)' },
    { x: 880, y: 240, r: 210, color: 'rgba(130, 210, 255, 0.20)' },
    { x: 820, y: 980, r: 240, color: 'rgba(255, 120, 175, 0.18)' }
  ];
  for (const b of bokehs) {
    const g = ctx.createRadialGradient(b.x, b.y, 10, b.x, b.y, b.r);
    g.addColorStop(0, b.color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Hair back silhouette
  ctx.fillStyle = '#1d1621';
  ctx.beginPath();
  ctx.ellipse(540, 650, 290, 380, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(260, 620, 560, 540);

  // Shoulders & Dress
  const dress = ctx.createLinearGradient(240, 1050, 840, 1440);
  dress.addColorStop(0, '#ff7eb3');
  dress.addColorStop(1, '#7c3aed');
  ctx.fillStyle = dress;
  ctx.beginPath();
  ctx.moveTo(160, 1440);
  ctx.quadraticCurveTo(540, 1040, 920, 1440);
  ctx.closePath();
  ctx.fill();

  // Neck
  ctx.fillStyle = '#ebbfa8';
  ctx.fillRect(468, 840, 144, 230);

  // Face skin with natural warm shading
  const faceGrad = ctx.createRadialGradient(520, 580, 40, 540, 620, 270);
  faceGrad.addColorStop(0, '#f7d6c4');
  faceGrad.addColorStop(0.75, '#ecc0aa');
  faceGrad.addColorStop(1, '#dca991');
  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.ellipse(540, 610, 215, 275, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle cheeks
  for (const cx of [415, 665]) {
    const blush = ctx.createRadialGradient(cx, 665, 8, cx, 665, 68);
    blush.addColorStop(0, 'rgba(244, 114, 150, 0.32)');
    blush.addColorStop(1, 'rgba(244, 114, 150, 0)');
    ctx.fillStyle = blush;
    ctx.beginPath();
    ctx.arc(cx, 665, 68, 0, Math.PI * 2);
    ctx.fill();
  }

  // Two tiny test blemishes on cheek so user can test 祛痘笔 immediately!
  ctx.fillStyle = 'rgba(185, 95, 88, 0.72)';
  ctx.beginPath();
  ctx.arc(412, 706, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(652, 692, 5.5, 0, Math.PI * 2);
  ctx.fill();

  // Eyebrows
  ctx.strokeStyle = '#2d2028';
  ctx.lineWidth = 13;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(372, 530);
  ctx.quadraticCurveTo(432, 504, 492, 522);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(588, 522);
  ctx.quadraticCurveTo(648, 504, 708, 530);
  ctx.stroke();

  // Eyes
  for (const ex of [435, 645]) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(ex, 578, 44, 24, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#3b2835';
    ctx.beginPath();
    ctx.arc(ex, 578, 20, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#120d14';
    ctx.beginPath();
    ctx.arc(ex, 578, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 7, 571, 5.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#1f151d';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(ex, 582, 45, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();
  }

  // Nose subtle shadow
  ctx.strokeStyle = 'rgba(165, 115, 96, 0.55)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(536, 575);
  ctx.lineTo(528, 672);
  ctx.quadraticCurveTo(540, 686, 556, 672);
  ctx.stroke();

  // Lips
  ctx.fillStyle = '#d95b72';
  ctx.beginPath();
  ctx.moveTo(476, 748);
  ctx.quadraticCurveTo(515, 726, 540, 738);
  ctx.quadraticCurveTo(565, 726, 604, 748);
  ctx.quadraticCurveTo(540, 792, 476, 748);
  ctx.fill();

  // Front bangs hair
  ctx.fillStyle = '#1d1621';
  ctx.beginPath();
  ctx.moveTo(315, 560);
  ctx.quadraticCurveTo(410, 340, 550, 345);
  ctx.quadraticCurveTo(705, 350, 768, 565);
  ctx.quadraticCurveTo(660, 430, 540, 445);
  ctx.quadraticCurveTo(415, 430, 315, 560);
  ctx.fill();

  return c.toDataURL('image/jpeg', 0.94);
}
