import { formatNum } from './geometry';
import { computeSunState } from '../components/SunPathControls';

/**
 * 業主版評估報告：Canvas 繪圖模組
 * ------------------------------------------------------------
 * - renderAxonometric：依「實際基地多邊形 + 各樓層真實樓板輪廓 + 道路邊」繪製等角白模
 * - renderElevation  ：沿主要道路方向投影的正立面示意（含人尺度、樓層線、窗格節奏）
 * - renderReportImage：750px 邏輯寬（2x 輸出）的 LINE 長圖，編輯式排版、高度依內容自動裁切
 * 只讀取既有計算資料，不更動任何計算或 3D 邏輯。
 */

// ── 色票：墨黑 / 暖紙灰 / 單一陶土橘 ──
const C = {
    paper: '#F7F5F0',
    paperDeep: '#EDE9E1',
    ink: '#1A1917',
    ink2: '#3A3733',
    muted: '#6B665E',
    faint: '#9A948A',
    hair: '#D9D4CA',
    accent: '#C85A32',
    accentSoft: '#F3E6DE',
    white: '#FFFFFF'
};
const SANS = '"Noto Sans TC","PingFang TC","Microsoft JhengHei","Heiti TC",sans-serif';
const SERIF = '"Noto Serif TC","Songti TC","PMingLiU","MingLiU",serif';
const font = (weight, size, family = SANS) => `${weight} ${size}px ${family}`;

// ─────────────────────────────────────────────
// 幾何工具
// ─────────────────────────────────────────────
const signedArea = (pts) => {
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const q = pts[(i + 1) % pts.length];
        a += p.x * q.y - q.x * p.y;
    }
    return a / 2;
};
const centroidOf = (pts) => {
    const n = pts.length || 1;
    return pts.reduce((acc, p) => ({ x: acc.x + p.x / n, y: acc.y + p.y / n }), { x: 0, y: 0 });
};
const outwardNormal = (p, q, area) => {
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    return area >= 0 ? { x: dy / len, y: -dx / len } : { x: -dy / len, y: dx / len };
};

/**
 * 從 App 狀態整理出報告繪圖需要的幾何資料（公尺座標）
 */
export function buildReportGeometry({ inputs = {}, finalRes = {}, massingSummary = {}, activeSite }) {
    let site = massingSummary?.basePoints || activeSite?.basePoints || activeSite?.baseGeometry?.points || null;
    if (!site || site.length < 3) {
        const side = Math.sqrt(finalRes.base || 200);
        const h = side / 2;
        site = [{ x: -h, y: -h }, { x: h, y: -h }, { x: h, y: h }, { x: -h, y: h }];
    }

    let floors = Array.isArray(massingSummary?.floorFootprints) && massingSummary.floorFootprints.length > 0
        ? massingSummary.floorFootprints.filter(f => f.points && f.points.length >= 3)
        : null;

    // 後備：尚未取得 3D 量體時，以建蔽率縮放基地輪廓並依樓高堆疊
    if (!floors || floors.length === 0) {
        const base = finalRes.base || Math.abs(signedArea(site));
        const ratio = base > 0 ? Math.min(0.92, Math.sqrt((finalRes.maxBuildingArea || base * 0.5) / base)) : 0.7;
        const c = centroidOf(site);
        const fp = site.map(p => ({ x: c.x + (p.x - c.x) * ratio, y: c.y + (p.y - c.y) * ratio }));
        const n = Math.max(1, finalRes.floorsAbove || 3);
        const fh1 = parseFloat(inputs.floorHeight1F) || 4.2;
        const fhO = parseFloat(inputs.floorHeightOther) || 3.4;
        let z = 0;
        floors = Array.from({ length: n }).map((_, i) => {
            const h = i === 0 ? fh1 : fhO;
            const f = { id: `${i + 1}F`, z, h, points: fp };
            z += h;
            return f;
        });
    }

    const roads = (inputs.roads || []).map(r => {
        const idxs = Array.isArray(r.edgeIndices) && r.edgeIndices.length > 0 ? r.edgeIndices : [r.edgeIndex ?? 2];
        return { ...r, edges: idxs.filter(i => Number.isInteger(i) && i >= 0 && i < site.length), width: parseFloat(r.width) || 6 };
    }).filter(r => r.edges.length > 0);

    const structureTop = floors.reduce((m, f) => Math.max(m, f.z + f.h), 0);
    const roofH = finalRes.roofProtrusionHeight || (floors.length <= 5 ? 3.5 : 6);
    return {
        site,
        floors,
        roads,
        structureTop,
        roofH,
        frontYard: parseFloat(inputs.frontYardDepth) || 0,
        northAngle: parseFloat(inputs.northAngle) || 0
    };
}

// ─────────────────────────────────────────────
// 等角白模
// ─────────────────────────────────────────────
const AXO_ROT = (-28 * Math.PI) / 180;
const AXO_K = 0.52; // 平面壓縮比
const AXO_Z = 0.92; // 高度比
const rot = (p) => ({
    X: p.x * Math.cos(AXO_ROT) - p.y * Math.sin(AXO_ROT),
    Y: p.x * Math.sin(AXO_ROT) + p.y * Math.cos(AXO_ROT)
});
const proj = (p, z = 0) => {
    const r = rot(p);
    return { x: r.X, y: r.Y * AXO_K - z * AXO_Z, depth: r.Y };
};

const lerpColor = (a, b, t) => {
    const pa = parseInt(a.slice(1), 16);
    const pb = parseInt(b.slice(1), 16);
    const ch = (s) => [(s >> 16) & 255, (s >> 8) & 255, s & 255];
    const [r1, g1, b1] = ch(pa);
    const [r2, g2, b2] = ch(pb);
    const m = (x, y) => Math.round(x + (y - x) * t);
    return `rgb(${m(r1, r2)},${m(g1, g2)},${m(b1, b2)})`;
};

/**
 * 在指定畫布區域繪製等角白模
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} geom buildReportGeometry 的輸出
 * @param {{x:number,y:number,w:number,h:number}} box 邏輯座標區域
 */
export function drawAxonometric(ctx, geom, box, opts = {}) {
    const { site, floors, roads, roofH, frontYard } = geom;
    const area = signedArea(site);
    const EXT = 7; // 道路兩端延伸（公尺）

    // 1. 道路四邊形（公尺座標）
    const roadQuads = [];
    roads.forEach(r => {
        r.edges.forEach(ei => {
            const p = site[ei];
            const q = site[(ei + 1) % site.length];
            const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
            const u = { x: (q.x - p.x) / len, y: (q.y - p.y) / len };
            const n = outwardNormal(p, q, area);
            const w = Math.min(r.width, 14);
            const a = { x: p.x - u.x * EXT, y: p.y - u.y * EXT };
            const b = { x: q.x + u.x * EXT, y: q.y + u.y * EXT };
            roadQuads.push({
                pts: [a, b, { x: b.x + n.x * w, y: b.y + n.y * w }, { x: a.x + n.x * w, y: a.y + n.y * w }],
                center: [{ x: a.x + n.x * w / 2, y: a.y + n.y * w / 2 }, { x: b.x + n.x * w / 2, y: b.y + n.y * w / 2 }],
                label: `${r.name ? `${r.name} ` : ''}${r.width} m`,
                labelAt: { x: (p.x + q.x) / 2 + n.x * w / 2, y: (p.y + q.y) / 2 + n.y * w / 2 },
                isPrimary: r.type === 'primary'
            });
        });
    });

    // 2. 前院景觀樹（主路邊內側）
    const trees = [];
    const primary = roads.find(r => r.type === 'primary') || roads[0];
    if (primary && frontYard >= 1.5) {
        const ei = primary.edges[0];
        const p = site[ei];
        const q = site[(ei + 1) % site.length];
        const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
        const u = { x: (q.x - p.x) / len, y: (q.y - p.y) / len };
        const n = outwardNormal(p, q, area);
        const inset = Math.min(frontYard * 0.5, 1.6);
        [0.12, 0.88].forEach(t => {
            trees.push({ x: p.x + u.x * len * t - n.x * inset, y: p.y + u.y * len * t - n.y * inset });
        });
    }

    // 3. 計算投影邊界並自動縮放置中
    const allScreen = [];
    site.forEach(p => allScreen.push(proj(p)));
    roadQuads.forEach(rq => rq.pts.forEach(p => allScreen.push(proj(p))));
    floors.forEach(f => f.points.forEach(p => allScreen.push(proj(p, f.z + f.h))));
    const top = floors[floors.length - 1];
    if (top) allScreen.push(proj(centroidOf(top.points), top.z + top.h + roofH));
    const minX = Math.min(...allScreen.map(s => s.x));
    const maxX = Math.max(...allScreen.map(s => s.x));
    const minY = Math.min(...allScreen.map(s => s.y));
    const maxY = Math.max(...allScreen.map(s => s.y));
    const pad = opts.pad ?? 44;
    const s = Math.min((box.w - pad * 2) / Math.max(1, maxX - minX), (box.h - pad * 2) / Math.max(1, maxY - minY));
    const ox = box.x + box.w / 2 - ((minX + maxX) / 2) * s;
    const oy = box.y + box.h / 2 - ((minY + maxY) / 2) * s + (opts.offsetY || 0);
    const P = (p, z = 0) => {
        const r = proj(p, z);
        return { x: ox + r.x * s, y: oy + r.y * s, depth: r.depth };
    };
    const pathPoly = (pts, z = 0) => {
        ctx.beginPath();
        pts.forEach((p, i) => {
            const sp = P(p, z);
            if (i === 0) ctx.moveTo(sp.x, sp.y);
            else ctx.lineTo(sp.x, sp.y);
        });
        ctx.closePath();
    };

    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.w, box.h);
    ctx.clip();
    ctx.lineJoin = 'round';

    // 道路
    roadQuads.forEach(rq => {
        pathPoly(rq.pts);
        ctx.fillStyle = '#DEDAD1';
        ctx.fill();
        ctx.strokeStyle = '#BDB7AC';
        ctx.lineWidth = 0.8;
        ctx.stroke();
        // 中心虛線
        const a = P(rq.center[0]);
        const b = P(rq.center[1]);
        ctx.save();
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.restore();
    });

    // 基地
    pathPoly(site);
    ctx.fillStyle = '#FBFAF7';
    ctx.fill();
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // 建築陰影（離屏合成，避免重疊加深）
    const shadowCanvas = document.createElement('canvas');
    const dpr = ctx.getTransform ? ctx.getTransform().a || 1 : 1;
    shadowCanvas.width = Math.ceil(box.w * dpr);
    shadowCanvas.height = Math.ceil(box.h * dpr);
    const sctx = shadowCanvas.getContext('2d');
    sctx.scale(dpr, dpr);
    sctx.translate(-box.x, -box.y);
    sctx.fillStyle = '#000';
    const SH = { x: 0.5, y: 0.34 }; // 每公尺高度之陰影位移（平面座標，光源左後上方）
    floors.forEach(f => {
        const hTop = f.z + f.h;
        const shifted = f.points.map(p => ({ x: p.x + SH.x * hTop, y: p.y + SH.y * hTop }));
        const fill = (pts) => {
            sctx.beginPath();
            pts.forEach((p, i) => {
                const sp = P(p);
                if (i === 0) sctx.moveTo(sp.x, sp.y);
                else sctx.lineTo(sp.x, sp.y);
            });
            sctx.closePath();
            sctx.fill();
        };
        fill(f.points);
        fill(shifted);
        f.points.forEach((p, i) => {
            const q = f.points[(i + 1) % f.points.length];
            fill([p, q, shifted[(i + 1) % shifted.length], shifted[i]]);
        });
    });
    ctx.save();
    ctx.globalAlpha = 0.13;
    ctx.drawImage(shadowCanvas, box.x, box.y, box.w, box.h);
    ctx.restore();

    // 量體：由下往上逐層繪製，牆面由遠至近
    const lightOf = (n) => {
        const r = rot(n);
        // 左側面亮、右側面暗
        const t = Math.max(0, Math.min(1, 0.5 + r.X * 0.55));
        return lerpColor('#F4F2ED', '#CBC6BC', t);
    };
    floors.forEach((f, fi) => {
        const fa = signedArea(f.points);
        const walls = [];
        f.points.forEach((p, i) => {
            const q = f.points[(i + 1) % f.points.length];
            const n = outwardNormal(p, q, fa);
            if (rot(n).Y <= 0.001) return; // 背向觀者之牆面不畫
            walls.push({ p, q, n, depth: (rot(p).Y + rot(q).Y) / 2 });
        });
        walls.sort((a, b) => a.depth - b.depth);
        walls.forEach(w => {
            const a = P(w.p, f.z);
            const b = P(w.q, f.z);
            const c = P(w.q, f.z + f.h);
            const d = P(w.p, f.z + f.h);
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.lineTo(c.x, c.y);
            ctx.lineTo(d.x, d.y);
            ctx.closePath();
            ctx.fillStyle = lightOf(w.n);
            ctx.fill();
            ctx.strokeStyle = 'rgba(26,25,23,0.55)';
            ctx.lineWidth = 0.8;
            ctx.stroke();
        });
        // 樓板頂面
        pathPoly(f.points, f.z + f.h);
        ctx.fillStyle = C.white;
        ctx.fill();
        ctx.strokeStyle = fi === floors.length - 1 ? C.ink : 'rgba(26,25,23,0.55)';
        ctx.lineWidth = fi === floors.length - 1 ? 1.2 : 0.8;
        ctx.stroke();
    });

    // 屋突（樓梯間 / 水塔）小量體
    if (top && roofH > 0) {
        const c = centroidOf(top.points);
        const xs = top.points.map(p => p.x);
        const ys = top.points.map(p => p.y);
        const rw = Math.max(2.2, (Math.max(...xs) - Math.min(...xs)) * 0.26);
        const rd = Math.max(2.2, (Math.max(...ys) - Math.min(...ys)) * 0.3);
        const rp = [
            { x: c.x - rw / 2, y: c.y - rd / 2 }, { x: c.x + rw / 2, y: c.y - rd / 2 },
            { x: c.x + rw / 2, y: c.y + rd / 2 }, { x: c.x - rw / 2, y: c.y + rd / 2 }
        ];
        const z0 = top.z + top.h;
        const ra = signedArea(rp);
        rp.forEach((p, i) => {
            const q = rp[(i + 1) % rp.length];
            const n = outwardNormal(p, q, ra);
            if (rot(n).Y <= 0.001) return;
            const a = P(p, z0); const b = P(q, z0); const cc = P(q, z0 + roofH); const d = P(p, z0 + roofH);
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(cc.x, cc.y); ctx.lineTo(d.x, d.y); ctx.closePath();
            ctx.fillStyle = lightOf(n); ctx.fill();
            ctx.strokeStyle = 'rgba(26,25,23,0.55)'; ctx.lineWidth = 0.8; ctx.stroke();
        });
        pathPoly(rp, z0 + roofH);
        ctx.fillStyle = C.white; ctx.fill(); ctx.strokeStyle = C.ink; ctx.lineWidth = 1; ctx.stroke();
    }

    // 景觀樹（模型店風格白色樹冠）
    trees.forEach(t => {
        const g = P(t, 0);
        const crown = P(t, 4.2);
        const r = Math.max(5, 1.5 * s);
        ctx.strokeStyle = C.ink2; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(g.x, g.y); ctx.lineTo(crown.x, crown.y); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(g.x + r * 0.5, g.y + r * 0.15, r * 0.9, r * 0.38, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(26,25,23,0.10)'; ctx.fill();
        ctx.beginPath(); ctx.arc(crown.x, crown.y - r * 0.4, r, 0, Math.PI * 2);
        ctx.fillStyle = C.white; ctx.fill(); ctx.strokeStyle = C.ink2; ctx.lineWidth = 0.9; ctx.stroke();
    });

    // 道路標籤
    if (opts.labels !== false) {
        roadQuads.forEach(rq => {
            const at = P(rq.labelAt);
            ctx.font = font(600, 11);
            const tw = ctx.measureText(rq.label).width;
            ctx.fillStyle = 'rgba(255,255,255,0.92)';
            ctx.fillRect(at.x - tw / 2 - 7, at.y - 9, tw + 14, 18);
            ctx.fillStyle = C.ink2;
            ctx.textAlign = 'center';
            ctx.fillText(rq.label, at.x, at.y + 4);
            ctx.textAlign = 'left';
        });

        // 高度標註：取量體最左緣
        if (top) {
            let leftPt = null;
            floors.forEach(f => f.points.forEach(p => {
                const sp = P(p, 0);
                if (!leftPt || sp.x < leftPt.x) leftPt = { ...sp, p };
            }));
            if (leftPt) {
                const totalTop = top.z + top.h + (roofH || 0); // 含屋突之總高，與報告文字口徑一致
                const gx = leftPt.x - 16;
                const g0 = P(leftPt.p, 0).y;
                const g1 = P(leftPt.p, totalTop).y;
                ctx.strokeStyle = C.accent; ctx.lineWidth = 1;
                ctx.beginPath(); ctx.moveTo(gx, g0); ctx.lineTo(gx, g1); ctx.stroke();
                [g0, g1].forEach(yy => { ctx.beginPath(); ctx.moveTo(gx - 4, yy + 4); ctx.lineTo(gx + 4, yy - 4); ctx.stroke(); });
                ctx.save();
                ctx.translate(gx - 7, (g0 + g1) / 2);
                ctx.rotate(-Math.PI / 2);
                ctx.fillStyle = C.accent; ctx.font = font(700, 11); ctx.textAlign = 'center';
                ctx.fillText(`${formatNum(totalTop, 1)} m`, 0, 0);
                ctx.restore();
            }
        }
    }

    ctx.restore();

    // 指北針
    if (opts.north !== false) {
        const cx = box.x + box.w - 34;
        const cy = box.y + 34;
        const a = ((geom.northAngle || 0) * Math.PI) / 180;
        const nv = proj({ x: Math.sin(a), y: -Math.cos(a) });
        const len = Math.hypot(nv.x, nv.y) || 1;
        const dx = nv.x / len; const dy = nv.y / len;
        ctx.strokeStyle = C.ink2; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.arc(cx, cy, 13, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = C.ink;
        ctx.beginPath();
        ctx.moveTo(cx + dx * 11, cy + dy * 11);
        ctx.lineTo(cx - dy * 4 - dx * 5, cy + dx * 4 - dy * 5);
        ctx.lineTo(cx + dy * 4 - dx * 5, cy - dx * 4 - dy * 5);
        ctx.closePath(); ctx.fill();
        ctx.font = font(700, 10); ctx.textAlign = 'center';
        ctx.fillText('N', cx + dx * 22, cy + dy * 22 + 3.5);
        ctx.textAlign = 'left';
    }
}

// ─────────────────────────────────────────────
// 正立面示意
// ─────────────────────────────────────────────
export function drawElevation(ctx, geom, box) {
    const { site, floors, roads, roofH } = geom;
    const primary = roads.find(r => r.type === 'primary') || roads[0];
    let u = { x: 1, y: 0 };
    if (primary) {
        const ei = primary.edges[0];
        const p = site[ei];
        const q = site[(ei + 1) % site.length];
        const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
        // 由觀者（站在道路上面向基地）看過去，左→右
        const sa = signedArea(site);
        u = sa >= 0
            ? { x: (p.x - q.x) / len, y: (p.y - q.y) / len }
            : { x: (q.x - p.x) / len, y: (q.y - p.y) / len };
    }
    const dot = (p) => p.x * u.x + p.y * u.y;
    const siteMin = Math.min(...site.map(dot));
    const siteMax = Math.max(...site.map(dot));
    const spans = floors.map(f => ({ ...f, a: Math.min(...f.points.map(dot)), b: Math.max(...f.points.map(dot)) }));
    const top = spans[spans.length - 1];
    const totalH = (top ? top.z + top.h : 10) + roofH;

    const humanW = 3.2;
    const worldW = (siteMax - siteMin) + humanW * 2 + 4;
    const worldH = totalH + 2;
    const padL = 38; const padR = 64; const padB = 30; const padT = 14;
    const s = Math.min((box.w - padL - padR) / worldW, (box.h - padT - padB) / worldH);
    const groundY = box.y + box.h - padB;
    const x0 = box.x + padL + (box.w - padL - padR - worldW * s) / 2 + humanW * s + 2 * s;
    const X = (v) => x0 + (v - siteMin) * s;
    const Y = (z) => groundY - z * s;

    ctx.save();
    ctx.lineJoin = 'miter';

    // 地坪線與基地範圍
    ctx.strokeStyle = C.ink; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(box.x + 8, groundY); ctx.lineTo(box.x + box.w - 8, groundY); ctx.stroke();
    ctx.strokeStyle = C.hair; ctx.lineWidth = 1;
    for (let gx = box.x + 12; gx < box.x + box.w - 8; gx += 9) {
        ctx.beginPath(); ctx.moveTo(gx, groundY + 1); ctx.lineTo(gx - 6, groundY + 7); ctx.stroke();
    }
    ctx.fillStyle = C.faint; ctx.font = font(500, 10);
    [siteMin, siteMax].forEach(v => {
        ctx.strokeStyle = C.faint; ctx.lineWidth = 0.8;
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(X(v), groundY); ctx.lineTo(X(v), groundY - 12); ctx.stroke();
        ctx.setLineDash([]);
    });
    ctx.textAlign = 'center';
    ctx.fillText(`基地寬約 ${formatNum(siteMax - siteMin, 1)} m`, (X(siteMin) + X(siteMax)) / 2, groundY + 21);
    ctx.textAlign = 'left';

    // 各層立面
    spans.forEach((f, i) => {
        const xa = X(f.a); const xb = X(f.b);
        const ya = Y(f.z + f.h); const yb = Y(f.z);
        ctx.fillStyle = C.white;
        ctx.fillRect(xa, ya, xb - xa, yb - ya);
        // 開窗帶：每 1.8m 一格，一樓留入口
        const sill = f.h * (i === 0 ? 0.08 : 0.3);
        const head = f.h * 0.82;
        const bayW = 1.8 * s;
        const inset = 0.6 * s;
        const wx0 = xa + inset; const wx1 = xb - inset;
        ctx.fillStyle = '#E3DFD7';
        ctx.fillRect(wx0, Y(f.z + head), Math.max(0, wx1 - wx0), Math.max(0, (head - sill) * s));
        ctx.strokeStyle = 'rgba(26,25,23,0.35)'; ctx.lineWidth = 0.7;
        for (let mx = wx0 + bayW; mx < wx1 - 2; mx += bayW) {
            ctx.beginPath(); ctx.moveTo(mx, Y(f.z + head)); ctx.lineTo(mx, Y(f.z + sill)); ctx.stroke();
        }
        if (i === 0) {
            // 入口雨遮
            ctx.fillStyle = C.ink;
            ctx.fillRect(wx0 - 2, Y(f.z + head) - 3, Math.min(3.6 * s, wx1 - wx0) + 4, 3);
        }
        ctx.strokeStyle = C.ink; ctx.lineWidth = 1.2;
        ctx.strokeRect(xa, ya, xb - xa, yb - ya);
        // 樓層標籤
        ctx.fillStyle = C.faint; ctx.font = font(600, 9.5);
        ctx.textAlign = 'right';
        ctx.fillText(f.id ? String(f.id).split('-')[0] : `${i + 1}F`, xa - 6, (ya + yb) / 2 + 3);
        ctx.textAlign = 'left';
    });

    // 屋突
    if (top) {
        const w = Math.max(2.4, (top.b - top.a) * 0.28);
        const cxm = (top.a + top.b) / 2;
        const xa = X(cxm - w / 2); const xb = X(cxm + w / 2);
        const ya = Y(top.z + top.h + roofH); const yb = Y(top.z + top.h);
        ctx.fillStyle = '#F1EEE8'; ctx.fillRect(xa, ya, xb - xa, yb - ya);
        ctx.strokeStyle = C.ink; ctx.lineWidth = 1; ctx.strokeRect(xa, ya, xb - xa, yb - ya);
    }

    // 人尺度（1.7m）
    const hx = X(siteMin) - humanW * s * 0.6;
    const hs = 1.7 * s;
    ctx.strokeStyle = C.ink2; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(hx, groundY - hs + hs * 0.09, hs * 0.09, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(hx, groundY - hs + hs * 0.18); ctx.lineTo(hx, groundY - hs * 0.45);
    ctx.moveTo(hx, groundY - hs * 0.45); ctx.lineTo(hx - hs * 0.12, groundY);
    ctx.moveTo(hx, groundY - hs * 0.45); ctx.lineTo(hx + hs * 0.12, groundY);
    ctx.moveTo(hx - hs * 0.16, groundY - hs * 0.7); ctx.lineTo(hx + hs * 0.16, groundY - hs * 0.7);
    ctx.stroke();

    // 右側總高尺寸線
    if (top) {
        const dx = X(siteMax) + 22;
        const yTop = Y(top.z + top.h + roofH);
        const yStr = Y(top.z + top.h);
        ctx.strokeStyle = C.accent; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(dx, groundY); ctx.lineTo(dx, yTop); ctx.stroke();
        [groundY, yStr, yTop].forEach(yy => { ctx.beginPath(); ctx.moveTo(dx - 4, yy + 4); ctx.lineTo(dx + 4, yy - 4); ctx.stroke(); });
        ctx.fillStyle = C.accent; ctx.font = font(700, 11);
        ctx.fillText(`${formatNum(top.z + top.h, 1)} m`, dx + 8, (groundY + yStr) / 2 + 4);
        ctx.fillStyle = C.faint; ctx.font = font(500, 9.5);
        ctx.fillText(`屋突 ${formatNum(roofH, 1)}`, dx + 8, (yStr + yTop) / 2 + 3);
    }
    ctx.restore();
}

// ─────────────────────────────────────────────
// 日照小平面
// ─────────────────────────────────────────────
function drawSunMini(ctx, geom, box, season, hour) {
    const { site, floors } = geom;
    const sun = computeSunState(hour, season, geom.northAngle || 0);
    const fp = floors[0]?.points || site;
    const hTop = floors.reduce((m, f) => Math.max(m, f.z + f.h), 0);
    const xs = site.map(p => p.x); const ys = site.map(p => p.y);
    const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const maxLen = span * 0.9;
    let dx = sun.shadowDxPerM * hTop; let dy = sun.shadowDyPerM * hTop;
    const L = Math.hypot(dx, dy);
    if (L > maxLen) { dx *= maxLen / L; dy *= maxLen / L; }
    const c = centroidOf(site);
    const s = Math.min(box.w, box.h - 22) / (span * 2.1 || 1);
    const cx = box.x + box.w / 2; const cy = box.y + (box.h - 22) / 2;
    const T = (p) => ({ x: cx + (p.x - c.x) * s, y: cy + (p.y - c.y) * s });
    const poly = (pts) => { ctx.beginPath(); pts.forEach((p, i) => { const t = T(p); if (i === 0) ctx.moveTo(t.x, t.y); else ctx.lineTo(t.x, t.y); }); ctx.closePath(); };

    ctx.save();
    ctx.beginPath(); ctx.rect(box.x, box.y, box.w, box.h - 22); ctx.clip();
    poly(site); ctx.fillStyle = '#FBFAF7'; ctx.fill(); ctx.strokeStyle = C.faint; ctx.lineWidth = 0.8; ctx.stroke();
    // 陰影（合併：同色不透明繪製於離屏後半透明貼回）
    const off = document.createElement('canvas');
    const dpr = ctx.getTransform ? ctx.getTransform().a || 1 : 1;
    off.width = Math.ceil(box.w * dpr); off.height = Math.ceil(box.h * dpr);
    const o = off.getContext('2d'); o.scale(dpr, dpr); o.translate(-box.x, -box.y); o.fillStyle = '#000';
    const shifted = fp.map(p => ({ x: p.x + dx, y: p.y + dy }));
    const fillO = (pts) => { o.beginPath(); pts.forEach((p, i) => { const t = T(p); if (i === 0) o.moveTo(t.x, t.y); else o.lineTo(t.x, t.y); }); o.closePath(); o.fill(); };
    if (!sun.isNight) {
        fillO(shifted);
        fp.forEach((p, i) => fillO([p, fp[(i + 1) % fp.length], shifted[(i + 1) % fp.length], shifted[i]]));
    }
    ctx.globalAlpha = 0.2; ctx.drawImage(off, box.x, box.y, box.w, box.h); ctx.globalAlpha = 1;
    poly(fp); ctx.fillStyle = C.white; ctx.fill(); ctx.strokeStyle = C.ink; ctx.lineWidth = 1.1; ctx.stroke();
    // 太陽方位
    const sx = cx + sun.horizX * (Math.min(box.w, box.h) * 0.4);
    const sy = cy + sun.horizY * (Math.min(box.w, box.h) * 0.4);
    ctx.beginPath(); ctx.arc(sx, sy, 3.5, 0, Math.PI * 2); ctx.fillStyle = C.accent; ctx.fill();
    ctx.restore();

    ctx.fillStyle = C.ink2; ctx.font = font(600, 11);
    ctx.fillText(`${season === 'winter' ? '冬至' : '夏至'}  ${String(hour).padStart(2, '0')}:00`, box.x, box.y + box.h - 5);
}

// ─────────────────────────────────────────────
// 文字工具
// ─────────────────────────────────────────────
const tokenize = (text) => String(text || '').match(/[A-Za-z0-9.,%:/+＋\-–]+|\s+|./gu) || [];
function wrapText(ctx, text, maxW) {
    const lines = [];
    let line = '';
    tokenize(text).forEach(tok => {
        const test = line + tok;
        if (ctx.measureText(test).width > maxW && line) {
            lines.push(line.trimEnd());
            line = tok.trimStart();
        } else {
            line = test;
        }
    });
    if (line) lines.push(line.trimEnd());
    return lines;
}
function drawParagraph(ctx, text, x, y, maxW, lineH) {
    const lines = wrapText(ctx, text, maxW);
    lines.forEach((l, i) => ctx.fillText(l, x, y + i * lineH));
    return lines.length * lineH;
}
const spaced = (ctx, text, x, y, spacing = 2) => {
    let cx = x;
    for (const ch of text) {
        ctx.fillText(ch, cx, y);
        cx += ctx.measureText(ch).width + spacing;
    }
    return cx - x;
};

const loadImg = (src) => new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
});

/**
 * 單獨輸出等角白模 / 立面圖（給 A4 PDF 與彈窗預覽使用）
 */
export function renderDrawingDataUrl(kind, geom, w, h, scale = 2) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    ctx.fillStyle = kind === 'axo' ? C.paperDeep : C.white;
    ctx.fillRect(0, 0, w, h);
    if (kind === 'axo') drawAxonometric(ctx, geom, { x: 0, y: 0, w, h });
    else drawElevation(ctx, geom, { x: 0, y: 0, w, h });
    return canvas.toDataURL('image/png');
}

/**
 * 日照 3×2 對照格（A4 PDF 使用）
 */
export function renderSunGridDataUrl(geom, w = 640, h = 330, scale = 2) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    ctx.fillStyle = C.white;
    ctx.fillRect(0, 0, w, h);
    const gap = 14;
    const cw = (w - gap * 2) / 3;
    const ch = (h - gap) / 2;
    ['winter', 'summer'].forEach((season, r) => {
        [9, 12, 15].forEach((hr, c) => {
            const bx = c * (cw + gap);
            const by = r * (ch + gap);
            ctx.fillStyle = C.paperDeep; ctx.fillRect(bx, by, cw, ch - 22);
            drawSunMini(ctx, geom, { x: bx, y: by, w: cw, h: ch }, season, hr);
        });
    });
    return canvas.toDataURL('image/png');
}

/**
 * LINE 長圖（750 邏輯寬，2x 高解析輸出），內容高度自動裁切
 */
export async function renderReportImage(model, geom, { includeSun = false, scale = 2 } = {}) {
    const W = 750;
    const M = 56;
    const CW = W - M * 2;
    const H_MAX = 4200;
    const canvas = document.createElement('canvas');
    canvas.width = W * scale;
    canvas.height = H_MAX * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    ctx.textBaseline = 'alphabetic';

    ctx.fillStyle = C.paper;
    ctx.fillRect(0, 0, W, H_MAX);

    const hair = (y, x1 = M, x2 = W - M, color = C.hair, lw = 1) => {
        ctx.strokeStyle = color; ctx.lineWidth = lw;
        ctx.beginPath(); ctx.moveTo(x1, y + 0.5); ctx.lineTo(x2, y + 0.5); ctx.stroke();
    };
    // 編輯式三層章節標題：編號（01）／中文主標（起點）／英文副標（ORIGIN）
    const section = (y, no, title, en, sub) => {
        ctx.fillStyle = C.accent; ctx.font = font(700, 11.5);
        spaced(ctx, no, M, y, 2);
        ctx.fillStyle = C.ink; ctx.font = font(800, 26, SERIF);
        ctx.fillText(title, M, y + 32);
        ctx.fillStyle = C.faint; ctx.font = font(600, 10);
        spaced(ctx, en, M, y + 51, 2.5);
        if (sub) {
            ctx.fillStyle = C.muted; ctx.font = font(500, 12); ctx.textAlign = 'right';
            ctx.fillText(sub, W - M, y + 51); ctx.textAlign = 'left';
        }
        hair(y + 64, M, W - M, C.ink, 1);
        return y + 92;
    };

    // ── 頁首 ──
    let y = 50;
    const logo = await loadImg(model.designer.logoDataUrl);
    if (logo) {
        const r = Math.min(120 / logo.width, 30 / logo.height, 1);
        ctx.drawImage(logo, M, y - 22, logo.width * r, logo.height * r);
    } else {
        ctx.fillStyle = C.ink; ctx.font = font(900, 22);
        ctx.fillText('YRA.', M, y);
    }
    ctx.fillStyle = C.muted; ctx.font = font(600, 10.5); ctx.textAlign = 'right';
    ctx.save(); ctx.textAlign = 'left';
    const tagW = (() => { ctx.font = font(600, 10.5); let w = 0; for (const ch of 'PRE-DESIGN FEASIBILITY') w += ctx.measureText(ch).width + 2; return w; })();
    spaced(ctx, 'PRE-DESIGN FEASIBILITY', W - M - tagW, y - 12, 2);
    ctx.restore();
    ctx.fillStyle = C.ink2; ctx.font = font(500, 12); ctx.textAlign = 'right';
    ctx.fillText(model.dateText, W - M, y + 5);
    ctx.textAlign = 'left';
    hair(y + 22);

    // ── 案名區 ──
    y += 70;
    ctx.fillStyle = C.accent; ctx.font = font(700, 11);
    spaced(ctx, '自地自建 · 基地快速評估', M, y, 2);
    y += 46;
    ctx.fillStyle = C.ink; ctx.font = font(800, 40, SERIF);
    ctx.fillText(model.projectName, M, y);
    y += 30;
    ctx.fillStyle = C.muted; ctx.font = font(500, 13.5);
    ctx.fillText([model.location, model.zoneType, model.roadText, `基地 ${formatNum(model.basePing, 2)} 坪（${formatNum(model.baseM2, 1)} ㎡）`].join('  ／  '), M, y);

    // ── 主視覺：等角白模 ──
    y += 26;
    const heroH = 430;
    ctx.fillStyle = C.paperDeep;
    ctx.fillRect(M, y, CW, heroH);
    drawAxonometric(ctx, geom, { x: M, y, w: CW, h: heroH }, { pad: 46 });
    ctx.fillStyle = C.muted; ctx.font = font(700, 10);
    spaced(ctx, 'MASSING STUDY', M + 18, y + 26, 2);
    ctx.fillStyle = C.ink; ctx.font = font(700, 13);
    ctx.fillText(`地上 ${model.floorsAbove} 層${model.floorsBelow > 0 ? ` ＋ 地下 ${model.floorsBelow} 層` : ''} · 總高約 ${formatNum(model.buildingH, 1)} m（含屋突）`, M + 18, y + heroH - 20);
    y += heroH + 18;
    ctx.fillStyle = C.faint; ctx.font = font(500, 11);
    ctx.fillText('白模為依目前法規參數推估之可建量體，非最終建築造型。', M, y);

    // ── 01 起點 ORIGIN ──
    y += 48;
    y = section(y, '01', '起點', 'ORIGIN', '概估區間');
    const cellH = 122;
    const colW = CW / 2;
    model.answers.forEach((a, i) => {
        const col = i % 2; const row = Math.floor(i / 2);
        const x = M + col * colW + (col === 1 ? 26 : 0);
        const cy = y + row * cellH;
        ctx.fillStyle = C.muted; ctx.font = font(600, 13);
        ctx.fillText(a.question, x, cy + 22);
        ctx.fillStyle = a.accent ? C.accent : C.ink; ctx.font = font(800, a.value.length > 9 ? 32 : 38);
        ctx.fillText(a.value, x, cy + 70);
        const vw = ctx.measureText(a.value).width;
        ctx.fillStyle = a.accent ? C.accent : C.ink2; ctx.font = font(700, 15);
        ctx.fillText(a.unit, x + vw + 6, cy + 70);
        ctx.fillStyle = C.muted; ctx.font = font(500, 12);
        ctx.fillText(a.note, x, cy + 96);
    });
    ctx.strokeStyle = C.hair; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(M + colW + 0.5, y); ctx.lineTo(M + colW + 0.5, y + cellH * 2 - 14); ctx.stroke();
    hair(y + cellH - 8);
    y += cellH * 2 + 12;

    // ── 02 關鍵 KEY ISSUE ──
    y += 32;
    y = section(y, '02', '關鍵', 'KEY ISSUE', null);
    {
        const k = model.keyRisk;
        const pad = 24;
        const innerW = CW - pad * 2 - 4;
        // 先量測高度
        ctx.font = font(500, 14);
        const bodyLines = wrapText(ctx, k.body, innerW);
        ctx.font = font(600, 13.5);
        const actLines = wrapText(ctx, k.action, innerW - 70);
        const blockH = pad + 22 + 34 + bodyLines.length * 24 + 16 + actLines.length * 22 + pad - 4;
        ctx.fillStyle = C.accentSoft; ctx.fillRect(M, y, CW, blockH);
        ctx.fillStyle = C.accent; ctx.fillRect(M, y, 4, blockH);
        let by = y + pad + 10;
        ctx.fillStyle = C.accent; ctx.font = font(700, 11);
        spaced(ctx, '優先確認', M + pad + 4, by, 2);
        by += 32;
        ctx.fillStyle = C.ink; ctx.font = font(800, 21);
        ctx.fillText(k.title, M + pad + 4, by);
        by += 30;
        ctx.fillStyle = C.ink2; ctx.font = font(500, 14);
        bodyLines.forEach((l, i) => ctx.fillText(l, M + pad + 4, by + i * 24));
        by += bodyLines.length * 24 + 12;
        ctx.fillStyle = C.accent; ctx.font = font(700, 13.5);
        ctx.fillText('建議做法 →', M + pad + 4, by);
        ctx.fillStyle = C.ink; ctx.font = font(600, 13.5);
        actLines.forEach((l, i) => ctx.fillText(l, M + pad + 4 + 76, by + i * 22));
        y += blockH;
    }
    if (model.otherRisks.length > 0) {
        y += 26;
        ctx.fillStyle = C.muted; ctx.font = font(700, 12);
        ctx.fillText('其他也要留意', M, y);
        y += 8;
        model.otherRisks.forEach(r => {
            y += 24;
            ctx.fillStyle = C.accent; ctx.fillRect(M, y - 5, 6, 1.5);
            ctx.fillStyle = C.ink; ctx.font = font(700, 13.5);
            ctx.fillText(r.title, M + 16, y);
            ctx.fillStyle = C.muted; ctx.font = font(500, 12.5);
            y += 20;
            y += drawParagraph(ctx, r.action, M + 16, y, CW - 16, 19) - 19;
        });
    }

    // ── 03 藍圖 BLUEPRINT（正立面示意＋選用日照陰影） ──
    y += 52;
    y = section(y, '03', '藍圖', 'BLUEPRINT', '臨路正立面示意');
    const elevH = 280;
    ctx.fillStyle = C.white;
    ctx.fillRect(M, y, CW, elevH);
    drawElevation(ctx, geom, { x: M + 10, y: y + 6, w: CW - 20, h: elevH - 12 });
    y += elevH + 22;
    const apW = CW / 3;
    ['量體', '臨路', '屋頂'].forEach((lab, i) => {
        const x = M + i * apW;
        ctx.fillStyle = C.faint; ctx.font = font(700, 11);
        ctx.fillText(lab, x, y);
        ctx.fillStyle = C.ink2; ctx.font = font(500, 12.5);
        drawParagraph(ctx, model.appearance[i] || '', x, y + 20, apW - 18, 19);
    });
    y += 64;

    if (includeSun) {
        y += 12;
        hair(y);
        y += 28;
        ctx.fillStyle = C.ink; ctx.font = font(700, 14);
        ctx.fillText('日照與陰影對照', M, y);
        ctx.fillStyle = C.faint; ctx.font = font(500, 11.5); ctx.textAlign = 'right';
        ctx.fillText(`冬至 / 夏至 · 北向 ${formatNum(geom.northAngle || 0, 0)}°`, W - M, y);
        ctx.textAlign = 'left';
        y += 18;
        const gap = 14;
        const cw = (CW - gap * 2) / 3;
        const ch = 150;
        ['winter', 'summer'].forEach((season, r) => {
            [9, 12, 15].forEach((hr, c) => {
                const bx = M + c * (cw + gap);
                const by = y + r * (ch + gap);
                ctx.fillStyle = C.paperDeep; ctx.fillRect(bx, by, cw, ch - 22);
                drawSunMini(ctx, geom, { x: bx, y: by, w: cw, h: ch }, season, hr);
            });
        });
        y += ch * 2 + gap + 10;
        ctx.fillStyle = C.faint; ctx.font = font(500, 11);
        ctx.fillText('冬至影子最長，可據此判斷鄰房遮蔭與自家前院日照。', M, y);
        y += 10;
    }

    // ── 04 法規 REGULATIONS ──
    y += 38;
    y = section(y, '04', '法規', 'REGULATIONS', '依目前參數試算');
    model.regulations.forEach((r, i) => {
        const rowTop = y;
        ctx.fillStyle = C.ink; ctx.font = font(700, 15);
        ctx.fillText(r.title, M, rowTop + 22);
        ctx.fillStyle = C.accent; ctx.font = font(700, 13);
        ctx.fillText(r.figure, M, rowTop + 42);
        ctx.fillStyle = C.ink2; ctx.font = font(500, 13);
        const textH = drawParagraph(ctx, r.plain, M + 128, rowTop + 22, CW - 128 - 86, 21);
        // 狀態標籤
        ctx.font = font(700, 11.5);
        const tw = ctx.measureText(r.statusText).width + 18;
        const tx = W - M - tw; const ty = rowTop + 9;
        if (r.status === 'warn') { ctx.fillStyle = C.accent; ctx.fillRect(tx, ty, tw, 22); ctx.fillStyle = C.white; }
        else if (r.status === 'ok') { ctx.strokeStyle = C.ink; ctx.lineWidth = 1; ctx.strokeRect(tx + 0.5, ty + 0.5, tw - 1, 21); ctx.fillStyle = C.ink; }
        else { ctx.strokeStyle = C.hair; ctx.lineWidth = 1; ctx.strokeRect(tx + 0.5, ty + 0.5, tw - 1, 21); ctx.fillStyle = C.muted; }
        ctx.textAlign = 'center'; ctx.fillText(r.statusText, tx + tw / 2, ty + 15); ctx.textAlign = 'left';
        y += Math.max(58, textH + 26);
        if (i < model.regulations.length - 1) hair(y - 6);
    });

    // ── 05 預算 BUDGET ──
    y += 46;
    y = section(y, '05', '預算', 'BUDGET', `每坪 ${model.budget.priceLow}–${model.budget.priceHigh} 萬試算`);
    ctx.fillStyle = C.muted; ctx.font = font(600, 13);
    ctx.fillText('含設計與規費，建議總共準備', M, y + 6);
    ctx.fillStyle = C.ink; ctx.font = font(800, 36);
    ctx.fillText(model.budget.allInRange, M, y + 50);
    const bw0 = ctx.measureText(model.budget.allInRange).width;
    ctx.font = font(700, 16); ctx.fillText('萬', M + bw0 + 6, y + 50);
    y += 72;
    const total = model.budget.parts.reduce((s0, p) => s0 + p.value, 0) || 1;
    let bx = M;
    model.budget.parts.forEach(p => {
        const w = (p.value / total) * CW;
        ctx.fillStyle = p.color; ctx.fillRect(bx, y, Math.max(1, w - 2), 10);
        bx += w;
    });
    y += 32;
    const legW = CW / model.budget.parts.length;
    model.budget.parts.forEach((p, i) => {
        const x = M + i * legW;
        ctx.fillStyle = p.color; ctx.fillRect(x, y - 9, 8, 8);
        ctx.fillStyle = C.muted; ctx.font = font(600, 11.5);
        ctx.fillText(p.label, x + 14, y);
        ctx.fillStyle = C.ink; ctx.font = font(700, 15);
        ctx.fillText(`約 ${formatNum(Math.round(p.value / 10) * 10, 0)} 萬`, x + 14, y + 22);
    });
    y += 46;
    ctx.fillStyle = C.faint; ctx.font = font(500, 11);
    ctx.fillText('不含土地、室內裝修、家具家電與貸款利息。', M, y);

    // ── 06 下一步 NEXT STEP ──
    y += 46;
    y = section(y, '06', '下一步', 'NEXT STEP', '從初步評估走向實際執行');
    const stW = CW / 3;
    model.nextSteps.forEach((st, i) => {
        const x = M + i * stW;
        ctx.fillStyle = C.accent; ctx.font = font(700, 30, SERIF);
        ctx.fillText(String(i + 1).padStart(2, '0'), x, y + 22);
        ctx.fillStyle = C.ink; ctx.font = font(700, 15);
        ctx.fillText(st.title, x, y + 52);
        ctx.fillStyle = C.muted; ctx.font = font(500, 12);
        drawParagraph(ctx, st.desc, x, y + 74, stW - 20, 18);
    });
    y += 120;

    // ── 頁尾：事務所資訊 ──
    const footTop = y + 10;
    const footPad = 40;
    ctx.font = font(500, 11);
    const discl = '本報告為自地自建前期概估，非正式法規審查。實際可建面積、退縮與造價，以建築師正式套繪、當地土地使用管制與營造廠報價為準。';
    const disclLines = wrapText(ctx, discl, CW);
    const footH = footPad + 26 + 24 + 26 + disclLines.length * 18 + footPad - 8;
    ctx.fillStyle = C.ink; ctx.fillRect(0, footTop, W, footH);
    let fy = footTop + footPad + 6;
    ctx.fillStyle = C.white; ctx.font = font(800, 19);
    ctx.fillText(model.designer.firm, M, fy);
    ctx.fillStyle = C.accent; ctx.font = font(900, 15); ctx.textAlign = 'right';
    ctx.fillText('YRA.', W - M, fy); ctx.textAlign = 'left';
    fy += 26;
    ctx.fillStyle = '#C9C3B9'; ctx.font = font(500, 13);
    const contact = [model.designer.name ? `建築師／設計師 ${model.designer.name}` : '', model.designer.contact].filter(Boolean).join(' · ') || '歡迎預約基地現場勘查與正式法規檢討';
    ctx.fillText(contact, M, fy);
    fy += 22;
    hair(fy, M, W - M, 'rgba(255,255,255,0.14)');
    fy += 24;
    ctx.fillStyle = '#8F897F'; ctx.font = font(500, 11);
    disclLines.forEach((l, i) => ctx.fillText(l, M, fy + i * 18));
    const finalH = Math.min(H_MAX, Math.ceil(footTop + footH));

    // 依內容高度裁切
    const out = document.createElement('canvas');
    out.width = W * scale;
    out.height = finalH * scale;
    out.getContext('2d').drawImage(canvas, 0, 0, W * scale, finalH * scale, 0, 0, W * scale, finalH * scale);
    return out.toDataURL('image/png');
}

