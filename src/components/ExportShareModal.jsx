import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
    X,
    Image as ImageIcon,
    Link2,
    Printer,
    Copy,
    Check,
    Sun,
    User,
    Info,
    CheckSquare,
    Square,
    Upload,
    Trash2,
    Send,
    ChevronDown
} from 'lucide-react';
import { formatNum } from '../utils/geometry';
import { buildPlainTextSummary } from '../utils/summaryText';
import { buildReadOnlyShareUrl } from '../utils/projectStorage';
import { buildReportModel } from '../utils/reportModel';
import { buildReportGeometry, renderReportImage, renderDrawingDataUrl, renderSunGridDataUrl } from '../utils/reportCanvas';

/**
 * 輸出與分享彈窗
 * - 上方即時預覽「業主版長圖」，所見即所得
 * - LINE 長圖 / A4 PDF 共用同一份 reportModel（要花多少、能蓋幾層、外觀、法規、最需注意的一件事）
 */
export const ExportShareModal = ({
    isOpen,
    onClose,
    sites,
    activeSite,
    inputs,
    finalRes,
    params,
    massingSummary,
    designer,
    onUpdateDesigner,
    includeSunInReport,
    onToggleIncludeSunInReport
}) => {
    const [copiedLink, setCopiedLink] = useState(false);
    const [copiedText, setCopiedText] = useState(false);
    const [downloadingImg, setDownloadingImg] = useState(false);
    const [previewUrl, setPreviewUrl] = useState('');
    const [previewBusy, setPreviewBusy] = useState(false);
    const [showDesigner, setShowDesigner] = useState(false);
    const [printAssets, setPrintAssets] = useState(null);
    const renderSeqRef = useRef(0);

    const projectName = inputs?.projectName || activeSite?.name || '自地自建評估案';

    const shareUrl = useMemo(() => {
        if (!isOpen) return '';
        const safeDesigner = designer ? { name: designer.name, firm: designer.firm, contact: designer.contact } : {};
        return buildReadOnlyShareUrl({
            v: 1,
            projectName,
            sites,
            params,
            designer: safeDesigner,
            includeSunInReport
        });
    }, [isOpen, projectName, sites, params, designer, includeSunInReport]);

    // 業主版內容模型與繪圖幾何
    const model = useMemo(
        () => (isOpen ? buildReportModel({ projectName, activeSite, inputs, finalRes, params, massingSummary, designer }) : null),
        [isOpen, projectName, activeSite, inputs, finalRes, params, massingSummary, designer]
    );
    const geom = useMemo(
        () => (isOpen ? buildReportGeometry({ inputs, finalRes, massingSummary, activeSite }) : null),
        [isOpen, inputs, finalRes, massingSummary, activeSite]
    );

    // 即時預覽（低解析 1x，輕微延遲避免連續輸入時重繪）
    useEffect(() => {
        if (!isOpen || !model || !geom) return undefined;
        const seq = ++renderSeqRef.current;
        setPreviewBusy(true);
        const t = setTimeout(async () => {
            try {
                const url = await renderReportImage(model, geom, { includeSun: includeSunInReport, scale: 1 });
                if (seq === renderSeqRef.current) setPreviewUrl(url);
            } finally {
                if (seq === renderSeqRef.current) setPreviewBusy(false);
            }
        }, 220);
        return () => clearTimeout(t);
    }, [isOpen, model, geom, includeSunInReport]);

    if (!isOpen || !model || !geom) return null;

    const handleLogoUpload = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                const maxH = 120;
                const scale = Math.min(1, maxH / img.height);
                const c = document.createElement('canvas');
                c.width = Math.max(1, Math.round(img.width * scale));
                c.height = Math.max(1, Math.round(img.height * scale));
                c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                onUpdateDesigner({ ...designer, logoDataUrl: c.toDataURL('image/png') });
            };
            img.src = String(reader.result || '');
        };
        reader.readAsDataURL(file);
        e.target.value = '';
    };

    const buildHiResImage = () => renderReportImage(model, geom, { includeSun: includeSunInReport, scale: 2 });

    const handleDownloadLineImage = async () => {
        setDownloadingImg(true);
        try {
            const dataUrl = await buildHiResImage();
            const a = document.createElement('a');
            a.href = dataUrl;
            a.download = `${projectName}_基地評估報告.png`;
            a.click();
        } finally {
            setTimeout(() => setDownloadingImg(false), 300);
        }
    };

    const handleShareToLine = async () => {
        const text = buildPlainTextSummary({ activeSite, inputs, finalRes, params, massingSummary });
        const title = `${projectName}｜基地評估報告`;
        try {
            if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare) {
                const dataUrl = await buildHiResImage();
                const blob = await (await fetch(dataUrl)).blob();
                const file = new File([blob], `${projectName}.png`, { type: 'image/png' });
                if (navigator.canShare({ files: [file] })) {
                    await navigator.share({ title, text, files: [file] });
                    return;
                }
            }
        } catch {
            // 使用者取消系統分享或裝置不支援檔案分享，退回 LINE 網頁分享
        }
        try {
            await navigator.clipboard.writeText(`${text}\n\n查看線上評估：${shareUrl}`);
        } catch {
            // ignore clipboard permission error
        }
        const lineUrl = `https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(text)}`;
        window.open(lineUrl, '_blank', 'noopener,noreferrer');
    };

    const handleCopyShareLink = async () => {
        try {
            await navigator.clipboard.writeText(shareUrl);
            setCopiedLink(true);
            setTimeout(() => setCopiedLink(false), 2000);
        } catch {
            setCopiedLink(false);
        }
    };

    const handleCopyText = async () => {
        try {
            await navigator.clipboard.writeText(buildPlainTextSummary({ activeSite, inputs, finalRes, params, massingSummary }));
            setCopiedText(true);
            setTimeout(() => setCopiedText(false), 1800);
        } catch {
            setCopiedText(false);
        }
    };

    // A4 PDF：先產生高解析圖面，再呼叫列印
    const handlePrintPdf = () => {
        setPrintAssets({
            axo: renderDrawingDataUrl('axo', geom, 680, 360),
            elev: renderDrawingDataUrl('elev', geom, 420, 250),
            sun: includeSunInReport ? renderSunGridDataUrl(geom, 680, 300) : ''
        });
        setTimeout(() => window.print(), 350);
    };

    const btnBase = 'min-h-[48px] px-4 py-2.5 rounded-xl text-[13px] font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all';

    return (
        <>
            {/* 互動輸出彈窗（列印時隱藏） */}
            <div
                className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center sm:p-6 no-print no-context-menu"
                onClick={onClose}
                onPointerDown={(e) => e.stopPropagation()}
            >
                <div className="absolute inset-0 bg-[#1A1917]/45 backdrop-blur-[2px]" />
                <div
                    className="relative w-full sm:max-w-[920px] max-h-[94dvh] sm:max-h-[90dvh] flex flex-col overflow-hidden bg-[#FAFAF7] text-[#1A1917] rounded-t-3xl sm:rounded-2xl shadow-[0_24px_60px_-20px_rgba(26,25,23,0.45)]"
                    onClick={(e) => e.stopPropagation()}
                >
                    {/* 標題列 */}
                    <div className="px-5 sm:px-6 py-4 border-b border-[#E2DFD7] flex items-center justify-between gap-3">
                        <div className="min-w-0">
                            <div className="text-[10px] tracking-[0.18em] font-semibold text-[#C85A32]">EXPORT · SHARE</div>
                            <h2 className="font-bold text-[17px] leading-tight mt-0.5 normal-case tracking-normal truncate">給業主的評估報告</h2>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            className="w-11 h-11 rounded-full flex items-center justify-center hover:bg-[#EAE7E0] shrink-0"
                            aria-label="關閉輸出視窗"
                        >
                            <X size={18} />
                        </button>
                    </div>

                    <div className="flex-1 overflow-y-auto sm:overflow-hidden sm:grid sm:grid-cols-[minmax(0,1fr)_340px]">
                        {/* 左：長圖即時預覽 */}
                        <div className="bg-[#EAE7E0] sm:overflow-y-auto px-4 sm:px-8 py-5 sm:py-7">
                            <div className="mx-auto max-w-[420px] relative">
                                {previewUrl ? (
                                    <img
                                        src={previewUrl}
                                        alt="業主版評估報告預覽"
                                        className={`w-full h-auto block shadow-[0_10px_30px_-12px_rgba(26,25,23,0.35)] transition-opacity ${previewBusy ? 'opacity-70' : 'opacity-100'}`}
                                    />
                                ) : (
                                    <div className="aspect-[3/7] w-full bg-[#F7F5F0] animate-pulse" />
                                )}
                                <div className="mt-3 text-center text-[11px] text-[#635F58]">
                                    {previewBusy ? '更新預覽中…' : '預覽即為業主收到的長圖'}
                                </div>
                            </div>
                        </div>

                        {/* 右：輸出動作與設定 */}
                        <div className="sm:overflow-y-auto px-5 sm:px-6 py-5 space-y-5 border-t sm:border-t-0 sm:border-l border-[#E2DFD7]">
                            {/* 重點摘要 */}
                            <div>
                                <div className="text-[11px] font-semibold text-[#635F58]">{projectName}</div>
                                <div className="mt-2 grid grid-cols-3 border-y border-[#E2DFD7] divide-x divide-[#E2DFD7]">
                                    <div className="py-2.5 pr-2">
                                        <div className="text-[10px] text-[#635F58]">概估造價</div>
                                        <div className="text-[13px] font-bold text-[#C85A32] yra-num mt-0.5">{model.budget.range} 萬</div>
                                    </div>
                                    <div className="py-2.5 px-2">
                                        <div className="text-[10px] text-[#635F58]">層數</div>
                                        <div className="text-[13px] font-bold yra-num mt-0.5">{model.floorsAbove}F{model.floorsBelow > 0 ? ` / B${model.floorsBelow}` : ''}</div>
                                    </div>
                                    <div className="py-2.5 pl-2">
                                        <div className="text-[10px] text-[#635F58]">總高</div>
                                        <div className="text-[13px] font-bold yra-num mt-0.5">{formatNum(model.buildingH, 1)} m</div>
                                    </div>
                                </div>
                                <div className="mt-3 pl-3 border-l-2 border-[#C85A32]">
                                    <div className="text-[10px] tracking-[0.14em] font-semibold text-[#C85A32]">最需要注意</div>
                                    <div className="text-[13px] font-bold mt-0.5 leading-snug">{model.keyRisk.title}</div>
                                </div>
                            </div>

                            {/* 主要輸出 */}
                            <div className="space-y-2">
                                <button
                                    type="button"
                                    onClick={handleShareToLine}
                                    className={`${btnBase} w-full bg-[#06C755] text-white hover:opacity-95`}
                                >
                                    <Send size={16} />
                                    分享到 LINE
                                </button>
                                <button
                                    type="button"
                                    onClick={handleDownloadLineImage}
                                    disabled={downloadingImg}
                                    className={`${btnBase} w-full bg-[#1A1917] text-white hover:bg-[#2C2A26]`}
                                >
                                    <ImageIcon size={16} />
                                    {downloadingImg ? '正在產生高解析長圖…' : '下載長圖（PNG）'}
                                </button>
                                <div className="grid grid-cols-3 gap-2">
                                    <button type="button" onClick={handlePrintPdf} className={`${btnBase} !px-2 !text-[12px] border border-[#E2DFD7] bg-white hover:border-[#1A1917]`}>
                                        <Printer size={15} />
                                        A4 PDF
                                    </button>
                                    <button type="button" onClick={handleCopyShareLink} className={`${btnBase} !px-2 !text-[12px] border border-[#E2DFD7] bg-white hover:border-[#1A1917]`}>
                                        {copiedLink ? <Check size={15} className="text-[#C85A32]" /> : <Link2 size={15} />}
                                        {copiedLink ? '已複製' : '唯讀連結'}
                                    </button>
                                    <button type="button" onClick={handleCopyText} className={`${btnBase} !px-2 !text-[12px] border border-[#E2DFD7] bg-white hover:border-[#1A1917]`}>
                                        {copiedText ? <Check size={15} className="text-[#C85A32]" /> : <Copy size={15} />}
                                        {copiedText ? '已複製' : '純文字'}
                                    </button>
                                </div>
                            </div>

                            {/* 內容選項 */}
                            <button
                                type="button"
                                onClick={() => onToggleIncludeSunInReport && onToggleIncludeSunInReport(!includeSunInReport)}
                                className="w-full min-h-[44px] flex items-center gap-2.5 text-[13px] font-medium text-left"
                            >
                                {includeSunInReport ? (
                                    <CheckSquare size={17} className="text-[#C85A32] shrink-0" />
                                ) : (
                                    <Square size={17} className="text-[#635F58] shrink-0" />
                                )}
                                <Sun size={15} className="text-[#635F58] shrink-0" />
                                <span>加入冬至 / 夏至日照陰影對照</span>
                            </button>

                            {/* 事務所資訊（可收合） */}
                            <div className="border-t border-[#E2DFD7] pt-3">
                                <button
                                    type="button"
                                    onClick={() => setShowDesigner(v => !v)}
                                    className="w-full min-h-[44px] flex items-center justify-between text-[13px] font-semibold"
                                    aria-expanded={showDesigner}
                                >
                                    <span className="flex items-center gap-2">
                                        <User size={15} className="text-[#635F58]" />
                                        事務所 Logo 與聯絡方式
                                    </span>
                                    <ChevronDown size={16} className={`transition-transform ${showDesigner ? 'rotate-180' : ''}`} />
                                </button>
                                {showDesigner && (
                                    <div className="space-y-2.5 pt-1">
                                        <div className="flex items-center gap-2">
                                            <label className="min-h-[44px] px-3 rounded-xl border border-[#E2DFD7] bg-white text-[13px] font-medium flex items-center gap-1.5 cursor-pointer hover:border-[#1A1917]">
                                                <Upload size={14} />
                                                {designer?.logoDataUrl ? '更換 Logo' : '上傳 Logo'}
                                                <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                                            </label>
                                            {designer?.logoDataUrl && (
                                                <>
                                                    <img src={designer.logoDataUrl} alt="事務所 Logo 預覽" className="h-8 w-auto max-w-[110px] object-contain" />
                                                    <button
                                                        type="button"
                                                        onClick={() => onUpdateDesigner({ ...designer, logoDataUrl: '' })}
                                                        className="ml-auto w-11 h-11 rounded-xl border border-[#E2DFD7] text-[#B91C1C] flex items-center justify-center hover:bg-red-50"
                                                        aria-label="移除 Logo"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                        {[
                                            { key: 'firm', ph: '事務所 / 設計團隊名稱' },
                                            { key: 'name', ph: '建築師 / 設計師姓名' },
                                            { key: 'contact', ph: '電話 / LINE ID / Email' }
                                        ].map(f => (
                                            <input
                                                key={f.key}
                                                type="text"
                                                placeholder={f.ph}
                                                value={designer?.[f.key] || ''}
                                                onChange={(e) => onUpdateDesigner({ ...designer, [f.key]: e.target.value })}
                                                className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2DFD7] bg-white text-sm outline-none focus:border-[#1A1917]"
                                            />
                                        ))}
                                    </div>
                                )}
                            </div>

                            <div className="flex items-start gap-1.5 text-[11px] text-[#635F58] leading-relaxed">
                                <Info size={13} className="shrink-0 mt-0.5" />
                                <span>所有輸出皆標註「概估，非正式法規審查」。唯讀連結可在手機瀏覽器直接開啟。</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* A4 PDF 專屬列印版面（與長圖同一份內容模型） */}
            <div className="hidden print-only-report text-[#1A1917] bg-white" style={{ fontFamily: '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif' }}>
                {/* 頁首 */}
                <div className="flex items-end justify-between pb-2 border-b border-[#1A1917]">
                    <div className="flex items-center gap-3">
                        {model.designer.logoDataUrl
                            ? <img src={model.designer.logoDataUrl} alt="事務所 Logo" className="h-8 w-auto max-w-[130px] object-contain" />
                            : <span className="text-xl font-black">YRA.</span>}
                    </div>
                    <div className="text-right">
                        <div className="text-[8px] tracking-[0.2em] text-[#6B665E]">PRE-DESIGN FEASIBILITY</div>
                        <div className="text-[10px] yra-num">{model.dateText}</div>
                    </div>
                </div>

                {/* 案名 */}
                <div className="mt-4">
                    <div className="text-[9px] tracking-[0.18em] font-semibold text-[#C85A32]">自地自建 · 基地快速評估</div>
                    <h1 className="text-[28px] font-bold mt-1 normal-case" style={{ fontFamily: '"Noto Serif TC","Songti TC","PMingLiU",serif' }}>{model.projectName}</h1>
                    <div className="text-[11px] text-[#6B665E] mt-1">
                        {[model.location, model.zoneType, model.roadText, `基地 ${formatNum(model.basePing, 2)} 坪（${formatNum(model.baseM2, 1)} ㎡）`].join(' ／ ')}
                    </div>
                </div>

                {/* 主視覺 */}
                {printAssets?.axo && <img src={printAssets.axo} alt="量體示意" className="w-full mt-3 block" />}

                {/* 01 起點 ORIGIN */}
                <div className="mt-4" style={{ breakInside: 'avoid' }}>
                    <div className="flex items-end justify-between pb-1 border-b border-[#1A1917]">
                        <div>
                            <div className="text-[8px] tracking-[0.18em] font-bold text-[#C85A32]">01</div>
                            <div className="text-[15px] font-bold leading-tight" style={{ fontFamily: '"Noto Serif TC","Songti TC",serif' }}>起點</div>
                            <div className="text-[7.5px] tracking-[0.22em] text-[#9A948A]">ORIGIN</div>
                        </div>
                        <div className="text-[9px] text-[#6B665E]">概估區間</div>
                    </div>
                    <div className="grid grid-cols-4 border-b border-[#1A1917] divide-x divide-[#D9D4CA]">
                        {model.answers.map(a => (
                            <div key={a.key} className="py-3 px-3 first:pl-0">
                                <div className="text-[10px] text-[#6B665E]">{a.question}</div>
                                <div className={`text-[19px] font-bold yra-num mt-1 leading-none ${a.accent ? 'text-[#C85A32]' : ''}`}>
                                    {a.value}<span className="text-[11px] ml-1">{a.unit}</span>
                                </div>
                                <div className="text-[9px] text-[#6B665E] mt-1.5">{a.note}</div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* 02 關鍵 KEY ISSUE + 03 藍圖 BLUEPRINT */}
                <div className="grid grid-cols-2 gap-5 mt-5" style={{ breakInside: 'avoid' }}>
                    <div>
                        <div className="pb-1 border-b border-[#1A1917] mb-2">
                            <div className="text-[8px] tracking-[0.18em] font-bold text-[#C85A32]">02</div>
                            <div className="text-[15px] font-bold leading-tight" style={{ fontFamily: '"Noto Serif TC","Songti TC",serif' }}>關鍵</div>
                            <div className="text-[7.5px] tracking-[0.22em] text-[#9A948A]">KEY ISSUE</div>
                        </div>
                        <div className="bg-[#F3E6DE] border-l-[3px] border-[#C85A32] p-3.5">
                            <div className="text-[8px] tracking-[0.2em] font-bold text-[#C85A32]">優先確認</div>
                            <div className="text-[14px] font-bold mt-1 leading-snug">{model.keyRisk.title}</div>
                            <p className="text-[10px] text-[#3A3733] mt-1.5 leading-relaxed">{model.keyRisk.body}</p>
                            <p className="text-[10px] font-semibold mt-1.5"><span className="text-[#C85A32]">建議做法 → </span>{model.keyRisk.action}</p>
                            {model.otherRisks.length > 0 && (
                                <div className="mt-2.5 pt-2 border-t border-[#C85A32]/25 text-[9px] text-[#3A3733] space-y-0.5">
                                    {model.otherRisks.map(r => <div key={r.title}>— {r.title}</div>)}
                                </div>
                            )}
                        </div>
                    </div>
                    <div>
                        <div className="flex items-end justify-between pb-1 border-b border-[#1A1917] mb-2">
                            <div>
                                <div className="text-[8px] tracking-[0.18em] font-bold text-[#C85A32]">03</div>
                                <div className="text-[15px] font-bold leading-tight" style={{ fontFamily: '"Noto Serif TC","Songti TC",serif' }}>藍圖</div>
                                <div className="text-[7.5px] tracking-[0.22em] text-[#9A948A]">BLUEPRINT</div>
                            </div>
                            <div className="text-[9px] text-[#6B665E]">臨路正立面示意</div>
                        </div>
                        {printAssets?.elev && <img src={printAssets.elev} alt="正立面示意" className="w-full block border border-[#E2DFD7]" />}
                        <ul className="mt-2 text-[9.5px] text-[#3A3733] space-y-0.5">
                            {model.appearance.map(t => <li key={t}>— {t}</li>)}
                        </ul>
                    </div>
                </div>

                {/* 日照陰影（藍圖延伸） */}
                {includeSunInReport && printAssets?.sun && (
                    <div className="mt-4" style={{ breakInside: 'avoid' }}>
                        <div className="flex items-baseline justify-between border-b border-[#E2DFD7] pb-1">
                            <div className="text-[11px] font-bold">日照與陰影對照</div>
                            <div className="text-[9px] text-[#6B665E]">冬至 / 夏至</div>
                        </div>
                        <img src={printAssets.sun} alt="日照陰影對照" className="w-full mt-2 block" />
                    </div>
                )}

                {/* 04 法規 REGULATIONS */}
                <div className="mt-5" style={{ breakInside: 'avoid' }}>
                    <div className="flex items-end justify-between border-b border-[#1A1917] pb-1">
                        <div>
                            <div className="text-[8px] tracking-[0.18em] font-bold text-[#C85A32]">04</div>
                            <div className="text-[15px] font-bold leading-tight" style={{ fontFamily: '"Noto Serif TC","Songti TC",serif' }}>法規</div>
                            <div className="text-[7.5px] tracking-[0.22em] text-[#9A948A]">REGULATIONS</div>
                        </div>
                        <div className="text-[9px] text-[#6B665E]">依目前參數試算</div>
                    </div>
                    {model.regulations.map(r => (
                        <div key={r.title} className="grid grid-cols-[90px_70px_1fr_56px] items-center gap-3 py-1.5 border-b border-[#E2DFD7] text-[10px]">
                            <div className="font-bold text-[11px]">{r.title}</div>
                            <div className="font-bold text-[#C85A32] yra-num">{r.figure}</div>
                            <div className="text-[#3A3733]">{r.plain}</div>
                            <div className={`text-center text-[9px] font-bold py-0.5 ${r.status === 'warn' ? 'bg-[#C85A32] text-white' : r.status === 'ok' ? 'border border-[#1A1917]' : 'border border-[#D9D4CA] text-[#6B665E]'}`}>{r.statusText}</div>
                        </div>
                    ))}
                </div>

                {/* 05 預算 BUDGET + 06 下一步 NEXT STEP */}
                <div className="grid grid-cols-2 gap-6 mt-5" style={{ breakInside: 'avoid' }}>
                    <div>
                        <div className="flex items-end justify-between border-b border-[#1A1917] pb-1">
                            <div>
                                <div className="text-[8px] tracking-[0.18em] font-bold text-[#C85A32]">05</div>
                                <div className="text-[15px] font-bold leading-tight" style={{ fontFamily: '"Noto Serif TC","Songti TC",serif' }}>預算</div>
                                <div className="text-[7.5px] tracking-[0.22em] text-[#9A948A]">BUDGET</div>
                            </div>
                            <div className="text-[9px] text-[#6B665E]">每坪 {model.budget.priceLow}–{model.budget.priceHigh} 萬</div>
                        </div>
                        <div className="text-[10px] text-[#6B665E] mt-2">含設計與規費，建議總共準備</div>
                        <div className="text-[24px] font-bold yra-num leading-tight">{model.budget.allInRange}<span className="text-[12px] ml-1">萬</span></div>
                        <div className="flex h-2 mt-2">
                            {model.budget.parts.map(p => (
                                <div key={p.label} style={{ flex: p.value, background: p.color }} className="mr-[2px] last:mr-0" />
                            ))}
                        </div>
                        <div className="mt-2 space-y-0.5 text-[9.5px]">
                            {model.budget.parts.map(p => (
                                <div key={p.label} className="flex justify-between">
                                    <span className="text-[#6B665E]"><span className="inline-block w-2 h-2 mr-1.5" style={{ background: p.color }} />{p.label}</span>
                                    <span className="font-bold yra-num">約 {formatNum(Math.round(p.value / 10) * 10, 0)} 萬</span>
                                </div>
                            ))}
                        </div>
                        <div className="text-[8.5px] text-[#9A948A] mt-1.5">不含土地、室內裝修、家具家電與貸款利息。</div>
                    </div>
                    <div>
                        <div className="flex items-end justify-between border-b border-[#1A1917] pb-1">
                            <div>
                                <div className="text-[8px] tracking-[0.18em] font-bold text-[#C85A32]">06</div>
                                <div className="text-[15px] font-bold leading-tight" style={{ fontFamily: '"Noto Serif TC","Songti TC",serif' }}>下一步</div>
                                <div className="text-[7.5px] tracking-[0.22em] text-[#9A948A]">NEXT STEP</div>
                            </div>
                            <div className="text-[9px] text-[#6B665E]">從初步評估走向實際執行</div>
                        </div>
                        <div className="mt-2 space-y-2">
                            {model.nextSteps.map((s, i) => (
                                <div key={s.title} className="flex gap-3">
                                    <div className="text-[18px] font-bold text-[#C85A32] leading-none w-7" style={{ fontFamily: '"Noto Serif TC","Songti TC",serif' }}>{String(i + 1).padStart(2, '0')}</div>
                                    <div>
                                        <div className="text-[11px] font-bold">{s.title}</div>
                                        <div className="text-[9.5px] text-[#6B665E]">{s.desc}</div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                {/* 頁尾 */}
                <div className="mt-6 bg-[#1A1917] text-white px-5 py-4 flex items-start justify-between gap-6" style={{ breakInside: 'avoid' }}>
                    <div>
                        <div className="text-[14px] font-bold">{model.designer.firm}</div>
                        <div className="text-[10px] text-[#C9C3B9] mt-1">
                            {[model.designer.name && `建築師／設計師 ${model.designer.name}`, model.designer.contact].filter(Boolean).join(' · ') || '歡迎預約基地現場勘查與正式法規檢討'}
                        </div>
                    </div>
                    <div className="text-[8.5px] text-[#8F897F] max-w-[55%] leading-relaxed text-right">
                        本報告為自地自建前期概估，非正式法規審查。實際可建面積、退縮與造價，以建築師正式套繪、當地土地使用管制與營造廠報價為準。
                    </div>
                </div>
            </div>
        </>
    );
};

export default ExportShareModal;
