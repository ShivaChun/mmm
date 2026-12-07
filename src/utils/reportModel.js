import { toPing, formatNum } from './geometry';
import { formatRange } from './summaryText';

/**
 * 業主版評估報告內容模型
 * ------------------------------------------------------------
 * 把專業計算結果（finalRes / massingSummary）翻譯成業主真正關心的四件事：
 *   1. 要花多少  2. 能蓋幾層  3. 外觀長怎樣  4. 要注意什麼法規
 * 並挑出「最需要注意的一件事」。PNG 長圖與 A4 PDF 共用同一份內容，避免兩邊說法不一致。
 * 注意：本檔只「讀取」既有計算結果，不改動任何計算邏輯。
 */
export function buildReportModel({ projectName, activeSite, inputs = {}, finalRes = {}, params = {}, massingSummary = {}, designer = {} }) {
    const baseM2 = finalRes.base || 0;
    const basePing = toPing(baseM2);
    const totalCfaPing = toPing(finalRes.totalCFA || 0);
    const floorsAbove = massingSummary?.visualFloorsAbove || finalRes.floorsAbove || 1;
    const floorsBelow = parseInt(inputs.floorsBelow || 0, 10) || 0;
    const roofH = finalRes.roofProtrusionHeight || (floorsAbove <= 5 ? 3.5 : 6);
    // 3D 量體總高只含結構樓層；對業主呈現時一律加上屋突，與法規高度口徑一致
    const structureH = massingSummary?.totalHeight || finalRes.structureHeight || 0;
    const buildingH = structureH > 0 ? structureH + roofH : (finalRes.buildingHeight || 0);
    const covLimit = parseFloat(inputs.coverageRatio) || 50;
    const farLimit = parseFloat(inputs.floorRatio) || 150;
    const footprintM2 = massingSummary?.actualFootprintM2 || finalRes.maxBuildingArea || 0;
    const actualCovPct = baseM2 > 0 ? (footprintM2 / baseM2) * 100 : covLimit;
    const usedVolM2 = massingSummary?.actualUsedVolumeM2 || finalRes.totalCFA || 0;

    const roads = inputs.roads || [];
    const mainRoad = roads.find(r => r.type === 'primary') || roads[0];
    const roadW = mainRoad ? parseFloat(mainRoad.width) || 0 : 0;
    const frontYard = parseFloat(inputs.frontYardDepth) || 0;
    const backYard = parseFloat(inputs.backYardDepth) || 0;
    const heightRatio = finalRes.heightRatio || ((roadW + frontYard) > 0 ? buildingH / (roadW + frontYard) : 0);
    const heightLimit15 = 1.5 * (roadW + frontYard);

    // ── 預算（以區間呈現，避免給業主錯誤的精準感） ──
    const pricePerPing = params.pricePerPing || 25;
    const priceLow = Math.max(10, Math.round(pricePerPing * 0.88));
    const priceHigh = Math.round(pricePerPing * 1.12);
    const budget = finalRes.estimatedBudget || 0;
    const budgetRound = budget >= 1000 ? 100 : 50;
    const budgetRange = formatRange(budget, 0.12, budgetRound);
    const abovePing = toPing(finalRes.totalCFA || 0);
    const belowPing = toPing(finalRes.totalBasementArea || 0);
    const aboveCost = abovePing * pricePerPing;
    const belowCost = belowPing * pricePerPing;
    const softCost = budget * 0.12; // 設計監造、規費、水電外線等建議預留（約 10–15%）
    const allInRange = formatRange(budget + softCost, 0.12, budgetRound);

    const avgFloorPing = floorsAbove > 0 ? toPing(usedVolM2) / Math.max(1, floorsAbove) : 0;
    const parkingStat = finalRes.statutoryParking || 0;

    // ── 四個答案 ──
    const answers = [
        {
            key: 'cost',
            question: '要花多少？',
            value: budgetRange,
            unit: '萬',
            note: `營建費，以每坪 ${priceLow}–${priceHigh} 萬估算`,
            accent: true
        },
        {
            key: 'floors',
            question: '能蓋幾層？',
            value: `${floorsAbove}`,
            unit: floorsBelow > 0 ? `層 ＋ B${floorsBelow}` : '層',
            note: `總高約 ${formatNum(buildingH, 1)} m（含屋突）`
        },
        {
            key: 'area',
            question: '室內有多大？',
            value: formatRange(totalCfaPing, 0.05, totalCfaPing >= 100 ? 5 : 2),
            unit: '坪',
            note: `平均每層約 ${formatNum(avgFloorPing, 0)} 坪`
        },
        {
            key: 'site',
            question: '一樓能蓋多大？',
            value: formatNum(toPing(footprintM2), 1),
            unit: '坪',
            note: `其餘 ${Math.max(0, Math.round(100 - actualCovPct))}% 留作庭院、停車`
        }
    ];

    // ── 最需要注意的一件事（依風險優先順序挑一個） ──
    const risks = [];
    if (!mainRoad || roadW <= 0) {
        risks.push({
            level: 'high',
            title: '尚未確認面前道路',
            body: '基地若沒有臨接已指定建築線的道路，原則上無法申請建照。這是所有評估的前提。',
            action: '先向地方政府申請「建築線指示（定）」，確認道路寬度與退縮。'
        });
    } else if (roadW < 4) {
        risks.push({
            level: 'high',
            title: `面前道路僅 ${roadW} m，可能需要退縮讓路`,
            body: '道路未達 4 m 時，多數縣市會要求自基地退縮補足路寬，可蓋面積與停車都會受影響。',
            action: '申請建築線指示，確認退縮深度後再定案量體。'
        });
    }
    if (heightRatio > 1.5) {
        risks.push({
            level: 'high',
            title: '道路寬度會限制建築高度',
            body: `目前規劃總高約 ${formatNum(buildingH, 1)} m，但依面前道路 ${roadW} m ＋ 前院 ${frontYard} m 估算，直上高度建議控制在 ${formatNum(heightLimit15, 1)} m 內，上層可能需要退縮。`,
            action: '加大前院退縮、或將頂樓做成退台，可兼顧樓層數與造型。'
        });
    }
    if (floorsBelow > 0) {
        risks.push({
            level: 'mid',
            title: '地下室是預算最大的變數',
            body: `B${floorsBelow} 開挖涉及擋土、抽水與鄰房保護，每坪成本常比地上高 30–60%，鄰房老舊時風險更高。`,
            action: '先做鄰房現況調查與地質鑽探，再決定是否開挖。'
        });
    }
    if (floorsAbove >= 6) {
        risks.push({
            level: 'mid',
            title: '6 層以上須設置昇降機',
            body: '依建築技術規則，六層以上建築物應設昇降機，梯廳與機坑會佔去部分樓地板與預算。',
            action: '配置時一併預留電梯位置，並納入預算。'
        });
    }
    if (buildingH > 24) {
        risks.push({
            level: 'mid',
            title: '高度超過 24 m，防火避難要求提高',
            body: '需檢討雙向避難、特別安全梯等規定，對小基地的平面效率影響明顯。',
            action: '請建築師先做逃生動線檢討，再確定層數。'
        });
    }
    if (basePing > 0 && basePing < 30) {
        risks.push({
            level: 'mid',
            title: '小基地要特別在意平面效率',
            body: '樓梯、廁所與管道間佔比偏高，實際好用的室內空間會比帳面數字少。',
            action: '優先評估家用電梯＋單一樓梯的配置，爭取可用空間。'
        });
    }
    risks.push({
        level: 'base',
        title: '先確認地籍與建築線，數字才會準',
        body: '本評估以目前輸入的基地形狀與法規參數估算。實際可建量體仍以地籍套繪、建築線指示與當地土管規定為準。',
        action: '備妥土地謄本與地籍圖，安排現場勘查。'
    });
    const keyRisk = risks[0];
    const otherRisks = risks.slice(1, 3);

    // ── 法規重點（白話版） ──
    const coverageOk = actualCovPct <= covLimit + 0.5;
    const farOk = usedVolM2 <= (finalRes.totalCFA || 0) + 1;
    const regulations = [
        {
            title: '建蔽率',
            figure: `${covLimit}%`,
            plain: `一樓最多可蓋約 ${formatNum(toPing(finalRes.maxBuildingArea || 0), 1)} 坪，其餘要留空地。`,
            status: coverageOk ? 'ok' : 'warn',
            statusText: coverageOk ? '符合' : '超過'
        },
        {
            title: '容積率',
            figure: `${farLimit}%`,
            plain: `決定總共能蓋多少樓地板，含梯廳陽台等免計後約 ${formatNum(totalCfaPing, 0)} 坪。`,
            status: farOk ? 'ok' : 'warn',
            statusText: farOk ? '符合' : '超過'
        },
        {
            title: '道路高度比',
            figure: heightRatio > 0 ? formatNum(heightRatio, 2) : '—',
            plain: `高度 ÷（路寬＋前院），住宅區一般以 1.5 為檢討基準。`,
            status: heightRatio <= 1.5 ? 'ok' : 'warn',
            statusText: heightRatio <= 1.5 ? '符合' : '需檢討'
        },
        {
            title: '前後院退縮',
            figure: `${frontYard} / ${backYard} m`,
            plain: '前院、後院的最小深度依當地都市計畫或土管規定，影響量體位置。',
            status: 'info',
            statusText: '依當地'
        },
        {
            title: '停車位',
            figure: parkingStat > 0 ? `${parkingStat} 席` : '免設',
            plain: parkingStat > 0 ? '依樓地板面積推估的法定車位數，可設於一樓或地下室。' : '依目前樓地板規模推估，法定停車可能免設，仍以當地規定為準。',
            status: 'info',
            statusText: '推估'
        },
        {
            title: '昇降機',
            figure: floorsAbove >= 6 ? '必設' : '建議預留',
            plain: floorsAbove >= 6 ? '六層以上法規要求設置。' : '五層以下非強制，但自住長輩友善建議預留家用電梯位置。',
            status: floorsAbove >= 6 ? 'warn' : 'info',
            statusText: floorsAbove >= 6 ? '必要' : '建議'
        }
    ];

    // ── 外觀描述 ──
    const appearance = [
        `地上 ${floorsAbove} 層${floorsBelow > 0 ? `、地下 ${floorsBelow} 層` : ''}，總高約 ${formatNum(buildingH, 1)} m`,
        `臨 ${roadW || '—'} m 道路，前院退縮 ${frontYard} m`,
        `屋頂突出物（樓梯間、水塔）約 ${formatNum(roofH, 1)} m`
    ];

    // ── 預算拆解 ──
    const budgetParts = [
        { label: '地上主體', value: aboveCost, color: '#1A1917' },
        ...(belowCost > 0 ? [{ label: '地下室', value: belowCost, color: '#6B655C' }] : []),
        { label: '設計・規費・外線（預留）', value: softCost, color: '#C85A32' }
    ];

    const nextSteps = [
        { title: '現場勘查', desc: '確認地籍、建築線、鄰房與周邊環境' },
        { title: '初步配置', desc: '依家庭需求排出平面與房間數' },
        { title: '概算報價', desc: '結構形式確定後，請營造廠估價' }
    ];

    return {
        projectName: projectName || inputs.projectName || activeSite?.name || '自地自建評估案',
        location: inputs.district || '未填寫行政區',
        zoneType: inputs.zoneType || '住宅區',
        roadText: mainRoad ? `面前道路 ${roadW} m` : '道路未設定',
        dateText: new Date().toLocaleDateString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit' }),
        basePing,
        baseM2,
        floorsAbove,
        floorsBelow,
        buildingH,
        roofH,
        answers,
        keyRisk,
        otherRisks,
        regulations,
        appearance,
        budget: { range: budgetRange, allInRange, parts: budgetParts, priceLow, priceHigh, total: budget + softCost },
        nextSteps,
        designer: {
            firm: designer?.firm || 'YRA 建築設計',
            name: designer?.name || '',
            contact: designer?.contact || '',
            logoDataUrl: designer?.logoDataUrl || ''
        }
    };
}
