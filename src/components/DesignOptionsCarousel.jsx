import React, { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { toPing, formatNum } from '../utils/geometry';
import { formatRange } from '../utils/summaryText';

/**
 * 設計可能性比較（保守 / 標準 / 極限三方案）
 * 採極簡建築事務所視覺：墨黑 + 暖紙灰 + 單一陶土橘，零刺眼數位藍
 * - compact=true（桌機左側窄欄）：精緻三段分頁切換，絕不截斷卡片
 * - compact=false（手機寬度）：橫向滑動比較卡片
 */
export const DesignOptionsCarousel = ({
    inputs = {},
    finalRes = {},
    params = {},
    isDarkMode = false,
    compact = false,
    onApplyOption
}) => {
    const [selectedId, setSelectedId] = useState('standard');
    const [appliedId, setAppliedId] = useState('standard');

    const options = useMemo(() => {
        const baseM2 = finalRes.base || 328.4;
        const covLimit = Math.max(20, parseFloat(inputs.coverageRatio) || 50);
        const farLimit = Math.max(50, parseFloat(inputs.floorRatio) || 150);
        const unitPrice = parseFloat(params.pricePerPing) || 25;

        const buildScenario = ({ id, title, tag, desc, covFactor, exemptTotalPct, balconyPct, roofFactor, floorsBelow, excRatio, bonusPct }) => {
            const maxBldg = baseM2 * ((covLimit * covFactor) / 100);
            const statFA = baseM2 * (farLimit / 100);
            const bonusM2 = statFA * (bonusPct / 100);
            const exemptM2 = statFA * (exemptTotalPct / 100);
            const balconyM2 = statFA * (balconyPct / 100);
            const roofM2 = maxBldg * 0.125 * roofFactor;
            const indoorM2 = statFA + bonusM2 + exemptM2;
            const cfaM2 = indoorM2 + balconyM2 + roofM2;
            const bsmtM2 = floorsBelow > 0 ? baseM2 * (excRatio / 100) * floorsBelow : 0;
            const floorsAbove = Math.max(1, Math.ceil(indoorM2 / Math.max(1, maxBldg)));
            const cfaPing = toPing(cfaM2);
            const totalConstructPing = toPing(cfaM2 + bsmtM2);
            const budgetCenter = totalConstructPing * unitPrice;

            return {
                id,
                title,
                tag,
                desc,
                floorsAbove,
                floorsBelow,
                cfaRange: formatRange(cfaPing, 0.05, cfaPing >= 100 ? 5 : 2),
                budgetRange: formatRange(budgetCenter, 0.12, budgetCenter >= 1000 ? 100 : 50),
                bsmtPing: toPing(bsmtM2),
                applyPayload: {
                    floorsBelow,
                    excavationRatio: excRatio,
                    exemptRate: Math.round(exemptTotalPct * 0.67),
                    stairRate: exemptTotalPct - Math.round(exemptTotalPct * 0.67),
                    balconyRate: balconyPct,
                    incentiveArea: Math.round(bonusM2)
                }
            };
        };

        return [
            buildScenario({
                id: 'conservative',
                title: '保守',
                tag: '舒適庭園',
                desc: '不挖地下室、保留較大前後院，預算最可控。',
                covFactor: 0.85,
                exemptTotalPct: 6,
                balconyPct: 6,
                roofFactor: 1,
                floorsBelow: 0,
                excRatio: 0,
                bonusPct: 0
            }),
            buildScenario({
                id: 'standard',
                title: '標準',
                tag: '均衡推薦',
                desc: '依現行法定比例規劃，兼顧空間尺度與預算。',
                covFactor: 1.0,
                exemptTotalPct: 15,
                balconyPct: 10,
                roofFactor: 2,
                floorsBelow: Math.max(0, parseInt(inputs.floorsBelow ?? 1, 10)),
                excRatio: parseFloat(inputs.excavationRatio) || 60,
                bonusPct: 0
            }),
            buildScenario({
                id: 'maximum',
                title: '極限',
                tag: '坪效極大',
                desc: '用滿免計與地下開挖，並納入 10% 獎勵彈性。',
                covFactor: 1.0,
                exemptTotalPct: 15,
                balconyPct: 10,
                roofFactor: 2,
                floorsBelow: Math.max(1, parseInt(inputs.floorsBelow ?? 1, 10)),
                excRatio: Math.max(65, parseFloat(inputs.excavationRatio) || 65),
                bonusPct: 10
            })
        ];
    }, [finalRes.base, inputs.coverageRatio, inputs.floorRatio, inputs.floorsBelow, inputs.excavationRatio, params.pricePerPing]);

    const muted = isDarkMode ? 'text-[#A8A39B]' : 'text-[#635F58]';
    const subtleBorder = isDarkMode ? 'border-white/12' : 'border-[#E6E3DC]';
    const surfaceBg = isDarkMode ? 'bg-white/6' : 'bg-[#F3F1EC]';

    // 桌機窄欄模式：極簡三段切換列，絕不截斷卡片
    if (compact) {
        const activeOpt = options.find(o => o.id === selectedId) || options[1];
        const isApplied = appliedId === activeOpt.id;
        return (
            <div className="space-y-3">
                <div className="flex items-center justify-between">
                    <span className={`text-xs font-medium tracking-wide ${muted}`}>設計方案比較</span>
                    <span className={`text-[11px] ${muted}`}>{activeOpt.tag}</span>
                </div>

                {/* 三段極簡切換條（墨黑選取態） */}
                <div className={`grid grid-cols-3 p-1 rounded-xl ${surfaceBg}`}>
                    {options.map(opt => {
                        const sel = opt.id === selectedId;
                        return (
                            <button
                                key={opt.id}
                                type="button"
                                onClick={() => setSelectedId(opt.id)}
                                className={`py-1.5 rounded-lg text-xs font-medium transition-all ${
                                    sel
                                        ? 'bg-[#1A1917] text-white shadow-sm'
                                        : `${muted} hover:text-[#1A1917]`
                                }`}
                            >
                                {opt.title}
                            </button>
                        );
                    })}
                </div>

                {/* 當前選中方案的俐落指標列 */}
                <div className="space-y-2.5">
                    <p className={`text-xs leading-relaxed ${muted}`}>{activeOpt.desc}</p>
                    <div className={`grid grid-cols-3 gap-2 pt-2 border-t ${subtleBorder} yra-num`}>
                        <div>
                            <div className={`text-[11px] ${muted}`}>層數</div>
                            <div className="text-sm font-semibold mt-0.5">
                                {activeOpt.floorsAbove}F{activeOpt.floorsBelow > 0 ? `/B${activeOpt.floorsBelow}` : ''}
                            </div>
                        </div>
                        <div>
                            <div className={`text-[11px] ${muted}`}>地上坪數</div>
                            <div className="text-sm font-semibold mt-0.5">{activeOpt.cfaRange}</div>
                        </div>
                        <div>
                            <div className={`text-[11px] ${muted}`}>概估造價</div>
                            <div className="text-sm font-semibold text-[#C85A32] mt-0.5">{activeOpt.budgetRange} 萬</div>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={() => {
                            setAppliedId(activeOpt.id);
                            onApplyOption && onApplyOption(activeOpt.applyPayload);
                        }}
                        className={`w-full min-h-[38px] rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-colors border ${
                            isApplied
                                ? `${surfaceBg} ${subtleBorder} text-[#1A1917]`
                                : 'bg-[#1A1917] text-white border-[#1A1917] hover:bg-[#3A3733]'
                        }`}
                    >
                        {isApplied ? <><Check size={13} className="text-[#C85A32]" /> 已套用至 3D</> : `套用${activeOpt.title}方案至 3D`}
                    </button>
                </div>
            </div>
        );
    }

    // 手機模式：橫向滑動比較卡片（墨黑 + 暖灰 + 單一陶土橘）
    return (
        <div className="space-y-2">
            <span className={`text-xs font-medium ${muted}`}>設計方案比較（左右滑動）</span>
            <div className="flex gap-2.5 overflow-x-auto snap-x snap-mandatory pb-1 no-scrollbar">
                {options.map(opt => {
                    const isApplied = appliedId === opt.id;
                    return (
                        <div
                            key={opt.id}
                            className={`snap-start shrink-0 w-[232px] rounded-2xl p-3.5 border transition-colors flex flex-col justify-between gap-2.5 ${
                                isApplied
                                    ? 'border-[#1A1917] bg-white dark:bg-white/10'
                                    : `${surfaceBg} ${subtleBorder}`
                            }`}
                        >
                            <div>
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-sm font-semibold">{opt.title}方案</span>
                                    <span className={`text-[11px] px-2 py-0.5 rounded-full ${isApplied ? 'bg-[#1A1917] text-white' : 'bg-black/5 text-[#635F58]'}`}>
                                        {opt.tag}
                                    </span>
                                </div>
                                <p className={`text-xs mt-1 leading-snug ${muted}`}>{opt.desc}</p>
                            </div>

                            <div className={`grid grid-cols-2 gap-2 pt-2 border-t ${subtleBorder} yra-num`}>
                                <div>
                                    <div className={`text-xs ${muted}`}>層數</div>
                                    <div className="text-sm font-semibold mt-0.5">
                                        {opt.floorsAbove}F{opt.floorsBelow > 0 ? ` / B${opt.floorsBelow}` : ''}
                                    </div>
                                </div>
                                <div>
                                    <div className={`text-xs ${muted}`}>地上樓地板</div>
                                    <div className="text-sm font-semibold mt-0.5">{opt.cfaRange} 坪</div>
                                </div>
                                <div className="col-span-2">
                                    <div className={`text-xs ${muted}`}>
                                        概估造價{opt.bsmtPing > 0 ? `（含 B${opt.floorsBelow} 約 ${formatNum(opt.bsmtPing, 0)} 坪）` : '（無地下室）'}
                                    </div>
                                    <div className="text-base font-semibold text-[#C85A32] mt-0.5">
                                        {opt.budgetRange} 萬
                                    </div>
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => {
                                    setAppliedId(opt.id);
                                    onApplyOption && onApplyOption(opt.applyPayload);
                                }}
                                className={`w-full min-h-[44px] rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                                    isApplied
                                        ? 'bg-[#1A1917] text-white'
                                        : 'bg-white border border-[#DDD8CE] text-[#1A1917] hover:border-[#1A1917]'
                                }`}
                            >
                                {isApplied ? <><Check size={14} /> 已套用至 3D</> : '套用此方案至 3D'}
                            </button>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

export default DesignOptionsCarousel;
