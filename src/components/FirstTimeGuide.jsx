import React, { useState } from 'react';
import { MapPin, Layers, Share2, X, ChevronRight, Check } from 'lucide-react';

const ONBOARDING_KEY = 'yra_onboarding_dismissed_v1';

const GUIDE_STEPS = [
    {
        icon: MapPin,
        title: '1. 設定基地與分區',
        desc: '在「基地」選擇方形或 L 形起手並輸入面積，在「法規」選擇使用分區，系統會自動帶入建蔽率與容積率。'
    },
    {
        icon: Layers,
        title: '2. 比較三種設計可能性',
        desc: '在「量體」左右滑動比較保守、標準、極限三方案，點一下就能即時在 3D 白模看到層數與造價差異。'
    },
    {
        icon: Share2,
        title: '3. 一鍵分享給業主',
        desc: '在「輸出」放上你的事務所 Logo，立即產出單頁摘要圖或 A4 PDF，直接傳到 LINE 給潛在客戶。'
    }
];

export const FirstTimeGuide = ({ isReadOnlyShare = false }) => {
    const [visible, setVisible] = useState(() => {
        if (isReadOnlyShare || typeof window === 'undefined') return false;
        try {
            return localStorage.getItem(ONBOARDING_KEY) !== '1';
        } catch {
            return false;
        }
    });
    const [stepIdx, setStepIdx] = useState(0);

    if (!visible || isReadOnlyShare) return null;

    const handleDismiss = () => {
        try {
            localStorage.setItem(ONBOARDING_KEY, '1');
        } catch {
            // ignore storage errors
        }
        setVisible(false);
    };

    const current = GUIDE_STEPS[stepIdx];
    const Icon = current.icon;
    const isLast = stepIdx === GUIDE_STEPS.length - 1;

    return (
        <div
            className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center p-4 no-print no-context-menu"
            onClick={handleDismiss}
            onPointerDown={(e) => e.stopPropagation()}
        >
            <div className="absolute inset-0 bg-black/35 backdrop-blur-[2px]" />
            <div
                className="relative yra-card rounded-3xl w-full max-w-sm p-5 pb-safe space-y-4 animate-in slide-in-from-bottom-4 duration-200"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#E85D2A]">
                        快速上手 · 步驟 {stepIdx + 1} / {GUIDE_STEPS.length}
                    </span>
                    <button
                        type="button"
                        onClick={handleDismiss}
                        className="w-11 h-11 -my-2 -mr-2 rounded-xl flex items-center justify-center text-[var(--text-muted)] hover:bg-black/5"
                        aria-label="關閉新手引導"
                    >
                        <X size={18} />
                    </button>
                </div>

                <div className="flex items-start gap-3.5">
                    <div className="w-11 h-11 rounded-2xl bg-[#E85D2A]/12 text-[#E85D2A] flex items-center justify-center shrink-0">
                        <Icon size={22} />
                    </div>
                    <div className="space-y-1.5">
                        <h3 className="text-base font-bold">{current.title}</h3>
                        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                            {current.desc}
                        </p>
                    </div>
                </div>

                {/* 進度點 */}
                <div className="flex items-center justify-center gap-1.5 pt-1">
                    {GUIDE_STEPS.map((_, i) => (
                        <span
                            key={i}
                            className={`h-1.5 rounded-full transition-all ${
                                i === stepIdx ? 'w-6 bg-[#E85D2A]' : 'w-1.5 bg-[#DDD8CE]'
                            }`}
                        />
                    ))}
                </div>

                <div className="flex items-center gap-2.5 pt-1">
                    <button
                        type="button"
                        onClick={handleDismiss}
                        className="min-h-[44px] px-4 rounded-2xl border border-[var(--border-subtle)] bg-[#F4F2EE] text-sm font-medium text-[var(--text-secondary)]"
                    >
                        跳過
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            if (isLast) handleDismiss();
                            else setStepIdx(s => s + 1);
                        }}
                        className="flex-1 min-h-[44px] px-4 rounded-2xl bg-[#E85D2A] text-white text-sm font-medium flex items-center justify-center gap-1.5 hover:opacity-95"
                    >
                        {isLast ? (
                            <>
                                <Check size={16} /> 開始評估
                            </>
                        ) : (
                            <>
                                下一步 <ChevronRight size={16} />
                            </>
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default FirstTimeGuide;
