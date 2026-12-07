import { calculatePolygonArea, normalizeWithCurves } from './polygon';

/**
 * 依據目前基地面積產生常見形狀多邊形（方形、長方形、L 形），保持總面積與原基地一致
 */
export function buildPresetSiteShape(shapeType, targetAreaM2 = 328.4) {
    const area = Math.max(30, parseFloat(targetAreaM2) || 328.4);
    let rawPts = [];

    if (shapeType === 'square') {
        const s = Math.sqrt(area);
        rawPts = [
            { x: -s / 2, y: -s / 2 },
            { x: s / 2, y: -s / 2 },
            { x: s / 2, y: s / 2 },
            { x: -s / 2, y: s / 2 }
        ];
    } else if (shapeType === 'rect') {
        // 台灣常見透天街屋比例（面寬 : 縱深 = 1 : 1.5）
        const w = Math.sqrt(area / 1.5);
        const d = w * 1.5;
        rawPts = [
            { x: -w / 2, y: -d / 2 },
            { x: w / 2, y: -d / 2 },
            { x: w / 2, y: d / 2 },
            { x: -w / 2, y: d / 2 }
        ];
    } else if (shapeType === 'l-shape') {
        // 標準 6 角點 L 形基地（缺角在左後方，邊 #2 (2->3) 為完整平直的前方臨路邊 y = +h，確保基地絕不侵入道路）
        const s = Math.sqrt(area / 0.75);
        const h = s / 2;
        rawPts = [
            { x: 0, y: -h },
            { x: h, y: -h },
            { x: h, y: h },
            { x: -h, y: h },
            { x: -h, y: 0 },
            { x: 0, y: 0 }
        ];
    } else {
        return null;
    }

    const norm = normalizeWithCurves(rawPts, null);
    const pts = norm.points || rawPts;
    const xs = pts.map(p => p.x);
    const ys = pts.map(p => p.y);
    return {
        points: pts,
        curves: null,
        area: calculatePolygonArea(pts, null),
        width: Math.max(...xs) - Math.min(...xs),
        depth: Math.max(...ys) - Math.min(...ys)
    };
}

/**
 * 計算多邊形每條邊的長度（公尺）
 */
export function getPolygonEdgeLengths(points) {
    if (!Array.isArray(points) || points.length < 3) return [];
    return points.map((p, idx) => {
        const next = points[(idx + 1) % points.length];
        return {
            index: idx,
            label: `邊 #${idx + 1}–#${((idx + 1) % points.length) + 1}`,
            length: Number(Math.hypot(next.x - p.x, next.y - p.y).toFixed(2))
        };
    });
}

/**
 * 調整指定邊的長度（固定起點，沿該邊單位向量伸縮終點），並重新置中與計算面積
 */
export function resizePolygonEdge(points, edgeIndex, newLengthM) {
    if (!Array.isArray(points) || points.length < 3) return null;
    const targetLen = parseFloat(newLengthM);
    if (!Number.isFinite(targetLen) || targetLen < 2) return null;

    const n = points.length;
    const i1 = ((edgeIndex % n) + n) % n;
    const i2 = (i1 + 1) % n;
    const p1 = points[i1];
    const p2 = points[i2];
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const curLen = Math.hypot(dx, dy);
    if (curLen < 1e-4) return null;

    const ux = dx / curLen;
    const uy = dy / curLen;
    const nextPts = points.map((p, idx) =>
        idx === i2 ? { x: p1.x + ux * targetLen, y: p1.y + uy * targetLen } : { ...p }
    );
    const norm = normalizeWithCurves(nextPts, null);
    const pts = norm.points || nextPts;
    const xs = pts.map(p => p.x);
    const ys = pts.map(p => p.y);
    return {
        points: pts,
        curves: null,
        area: calculatePolygonArea(pts, null),
        width: Math.max(...xs) - Math.min(...xs),
        depth: Math.max(...ys) - Math.min(...ys)
    };
}
