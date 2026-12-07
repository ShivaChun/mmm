import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Calculator, Info } from 'lucide-react';
import { toPing, formatNum } from '../utils/geometry';
import { formatRange } from '../utils/summaryText';

/**
 * 可展開的「計算依據」手風琴元件（步驟二 A：數字可信度）
 * 清楚揭露：基地面積 × 容積率 + 獎勵/移轉 + 合法不計容/免計項目（並區分地上與地下造價口徑）
 */
export const CalculationBasisAccordion = ({
    inputs = {},
    finalRes = {},
    params = {},
    isDarkMode = false
}) => {
    const [expanded, setExpanded] = useState(false);

    const baseM2 = finalRes.base || 0;
    const basePing = toPing(baseM2);
    const farPct = parseFloat(inputs.floorRatio) || 150;
    const covPct = parseFloat(inputs.coverageRatio) || 50;

    const statutoryPing = toPing(finalRes.statutoryFA || 0);
    const incentiveM2 = (parseFloat(inputs.incentiveArea) || 0) + (parseFloat(inputs.transferArea) || 0);
    const incentivePing = toPing(incentiveM2);
    const exemptIndoorPing = toPing(finalRes.exemptIndoor || 0);
    const balconyPing = toPing(finalRes.balcony || 0);
    const roofPing = toPing(finalRes.roofProtrusion || 0);
    const totalNonCountablePing = exemptIndoorPing + balconyPing + roofPing;

    const aboveGroundPing = toPing(finalRes.totalCFA || 0);
    const basementPing = toPing(finalRes.totalBasementArea || 0);
    const totalConstructPing = aboveGroundPing + basementPing;

    const exemptRate = parseFloat(params.exemptRate ?? 10);
    const stairRate = parseFloat(params.stairRate ?? 5);
    const balconyRate = parseFloat(params.balconyRate ?? 10);
    const unitPrice = parseFloat(params.pricePerPing ?? 25);
    const priceLow = Math.max(10, Math.round(unitPrice * 0.88));
    const priceHigh = Math.round(unitPrice * 1.12);
    const budgetRange = formatRange(
        finalRes.estimatedBudget || 0,
        0.12,
        (finalRes.estimatedBudget || 0) >= 1000 ? 100 : 50
    );

    const muted = isDarkMode ? 'text-[#9E988E]' : 'text-[#767168]';
    const subtleBorder = isDarkMode ? 'border-white/14' : 'border-[#DDD8CE]';
    const surfaceBg = isDarkMode ? 'bg-white/6' : 'bg-[#F4F2EE]';

    return (
        <div className={`rounded-2xl border ${subtleBorder} overflow-hidden`}>
            <button
                type="button"
                onClick={() => setExpanded(prev => !prev)}
                className={`w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-medium transition-colors ${surfaceBg}`}
                aria-expanded={expanded}
            >
                <span className="flex items-center gap-1.5">
                    <Calculator size={14} className="text-[#E85D2A] shrink-0" />
                    <span>計算依據與假設（為什麼是這個數字？）</span>
                </span>
                {expanded ? <ChevronUp size={15} className="shrink-0" /> : <ChevronDown size={15} className="shrink-0" />}
            </button>

            {expanded && (
                <div className="px-3.5 py-3 space-y-3 text-xs">
                    {/* 核心公式摘要 */}
                    <div className={`rounded-xl p-2.5 ${surfaceBg} leading-relaxed`}>
                        <div className="font-bold mb-1">概估公式</div>
                        <div className={muted}>
                            地上可建樓地板 ＝（基地面積 × 法定容積率）＋ 獎勵／移轉 ＋ 合法免計項目（機電、梯廳、陽台、屋突）
                        </div>
                        <div className={`mt-1 ${muted}`}>
                            法定計容 ＝ 總樓地板 − 不計容項目（實際可免計比例仍須依建照審查核定）
                        </div>
                    </div>

                    {/* 逐項拆解明細 */}
                    <div className="space-y-1.5 yra-num">
                        <div className="flex items-center justify-between gap-2">
                            <span className={muted}>基地面積 × 容積率 ({farPct}%)</span>
                            <span className="font-medium">
                                {formatNum(basePing, 1)} × {farPct}% ＝ <strong>{formatNum(statutoryPing, 1)} 坪</strong>
                            </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                            <span className={muted}>＋ 獎勵／移轉容積</span>
                            <span className="font-medium">
                                {incentivePing > 0 ? `+${formatNum(incentivePing, 1)} 坪` : '0 坪（未計入）'}
                            </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                            <span className={muted}>
                                ＋ 不計容／免計項目合計
                            </span>
                            <span className="font-medium">+{formatNum(totalNonCountablePing, 1)} 坪</span>
                        </div>

                        <div className={`pl-3 space-y-1 border-l-2 ${subtleBorder} ${muted}`}>
                            <div className="flex items-center justify-between gap-2">
                                <span>機電 ({exemptRate}%) ＋ 梯廳 ({stairRate}%)</span>
                                <span>{formatNum(exemptIndoorPing, 1)} 坪</span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                                <span>陽台免計 ({balconyRate}%)</span>
                                <span>{formatNum(balconyPing, 1)} 坪</span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                                <span>屋頂突出物（建築面積 × 1/8 × 2）</span>
                                <span>{formatNum(roofPing, 1)} 坪</span>
                            </div>
                        </div>

                        <div className={`pt-2 mt-1 border-t ${subtleBorder} flex items-center justify-between gap-2`}>
                            <span className="font-bold">地上概估總樓地板（基準值）</span>
                            <span className="font-bold">{formatNum(aboveGroundPing, 1)} 坪（區間 ±5%）</span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                            <span className={muted}>
                                地下室開挖（{parseInt(inputs.floorsBelow || 0, 10) > 0 ? `B${inputs.floorsBelow} · 開挖率 ${inputs.excavationRatio}%` : '無開挖'}）
                            </span>
                            <span className="font-medium">
                                {basementPing > 0 ? `+${formatNum(basementPing, 1)} 坪` : '0 坪'}
                            </span>
                        </div>

                        <div className={`pt-2 mt-1 border-t ${subtleBorder} flex items-center justify-between gap-2`}>
                            <span className="font-bold">總興建面積 × 單價 ({priceLow}–{priceHigh} 萬/坪)</span>
                            <span className="font-bold text-[#E85D2A]">
                                {formatNum(totalConstructPing, 1)} 坪 → {budgetRange} 萬
                            </span>
                        </div>
                    </div>

                    {/* 假設清單 */}
                    <div className={`rounded-xl p-2.5 border ${subtleBorder} space-y-1 leading-relaxed ${muted}`}>
                        <div className="font-bold text-[var(--text-primary)]">本案假設條件</div>
                        <div>• 法定建蔽率 {covPct}%（單層上限約 {formatNum(toPing(finalRes.maxBuildingArea || 0), 1)} 坪）、法定容積率 {farPct}%。</div>
                        <div>• 機電＋梯廳免計合計 {exemptRate + stairRate}%（依《建築技術規則》第 162 條上限 15% 基準估算）。</div>
                        <div>• 造價以總興建面積（含地下室）乘以每坪 {priceLow}–{priceHigh} 萬概估，不含室內裝修、家具與外管線。</div>
                        <div className="flex items-start gap-1.5 pt-1 text-[var(--text-primary)]">
                            <Info size={13} className="text-[#E85D2A] shrink-0 mt-0.5" />
                            <span>本數據皆為前期概估，非正式法規審查與建築師簽證結果。</span>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default CalculationBasisAccordion;
