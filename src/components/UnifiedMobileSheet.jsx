import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
    Map as MapIcon,
    Scale,
    Layers,
    Sun,
    Share2,
    ChevronUp,
    ChevronDown,
    X,
    Pencil,
    Upload,
    Plus,
    Play,
    Pause,
    SlidersHorizontal,
    LayoutDashboard,
    Compass,
    Box,
    FileText,
    Copy,
    Check,
    CopyPlus,
    Sparkles,
    Undo2,
    Redo2,
    Magnet,
    Ruler
} from 'lucide-react';
import { toPing, formatNum } from '../utils/geometry';
import { formatRange, buildPlainTextSummary } from '../utils/summaryText';
import { computeSunState, formatSunClock } from './SunPathControls';
import { SunShadowMiniSvg } from './SunComparisonModal';
import { CalculationBasisAccordion } from './CalculationBasisAccordion';
import { TAIWAN_ZONING_PRESETS, findZoningPreset, isRatioOverridden } from '../utils/zoningPresets';
import { getPolygonEdgeLengths } from '../utils/siteShapes';
import { DesignOptionsCarousel } from './DesignOptionsCarousel';

const NAV_TABS = [
    { id: 'site', label: '基地', icon: MapIcon },
    { id: 'reg', label: '法規', icon: Scale },
    { id: 'massing', label: '量體', icon: Layers },
    { id: 'env', label: '環境', icon: Sun },
    { id: 'export', label: '輸出', icon: Share2 }
];

const SEASONS = [
    { key: 'summer', label: '夏至' },
    { key: 'equinox', label: '春秋分' },
    { key: 'winter', label: '冬至' }
];

const SAMPLE_PRESETS = [
    {
        id: 'zhongxing',
        label: '中興新村 99 坪透天',
        desc: '建蔽 50% / 容積 150% · 10m 路',
        data: {
            name: '基地 A',
            lots: [{ id: 1, lot: '中興段 128 地號', area: 328.4 }],
            inputs: {
                projectName: '中興新村自建宅',
                district: '南投縣中興新村',
                zoneType: '住宅區',
                coverageRatio: 50,
                floorRatio: 150,
                excavationRatio: 60,
                floorsBelow: 1,
                frontYardDepth: 4,
                sideYardDepth: 1.5,
                backYardDepth: 3,
                floorHeight1F: 4.2,
                floorHeightOther: 3.6,
                roads: [{ id: 1, name: '向陽路', width: 10, orientation: 'bottom', type: 'primary', edgeIndex: 2 }]
            }
        }
    },
    {
        id: 'taichung',
        label: '台中 72 坪角地別墅',
        desc: '建蔽 60% / 容積 180% · 12m 路',
        data: {
            name: '基地 A',
            lots: [{ id: 1, lot: '惠民段 56 地號', area: 238.0 }],
            inputs: {
                projectName: '台中電梯別墅',
                district: '台中市西屯區',
                zoneType: '第二種住宅區',
                coverageRatio: 60,
                floorRatio: 180,
                excavationRatio: 65,
                floorsBelow: 1,
                frontYardDepth: 4,
                sideYardDepth: 2,
                backYardDepth: 3,
                floorHeight1F: 4.2,
                floorHeightOther: 3.5,
                roads: [{ id: 1, name: '市政北二路', width: 12, orientation: 'bottom', type: 'primary', edgeIndex: 2 }]
            }
        }
    },
    {
        id: 'tainan',
        label: '台南 45 坪街屋透天',
        desc: '建蔽 60% / 容積 200% · 8m 路',
        data: {
            name: '基地 A',
            lots: [{ id: 1, lot: '安平段 312 地號', area: 148.8 }],
            inputs: {
                projectName: '安平自建街屋',
                district: '台南市安平區',
                zoneType: '住宅區',
                coverageRatio: 60,
                floorRatio: 200,
                excavationRatio: 0,
                floorsBelow: 0,
                frontYardDepth: 0,
                sideYardDepth: 0,
                backYardDepth: 2.5,
                floorHeight1F: 4.0,
                floorHeightOther: 3.4,
                roads: [{ id: 1, name: '建平七街', width: 8, orientation: 'bottom', type: 'primary', edgeIndex: 2 }]
            }
        }
    }
];

export const UnifiedMobileSheet = ({
    isCompactLandscape = false,
    isDarkMode = false,
    isReadOnlyShare = false,
    // 基地與計算資料
    activeSite,
    sites = [],
    activeSiteIndex = 0,
    lots = [],
    inputs = {},
    finalRes = {},
    params = {},
    massingSummary = {},
    // 面板與分頁狀態（由外部或內部同步，方便 3D 控制太陽軌跡與自動取景）
    activeTab = 'summary', // 'summary' | 'site' | 'reg' | 'massing' | 'env' | 'export'
    setActiveTab,
    sheetHeight = 'peek', // 'peek' | 'half' | 'full'
    setSheetHeight,
    // 日照與環境控制（直接綁定 3D 狀態，不再開獨立浮窗）
    sunTime = 11.5,
    setSunTime,
    sunSeason = 'summer',
    setSunSeason,
    isSunPlaying = false,
    setIsSunPlaying,
    aoMode = true,
    setAoMode,
    // 3D 控制器與 App 動作
    controller,
    viewAngleX = 55,
    onToggleTopDownView,
    onOpenCadastralImport,
    appActions = {}
}) => {
    const [showSunCompareInline, setShowSunCompareInline] = useState(false);
    const [showEnvAdvanced, setShowEnvAdvanced] = useState(false);
    const [showSamples, setShowSamples] = useState(false);
    const [landscapePanelOpen, setLandscapePanelOpen] = useState(true);
    const [copiedText, setCopiedText] = useState(false);
    const [keyboardInset, setKeyboardInset] = useState(0);

    // 步驟二 H：偵測 iOS / Android 虛擬鍵盤彈出高度，自動抬升底部面板並將聚焦欄位捲入可視區
    useEffect(() => {
        if (typeof window === 'undefined' || !window.visualViewport) return;
        const vv = window.visualViewport;
        const handleVvChange = () => {
            const diff = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
            const kb = diff > 90 ? diff : 0;
            setKeyboardInset(kb);
            if (kb > 0 && document.activeElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
                setTimeout(() => {
                    document.activeElement?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
                }, 60);
            }
        };
        vv.addEventListener('resize', handleVvChange);
        vv.addEventListener('scroll', handleVvChange);
        return () => {
            vv.removeEventListener('resize', handleVvChange);
            vv.removeEventListener('scroll', handleVvChange);
        };
    }, []);

    // 觸控拖曳把手切換三段高度（peek / half / full）
    const dragStartY = useRef(null);
    const [dragOffsetY, setDragOffsetY] = useState(0);

    const {
        onInputChange,
        onUpdateLot,
        onAddLot,
        onUpdateRoad,
        onSwitchSite,
        onOpenAddSite,
        onOpenPanel,
        onOpenExport,
        onToggleEnvPanel,
        onLoadSampleCase,
        savedProjects = [],
        currentProjectId,
        onLoadProject,
        onDuplicateAsPlanB,
        showCheckLines = false,
        setShowCheckLines,
        showHeightRatio = true,
        setShowHeightRatio,
        showWeiLao = false,
        setShowWeiLao,
        showBackyard = true,
        setShowBackyard
    } = appActions;

    const {
        groupedLayers = [],
        normalizedSelectedFloorId,
        isDrawingSite,
        startDrawingSite,
        cancelDrawingSite,
        setFloorConfig,
        setShowFloorDialog,
        onSelectFloor,
        onCloseFloorEdit,
        unitSettings,
        onUpdateUnitSettings
    } = controller || {};

    // 關鍵評估指標
    const metrics = useMemo(() => {
        const baseM2 = finalRes.base || 0;
        const basePing = toPing(baseM2);
        const totalCfaPing = toPing(finalRes.totalCFA || 0);
        const cfaRange = formatRange(totalCfaPing, 0.05, totalCfaPing >= 100 ? 5 : 2);
        const calcFloors = finalRes.calculatedFloors || 0;
        const visualFloors = massingSummary?.visualFloorsAbove || finalRes.floorsAbove || 1;
        const floorsBelow = parseInt(inputs.floorsBelow || 0, 10);
        const floorLow = Math.max(1, Math.floor(calcFloors || visualFloors));
        const floorHigh = Math.max(floorLow, visualFloors);
        const floorDisplay = floorLow < floorHigh ? `${floorLow}–${floorHigh}F` : `${visualFloors}F`;
        const budgetRange = formatRange(
            finalRes.estimatedBudget || 0,
            0.12,
            (finalRes.estimatedBudget || 0) >= 1000 ? 100 : 50
        );
        return { basePing, cfaRange, floorDisplay, floorsBelow, budgetRange, visualFloors };
    }, [finalRes, inputs.floorsBelow, massingSummary]);

    const sunState = useMemo(
        () => computeSunState(sunTime, sunSeason, inputs.northAngle || 0),
        [sunTime, sunSeason, inputs.northAngle]
    );

    // 通知 3D 畫布目前可視區留白（任務 5 自動取景），僅在數值實際變更時觸發避免無限迴圈
    const lastInsetsSigRef = useRef('');
    const onViewportInsetsChange = appActions.onViewportInsetsChange;

    useEffect(() => {
        if (typeof onViewportInsetsChange !== 'function') return;
        let next;
        if (isCompactLandscape) {
            next = {
                top: 48,
                left: 64,
                right: landscapePanelOpen ? 332 : 16,
                bottom: 12
            };
        } else {
            const navH = 56;
            const vh = typeof window !== 'undefined' ? window.innerHeight : 844;
            const sheetPx = sheetHeight === 'peek'
                ? 112
                : sheetHeight === 'half'
                    ? Math.round(vh * 0.45)
                    : Math.round(vh * 0.84);
            next = {
                top: 52,
                left: 12,
                right: 12,
                bottom: navH + sheetPx
            };
        }
        const sig = `${next.top}|${next.right}|${next.bottom}|${next.left}`;
        if (sig !== lastInsetsSigRef.current) {
            lastInsetsSigRef.current = sig;
            onViewportInsetsChange(next);
        }
    }, [isCompactLandscape, landscapePanelOpen, sheetHeight, onViewportInsetsChange]);

    // 切換分頁：點選同一分頁若已在展開態則收合回摘要 peek，否則切換到該分頁並展開至 half
    const handleSelectTab = (tabId) => {
        if (isCompactLandscape) {
            if (activeTab === tabId && landscapePanelOpen) {
                setActiveTab('summary');
            } else {
                setActiveTab(tabId);
                setLandscapePanelOpen(true);
            }
            return;
        }
        if (activeTab === tabId && sheetHeight !== 'peek') {
            setActiveTab('summary');
            setSheetHeight('peek');
        } else {
            setActiveTab(tabId);
            if (sheetHeight === 'peek') setSheetHeight('half');
        }
    };

    const handleCloseToPeek = () => {
        if (isCompactLandscape) {
            if (activeTab !== 'summary') {
                setActiveTab('summary');
            } else {
                setLandscapePanelOpen(false);
            }
            return;
        }
        setActiveTab('summary');
        setSheetHeight('peek');
    };

    const handleCycleHeight = () => {
        if (sheetHeight === 'peek') setSheetHeight('half');
        else if (sheetHeight === 'half') setSheetHeight('full');
        else {
            setActiveTab('summary');
            setSheetHeight('peek');
        }
    };

    const handleTouchStartHandle = (e) => {
        if (e.touches.length !== 1) return;
        dragStartY.current = e.touches[0].clientY;
        setDragOffsetY(0);
    };
    const handleTouchMoveHandle = (e) => {
        if (dragStartY.current === null || e.touches.length !== 1) return;
        const delta = e.touches[0].clientY - dragStartY.current;
        setDragOffsetY(Math.max(-160, Math.min(160, delta)));
    };
    const handleTouchEndHandle = () => {
        if (dragStartY.current === null) return;
        if (dragOffsetY < -36) {
            if (sheetHeight === 'peek') setSheetHeight('half');
            else if (sheetHeight === 'half') setSheetHeight('full');
        } else if (dragOffsetY > 36) {
            if (sheetHeight === 'full') setSheetHeight('half');
            else if (sheetHeight === 'half') {
                setActiveTab('summary');
                setSheetHeight('peek');
            }
        }
        dragStartY.current = null;
        setDragOffsetY(0);
    };

    const handleCopyPlainText = async () => {
        try {
            const text = buildPlainTextSummary({ activeSite, inputs, finalRes, params, massingSummary });
            await navigator.clipboard.writeText(text);
            setCopiedText(true);
            setTimeout(() => setCopiedText(false), 1800);
        } catch {
            setCopiedText(false);
        }
    };

    const isTopDown = viewAngleX <= 5;
    // WCAG AA 對比強化（#5E5951 在暖灰底對比度 ≥ 5.9:1）
    const muted = isDarkMode ? 'text-[#B3ADA3]' : 'text-[#5E5951]';
    const subtleBorder = isDarkMode ? 'border-white/14' : 'border-[#DDD8CE]';
    const surfaceBg = isDarkMode ? 'bg-white/8' : 'bg-[#F4F2EE]';
    const inputCls = `w-full min-h-[44px] px-3 py-2 rounded-xl border ${subtleBorder} bg-transparent text-base font-medium outline-none focus:border-[#2563EB] yra-num`;

    const primaryRoad = (inputs.roads || []).find(r => r.type === 'primary') || (inputs.roads || [])[0];

    /* ── 各分頁面板內部主體（直向 Bottom Sheet 與橫向右側面板共用，保證單一來源） ── */
    const renderSheetBody = () => {
        // A. 摘要展開內容（步驟二 A：可展開計算依據；任務 3：假設可點擊即時重算、方案 A/B 切換、傳給業主與複製方案 B）
        if (activeTab === 'summary') {
            return (
                <div className="space-y-4 pb-2">
                    {/* 可展開的計算依據與假設 */}
                    <CalculationBasisAccordion
                        inputs={inputs}
                        finalRes={finalRes}
                        params={params}
                        isDarkMode={isDarkMode}
                    />

                    {/* 假設區：點擊直接修改即時重算 */}
                    <div className="space-y-2">
                        <div className={`text-xs font-medium ${muted}`}>計算假設（點擊數值可即時修改重算）</div>
                        <div className="grid grid-cols-2 gap-2.5">
                            <label className={`rounded-2xl p-3 border ${subtleBorder} ${surfaceBg} block`}>
                                <span className={`text-xs block ${muted}`}>建蔽率 (%)</span>
                                <input
                                    type="number"
                                    name="coverageRatio"
                                    value={inputs.coverageRatio}
                                    onChange={onInputChange}
                                    className="w-full mt-1 bg-transparent text-base font-medium outline-none focus:text-[#2563EB] yra-num"
                                />
                            </label>
                            <label className={`rounded-2xl p-3 border ${subtleBorder} ${surfaceBg} block`}>
                                <span className={`text-xs block ${muted}`}>容積率 (%)</span>
                                <input
                                    type="number"
                                    name="floorRatio"
                                    value={inputs.floorRatio}
                                    onChange={onInputChange}
                                    className="w-full mt-1 bg-transparent text-base font-medium outline-none focus:text-[#2563EB] yra-num"
                                />
                            </label>
                            <label className={`rounded-2xl p-3 border ${subtleBorder} ${surfaceBg} block`}>
                                <span className={`text-xs block ${muted}`}>前院 / 後院退縮 (m)</span>
                                <div className="flex items-center gap-1 mt-1 min-w-0">
                                    <input
                                        type="number"
                                        name="frontYardDepth"
                                        value={inputs.frontYardDepth}
                                        onChange={onInputChange}
                                        aria-label="前院退縮"
                                        className="w-11 min-w-0 flex-1 bg-transparent text-sm font-medium outline-none focus:text-[#2563EB] yra-num"
                                    />
                                    <span className={`text-xs shrink-0 ${muted}`}>/</span>
                                    <input
                                        type="number"
                                        name="backYardDepth"
                                        value={inputs.backYardDepth}
                                        onChange={onInputChange}
                                        aria-label="後院退縮"
                                        className="w-11 min-w-0 flex-1 bg-transparent text-sm font-medium outline-none focus:text-[#2563EB] yra-num"
                                    />
                                </div>
                            </label>
                            <label className={`rounded-2xl p-3 border ${subtleBorder} ${surfaceBg} block min-w-0`}>
                                <span className={`text-xs block truncate ${muted}`}>一樓 / 標準層高 (m)</span>
                                <div className="flex items-center gap-1 mt-1 min-w-0">
                                    <input
                                        type="number"
                                        step="0.1"
                                        name="floorHeight1F"
                                        value={inputs.floorHeight1F}
                                        onChange={onInputChange}
                                        aria-label="一樓層高"
                                        className="w-11 min-w-0 flex-1 bg-transparent text-sm font-medium outline-none focus:text-[#2563EB] yra-num"
                                    />
                                    <span className={`text-xs shrink-0 ${muted}`}>/</span>
                                    <input
                                        type="number"
                                        step="0.1"
                                        name="floorHeightOther"
                                        value={inputs.floorHeightOther}
                                        onChange={onInputChange}
                                        aria-label="標準層高"
                                        className="w-11 min-w-0 flex-1 bg-transparent text-sm font-medium outline-none focus:text-[#2563EB] yra-num"
                                    />
                                </div>
                            </label>
                        </div>
                    </div>

                    {/* 方案 A / B 切換 */}
                    {!isReadOnlyShare && savedProjects.length > 0 && (
                        <div className="space-y-2">
                            <div className={`text-xs font-medium ${muted}`}>方案切換（自動儲存於本機）</div>
                            <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                                {savedProjects.slice(0, 5).map(p => {
                                    const active = p.id === currentProjectId;
                                    return (
                                        <button
                                            key={p.id}
                                            type="button"
                                            onClick={() => onLoadProject && onLoadProject(p)}
                                            className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-medium shrink-0 transition-colors ${
                                                active
                                                    ? 'bg-[#2563EB] text-white border-[#2563EB]'
                                                    : `${surfaceBg} ${subtleBorder}`
                                            }`}
                                        >
                                            {p.name || '方案 A'} · {formatNum(p.basePing || 0, 1)} 坪
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* 兩個主要行動按鈕（≥44px） */}
                    <div className="grid grid-cols-2 gap-2.5 pt-1">
                        <button
                            type="button"
                            onClick={() => {
                                setActiveTab('export');
                                if (!isCompactLandscape) setSheetHeight('half');
                            }}
                            className="min-h-[48px] px-4 rounded-2xl bg-[#E85D2A] text-white text-sm font-medium flex items-center justify-center gap-2"
                        >
                            <Share2 size={16} />
                            傳給業主
                        </button>
                        <button
                            type="button"
                            onClick={() => onDuplicateAsPlanB && onDuplicateAsPlanB()}
                            className={`min-h-[48px] px-4 rounded-2xl border ${subtleBorder} ${surfaceBg} text-sm font-medium flex items-center justify-center gap-2`}
                        >
                            <CopyPlus size={16} />
                            複製成方案 B
                        </button>
                    </div>
                </div>
            );
        }

        // B. 基地分頁（步驟二 E：吸附開關、復原/重做、常見形狀起手、邊長編輯）
        if (activeTab === 'site') {
            const edgeLengths = getPolygonEdgeLengths(massingSummary?.basePoints || controller?.currentBasePoints);
            const isSnapOn = controller?.isSnapEnabled ?? true;
            return (
                <div className="space-y-4 pb-2">
                    {/* 復原 / 重做 / 智慧吸附控制列 */}
                    <div className="grid grid-cols-3 gap-2">
                        <button
                            type="button"
                            disabled={!appActions.canUndoSite}
                            onClick={() => appActions.onUndoSiteGeom && appActions.onUndoSiteGeom()}
                            className={`min-h-[44px] px-2.5 rounded-2xl border text-xs font-medium flex items-center justify-center gap-1.5 ${surfaceBg} ${subtleBorder} ${!appActions.canUndoSite ? 'opacity-40 cursor-not-allowed' : ''}`}
                        >
                            <Undo2 size={14} /> 復原
                        </button>
                        <button
                            type="button"
                            disabled={!appActions.canRedoSite}
                            onClick={() => appActions.onRedoSiteGeom && appActions.onRedoSiteGeom()}
                            className={`min-h-[44px] px-2.5 rounded-2xl border text-xs font-medium flex items-center justify-center gap-1.5 ${surfaceBg} ${subtleBorder} ${!appActions.canRedoSite ? 'opacity-40 cursor-not-allowed' : ''}`}
                        >
                            <Redo2 size={14} /> 重做
                        </button>
                        <button
                            type="button"
                            onClick={() => controller?.setIsSnapEnabled && controller.setIsSnapEnabled(p => !p)}
                            className={`min-h-[44px] px-2.5 rounded-2xl border text-xs font-medium flex items-center justify-center gap-1.5 ${
                                isSnapOn ? 'bg-[#1A1917] text-white border-[#1A1917]' : `${surfaceBg} ${subtleBorder}`
                            }`}
                        >
                            <Magnet size={14} /> 吸附{isSnapOn ? '開' : '關'}
                        </button>
                    </div>

                    {/* 常見基地形狀一鍵起手（方形 / 長方形 / L 形） */}
                    <div className="space-y-1.5">
                        <div className={`text-xs font-medium ${muted}`}>常見基地形狀起手（保留目前面積）</div>
                        <div className="grid grid-cols-3 gap-2">
                            {[
                                { id: 'square', label: '方形 1:1' },
                                { id: 'rect', label: '長方形 1:1.5' },
                                { id: 'l-shape', label: 'L 形基地' }
                            ].map(sh => (
                                <button
                                    key={sh.id}
                                    type="button"
                                    onClick={() => appActions.onApplyPresetShape && appActions.onApplyPresetShape(sh.id)}
                                    className={`min-h-[44px] px-2 rounded-2xl border text-xs font-medium hover:border-[#2563EB] transition-colors ${surfaceBg} ${subtleBorder}`}
                                >
                                    {sh.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* 邊長直接編輯（公尺 m） */}
                    {edgeLengths.length >= 3 && (
                        <div className="space-y-1.5">
                            <div className={`text-xs font-medium flex items-center gap-1.5 ${muted}`}>
                                <Ruler size={13} /> 各邊長度微調（單位：公尺 m）
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                {edgeLengths.map(edge => (
                                    <label key={edge.index} className={`rounded-xl px-3 py-1.5 border ${subtleBorder} ${surfaceBg} flex items-center justify-between gap-2`}>
                                        <span className={`text-xs shrink-0 ${muted}`}>{edge.label}</span>
                                        <div className="flex items-center gap-1">
                                            <input
                                                type="number"
                                                step="0.5"
                                                min="2"
                                                defaultValue={edge.length}
                                                key={`edge-${edge.index}-${edge.length}`}
                                                onBlur={(e) => {
                                                    const val = parseFloat(e.target.value);
                                                    if (Number.isFinite(val) && Math.abs(val - edge.length) >= 0.05) {
                                                        appActions.onResizeSiteEdge && appActions.onResizeSiteEdge(edge.index, val);
                                                    }
                                                }}
                                                className="w-16 min-h-[36px] bg-transparent text-sm font-medium text-right outline-none focus:text-[#2563EB] yra-num"
                                            />
                                            <span className={`text-xs ${muted}`}>m</span>
                                        </div>
                                    </label>
                                ))}
                            </div>
                        </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                        <button
                            type="button"
                            onClick={() => {
                                handleCloseToPeek();
                                if (isDrawingSite) cancelDrawingSite();
                                else startDrawingSite('current');
                            }}
                            className={`min-h-[46px] px-3 rounded-2xl border text-xs font-medium flex items-center justify-center gap-2 ${
                                isDrawingSite ? 'bg-[#2563EB] text-white border-[#2563EB]' : `${surfaceBg} ${subtleBorder}`
                            }`}
                        >
                            <Pencil size={15} />
                            {isDrawingSite ? '結束繪製' : '點拉線繪基地'}
                        </button>
                        {onOpenCadastralImport && (
                            <button
                                type="button"
                                onClick={() => {
                                    handleCloseToPeek();
                                    onOpenCadastralImport();
                                }}
                                className={`min-h-[46px] px-3 rounded-2xl border text-xs font-medium flex items-center justify-center gap-2 ${surfaceBg} ${subtleBorder}`}
                            >
                                <Upload size={15} />
                                匯入地籍圖
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => {
                                handleCloseToPeek();
                                if (normalizedSelectedFloorId === 'base') onCloseFloorEdit();
                                else onSelectFloor('base');
                            }}
                            className={`min-h-[46px] px-3 rounded-2xl border text-xs font-medium flex items-center justify-center gap-2 ${
                                normalizedSelectedFloorId === 'base' ? 'bg-[#2563EB] text-white border-[#2563EB]' : `${surfaceBg} ${subtleBorder}`
                            }`}
                        >
                            <MapIcon size={15} />
                            調整基地形狀
                        </button>
                        <button
                            type="button"
                            onClick={() => setShowSamples(prev => !prev)}
                            className={`min-h-[46px] px-3 rounded-2xl border text-xs font-medium flex items-center justify-center gap-2 ${
                                showSamples ? 'bg-[#2563EB] text-white border-[#2563EB]' : `${surfaceBg} ${subtleBorder}`
                            }`}
                        >
                            <Sparkles size={15} />
                            載入範例案件
                        </button>
                    </div>

                    {showSamples && (
                        <div className={`rounded-2xl p-2.5 border ${subtleBorder} ${surfaceBg} space-y-2`}>
                            {SAMPLE_PRESETS.map(sp => (
                                <button
                                    key={sp.id}
                                    type="button"
                                    onClick={() => {
                                        onLoadSampleCase && onLoadSampleCase(sp.data);
                                        setShowSamples(false);
                                    }}
                                    className={`w-full min-h-[44px] px-3 py-2 rounded-xl border ${subtleBorder} bg-white/80 dark:bg-black/20 text-left`}
                                >
                                    <div className="text-xs font-bold">{sp.label}</div>
                                    <div className={`text-xs ${muted}`}>{sp.desc}</div>
                                </button>
                            ))}
                        </div>
                    )}

                    <div className="space-y-2.5">
                        <div>
                            <label className={`text-xs block mb-1 ${muted}`}>行政區</label>
                            <input
                                type="text"
                                name="district"
                                value={inputs.district || ''}
                                onChange={onInputChange}
                                placeholder="例：南投縣中興新村"
                                className={inputCls}
                            />
                        </div>
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <span className={`text-xs ${muted}`}>地號與面積 (㎡)</span>
                                <button
                                    type="button"
                                    onClick={onAddLot}
                                    className="min-h-[36px] px-2 text-xs font-medium text-[#2563EB] flex items-center gap-1"
                                >
                                    <Plus size={14} /> 新增地號
                                </button>
                            </div>
                            {lots.map(l => (
                                <div key={l.id} className="grid grid-cols-[1fr_104px] gap-2">
                                    <input
                                        type="text"
                                        placeholder="例：中興段 128 地號"
                                        value={l.lot === '___段___地號' ? '' : l.lot}
                                        onChange={(e) => onUpdateLot(l.id, 'lot', e.target.value)}
                                        className={inputCls}
                                    />
                                    <input
                                        type="number"
                                        placeholder="㎡"
                                        value={l.area}
                                        onChange={(e) => onUpdateLot(l.id, 'area', e.target.value)}
                                        className={`${inputCls} text-right`}
                                    />
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* 多基地切換 */}
                    <div className="flex flex-wrap gap-2 pt-1">
                        {sites.map((s, idx) => (
                            <button
                                key={s.id}
                                type="button"
                                onClick={() => onSwitchSite && onSwitchSite(idx)}
                                className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-medium ${
                                    idx === activeSiteIndex ? 'bg-[#2563EB] text-white border-[#2563EB]' : `${surfaceBg} ${subtleBorder}`
                                }`}
                            >
                                {s.name}
                            </button>
                        ))}
                        <button
                            type="button"
                            onClick={() => onOpenAddSite && onOpenAddSite()}
                            className={`min-h-[44px] px-3.5 rounded-xl border border-dashed ${subtleBorder} text-xs font-medium flex items-center gap-1`}
                        >
                            <Plus size={14} /> 新增基地
                        </button>
                    </div>
                </div>
            );
        }

        // C. 法規分頁（步驟二 D：使用分區選單自動帶入建蔽/容積＋已覆寫標記、無重複之清晰開關＋白話說明）
        if (activeTab === 'reg') {
            const overrideInfo = isRatioOverridden(inputs.zoneType, inputs.coverageRatio, inputs.floorRatio);
            const handleZoneSelect = (nextZone) => {
                onInputChange && onInputChange({ target: { name: 'zoneType', value: nextZone } });
                const preset = findZoningPreset(nextZone);
                if (preset) {
                    onInputChange && onInputChange({ target: { name: 'coverageRatio', value: preset.coverageRatio } });
                    onInputChange && onInputChange({ target: { name: 'floorRatio', value: preset.floorRatio } });
                }
            };

            const isHeightOn = Boolean(showCheckLines && showHeightRatio);
            const isWeiLaoOn = Boolean(showCheckLines && showWeiLao);
            const isBackyardOn = Boolean(showCheckLines && showBackyard);

            const toggleCheckItem = (key) => {
                const nextH = key === 'height' ? !isHeightOn : isHeightOn;
                const nextW = key === 'weilao' ? !isWeiLaoOn : isWeiLaoOn;
                const nextB = key === 'backyard' ? !isBackyardOn : isBackyardOn;
                setShowHeightRatio && setShowHeightRatio(nextH);
                setShowWeiLao && setShowWeiLao(nextW);
                setShowBackyard && setShowBackyard(nextB);
                setShowCheckLines && setShowCheckLines(nextH || nextW || nextB);
            };

            const checkItems = [
                {
                    key: 'height',
                    label: '高度比限制面（臨路側）',
                    desc: '從面前道路對側往內 1:1.5 斜率，限制臨路側最高建築高度。',
                    checked: isHeightOn
                },
                {
                    key: 'weilao',
                    label: '危老高度檢討（1:5）',
                    desc: '依危老條例放寬路心高度檢討斜率，評估老屋重建高度彈性。',
                    checked: isWeiLaoOn
                },
                {
                    key: 'backyard',
                    label: '後院退縮檢討線（背側）',
                    desc: '檢討建築背面與鄰地間距，確保後院採光通風符合規定。',
                    checked: isBackyardOn
                }
            ];

            return (
                <div className="space-y-4 pb-2">
                    {/* 使用分區選單（自動帶入建蔽與容積） */}
                    <div>
                        <label className={`text-xs block mb-1 ${muted}`}>土地使用分區（選擇後自動帶入法定比例）</label>
                        <select
                            value={findZoningPreset(inputs.zoneType) ? inputs.zoneType : '__custom__'}
                            onChange={(e) => {
                                if (e.target.value !== '__custom__') handleZoneSelect(e.target.value);
                            }}
                            className={inputCls}
                        >
                            {TAIWAN_ZONING_PRESETS.map(z => (
                                <option key={z.value} value={z.value}>
                                    {z.label}（建蔽 {z.coverageRatio}% / 容積 {z.floorRatio}%）
                                </option>
                            ))}
                            {!findZoningPreset(inputs.zoneType) && (
                                <option value="__custom__">{inputs.zoneType || '自訂分區'}</option>
                            )}
                        </select>
                    </div>

                    {/* 建蔽率 / 容積率（支援手動覆寫並標示「已覆寫」） */}
                    <div className="grid grid-cols-2 gap-2.5">
                        <div>
                            <div className="flex items-center justify-between mb-1">
                                <label className={`text-xs ${muted}`}>建蔽率 (%)</label>
                                {overrideInfo.coverage && (
                                    <button
                                        type="button"
                                        onClick={() => onInputChange && onInputChange({ target: { name: 'coverageRatio', value: overrideInfo.preset.coverageRatio } })}
                                        className="text-xs font-medium text-[#E85D2A] hover:underline"
                                        title="點擊還原分區預設值"
                                    >
                                        已覆寫 · 還原
                                    </button>
                                )}
                            </div>
                            <input type="number" name="coverageRatio" value={inputs.coverageRatio} onChange={onInputChange} className={inputCls} />
                        </div>
                        <div>
                            <div className="flex items-center justify-between mb-1">
                                <label className={`text-xs ${muted}`}>容積率 (%)</label>
                                {overrideInfo.floor && (
                                    <button
                                        type="button"
                                        onClick={() => onInputChange && onInputChange({ target: { name: 'floorRatio', value: overrideInfo.preset.floorRatio } })}
                                        className="text-xs font-medium text-[#E85D2A] hover:underline"
                                        title="點擊還原分區預設值"
                                    >
                                        已覆寫 · 還原
                                    </button>
                                )}
                            </div>
                            <input type="number" name="floorRatio" value={inputs.floorRatio} onChange={onInputChange} className={inputCls} />
                        </div>
                        {primaryRoad && (
                            <div className="col-span-2">
                                <label className={`text-xs block mb-1 ${muted}`}>面前主要路寬 (m)</label>
                                <input
                                    type="number"
                                    value={primaryRoad.width}
                                    onChange={(e) => onUpdateRoad && onUpdateRoad(primaryRoad.id, 'width', e.target.value)}
                                    className={inputCls}
                                />
                            </div>
                        )}
                    </div>

                    {/* 三項獨立檢討開關（無重複總開關，每項附白話說明） */}
                    <div className="space-y-2">
                        <div className={`text-xs font-medium ${muted}`}>3D 法規限制面與檢討線</div>
                        {checkItems.map(item => (
                            <button
                                key={item.key}
                                type="button"
                                role="switch"
                                aria-checked={item.checked}
                                onClick={() => toggleCheckItem(item.key)}
                                className={`w-full min-h-[56px] px-3.5 py-2.5 rounded-2xl border text-left flex items-center justify-between gap-3 transition-colors ${
                                    item.checked
                                        ? 'border-[#2563EB] bg-[#2563EB]/5'
                                        : `${surfaceBg} ${subtleBorder}`
                                }`}
                            >
                                <div className="min-w-0">
                                    <div className="text-sm font-medium">{item.label}</div>
                                    <div className={`text-xs mt-0.5 leading-snug ${muted}`}>{item.desc}</div>
                                </div>
                                <span
                                    className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                                        item.checked ? 'bg-[#2563EB] justify-end' : 'bg-[#C9C3B8] justify-start'
                                    }`}
                                >
                                    <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
                                </span>
                            </button>
                        ))}
                    </div>
                </div>
            );
        }

        // D. 量體分頁（含步驟二 F：保守 / 標準 / 極限三方案左右滑動比較）
        if (activeTab === 'massing') {
            return (
                <div className="space-y-4 pb-2">
                    <DesignOptionsCarousel
                        inputs={inputs}
                        finalRes={finalRes}
                        params={params}
                        isDarkMode={isDarkMode}
                        onApplyOption={appActions.onApplyDesignOption}
                    />
                    <div className="grid grid-cols-2 gap-2">
                        <button
                            type="button"
                            onClick={() => {
                                setFloorConfig({
                                    above: Math.max(1, parseInt(controller?.floorsAboveValue || inputs.floorsAbove || '1', 10)),
                                    below: Math.max(0, parseInt(inputs.floorsBelow || '0', 10))
                                });
                                setShowFloorDialog(true);
                            }}
                            className={`min-h-[46px] px-3 rounded-2xl border text-xs font-medium flex items-center justify-center gap-2 ${surfaceBg} ${subtleBorder}`}
                        >
                            <SlidersHorizontal size={15} />
                            樓層數配置
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                const firstFloorGroup = (groupedLayers || []).find(g => g.id !== 'base' && g.id !== 'excavation');
                                const currentTarget = (normalizedSelectedFloorId && normalizedSelectedFloorId !== 'base' && normalizedSelectedFloorId !== 'excavation' && !/^B\d+$/.test(normalizedSelectedFloorId))
                                    ? normalizedSelectedFloorId
                                    : (unitSettings?.target ? unitSettings.target.split('-')[0] : (firstFloorGroup ? firstFloorGroup.id : '1F'));
                                onUpdateUnitSettings && onUpdateUnitSettings(prev => ({
                                    ...prev,
                                    enabled: !prev.enabled,
                                    target: currentTarget
                                }));
                            }}
                            className={`min-h-[46px] px-3 rounded-2xl border text-xs font-medium flex items-center justify-center gap-2 ${
                                unitSettings?.enabled ? 'bg-[#2563EB] text-white border-[#2563EB]' : `${surfaceBg} ${subtleBorder}`
                            }`}
                        >
                            <LayoutDashboard size={15} />
                            分戶分割
                        </button>
                    </div>

                    <div className="space-y-2">
                        <div className={`text-xs ${muted}`}>點選樓層於 3D 直接編輯平面</div>
                        <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                            {groupedLayers.map(group => {
                                const isSel = normalizedSelectedFloorId === group.id;
                                const totalFloorArea = group.units.reduce((sum, u) => sum + (u.realArea || 0), 0);
                                return (
                                    <button
                                        key={group.id}
                                        type="button"
                                        onClick={() => {
                                            handleCloseToPeek();
                                            if (isSel) onCloseFloorEdit();
                                            else onSelectFloor(group.id);
                                        }}
                                        className={`min-h-[52px] min-w-[76px] px-3 py-1.5 rounded-2xl border shrink-0 flex flex-col items-start justify-center ${
                                            isSel ? 'bg-[#2563EB] text-white border-[#2563EB]' : `${surfaceBg} ${subtleBorder}`
                                        }`}
                                    >
                                        <span className="text-xs font-bold">{group.id}</span>
                                        <span className="text-xs opacity-75 yra-num">{formatNum(toPing(totalFloorArea), 1)} 坪</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>
            );
        }

        // E. 環境（日照）分頁（任務 4 瘦身版：單欄三區塊 + 摺疊進階，所有字級 ≥12px）
        if (activeTab === 'env') {
            return (
                <div className="space-y-4 pb-2">
                    {/* 區塊 1：節氣三段按鈕 */}
                    <div className="space-y-1.5">
                        <div className={`text-xs font-medium ${muted}`}>節氣</div>
                        <div className={`grid grid-cols-3 gap-1.5 p-1 rounded-2xl ${surfaceBg}`}>
                            {SEASONS.map(s => {
                                const active = sunSeason === s.key;
                                return (
                                    <button
                                        key={s.key}
                                        type="button"
                                        onClick={() => setSunSeason && setSunSeason(s.key)}
                                        className={`min-h-[44px] rounded-xl text-xs font-medium transition-colors ${
                                            active
                                                ? 'bg-[#2563EB] text-white'
                                                : `${muted} hover:text-[#171614]`
                                        }`}
                                    >
                                        {s.label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* 區塊 2：時間滑桿（06:00–18:00）+ 即時時間與仰角 + 播放日照 */}
                    <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <div className="text-sm font-medium yra-num">
                                {formatSunClock(sunTime)}
                                <span className={`text-xs ml-2 ${muted}`}>
                                    仰角 {Math.max(0, sunState.altDeg).toFixed(0)}°
                                </span>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsSunPlaying && setIsSunPlaying(p => !p)}
                                className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 ${
                                    isSunPlaying
                                        ? 'bg-[#2563EB] text-white border-[#2563EB]'
                                        : `${surfaceBg} ${subtleBorder}`
                                }`}
                            >
                                {isSunPlaying ? <Pause size={14} /> : <Play size={14} />}
                                {isSunPlaying ? '暫停' : '播放日照'}
                            </button>
                        </div>
                        <input
                            type="range"
                            min="6"
                            max="18"
                            step="0.25"
                            value={Math.max(6, Math.min(18, sunTime))}
                            onChange={(e) => {
                                setIsSunPlaying && setIsSunPlaying(false);
                                setSunTime && setSunTime(parseFloat(e.target.value));
                            }}
                            className="w-full h-2 accent-[#2563EB] cursor-pointer"
                            aria-label="日照時間滑桿"
                        />
                        <div className={`flex justify-between text-xs yra-num ${muted}`}>
                            <span>06:00</span>
                            <span>12:00</span>
                            <span>18:00</span>
                        </div>
                    </div>

                    {/* 區塊 3：日照對比全寬按鈕（同一面板內顯示 9:00 / 12:00 / 15:00 三張快照） */}
                    <div className="space-y-2.5">
                        <button
                            type="button"
                            onClick={() => setShowSunCompareInline(prev => !prev)}
                            className={`w-full min-h-[46px] px-4 rounded-2xl border text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
                                showSunCompareInline
                                    ? 'bg-[#2563EB] text-white border-[#2563EB]'
                                    : 'bg-[#171614] text-white border-[#171614]'
                            }`}
                        >
                            <Sun size={16} />
                            {showSunCompareInline ? '收合日照對比快照' : '日照對比（09:00 / 12:00 / 15:00）'}
                        </button>

                        {showSunCompareInline && (
                            <div className="grid grid-cols-3 gap-2">
                                {[9, 12, 15].map(hr => {
                                    const active = Math.abs(sunTime - hr) < 0.6;
                                    return (
                                        <button
                                            key={hr}
                                            type="button"
                                            onClick={() => {
                                                setIsSunPlaying && setIsSunPlaying(false);
                                                setSunTime && setSunTime(hr);
                                                setAoMode && setAoMode(true);
                                            }}
                                            className={`rounded-2xl p-1.5 border text-center transition-colors ${
                                                active
                                                    ? 'border-[#2563EB] ring-2 ring-[#2563EB]/20'
                                                    : subtleBorder
                                            }`}
                                        >
                                            <div className="aspect-square rounded-xl overflow-hidden">
                                                <SunShadowMiniSvg
                                                    basePoints={massingSummary?.basePoints}
                                                    buildingHeight={massingSummary?.totalHeight || finalRes.buildingHeight || 15}
                                                    season={sunSeason}
                                                    hour={hr}
                                                    northAngle={inputs.northAngle || 0}
                                                    size={110}
                                                />
                                            </div>
                                            <div className="text-xs font-medium yra-num mt-1">
                                                {String(hr).padStart(2, '0')}:00
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* 摺疊「進階」區（預設收合：基地北向、白模 AO、2D/3D、臨地顯示） */}
                    <div className={`rounded-2xl border ${subtleBorder} overflow-hidden`}>
                        <button
                            type="button"
                            onClick={() => setShowEnvAdvanced(prev => !prev)}
                            className={`w-full min-h-[44px] px-3.5 flex items-center justify-between text-xs font-medium ${surfaceBg}`}
                        >
                            <span>進階（基地北向、白模 AO、視角）</span>
                            {showEnvAdvanced ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                        </button>
                        {showEnvAdvanced && (
                            <div className="p-3.5 space-y-3">
                                <div className="space-y-1">
                                    <div className="flex justify-between text-xs">
                                        <span className={muted}>基地北向角度</span>
                                        <span className="font-medium yra-num">{(inputs.northAngle || 0).toFixed(0)}°</span>
                                    </div>
                                    <input
                                        type="range"
                                        min="0"
                                        max="360"
                                        step="5"
                                        value={inputs.northAngle || 0}
                                        onChange={(e) => appActions.onUpdateNorthAngle && appActions.onUpdateNorthAngle(parseFloat(e.target.value))}
                                        className="w-full accent-[#2563EB]"
                                    />
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setAoMode && setAoMode(v => !v)}
                                        className={`min-h-[44px] px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 ${
                                            aoMode ? 'bg-[#2563EB] text-white border-[#2563EB]' : `${surfaceBg} ${subtleBorder}`
                                        }`}
                                    >
                                        <Box size={14} /> 白模 AO
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => onToggleTopDownView && onToggleTopDownView()}
                                        className={`min-h-[44px] px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 ${
                                            isTopDown ? 'bg-[#2563EB] text-white border-[#2563EB]' : `${surfaceBg} ${subtleBorder}`
                                        }`}
                                    >
                                        <Compass size={14} /> {isTopDown ? '3D 視角' : '2D 俯視'}
                                    </button>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => onToggleEnvPanel && onToggleEnvPanel()}
                                    className={`w-full min-h-[44px] px-3 rounded-xl border text-xs font-medium ${surfaceBg} ${subtleBorder}`}
                                >
                                    臨地與鄰房模擬設定
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            );
        }

        // F. 輸出分頁
        return (
            <div className="space-y-2.5 pb-2">
                <button
                    type="button"
                    onClick={() => onOpenExport && onOpenExport()}
                    className="w-full min-h-[48px] px-4 rounded-2xl bg-[#E85D2A] text-white text-sm font-medium flex items-center justify-center gap-2"
                >
                    <Share2 size={16} />
                    產生 LINE 長圖 / 唯讀連結 / A4 PDF
                </button>
                <div className="grid grid-cols-2 gap-2">
                    <button
                        type="button"
                        onClick={handleCopyPlainText}
                        className={`min-h-[46px] px-3 rounded-2xl border text-xs font-medium flex items-center justify-center gap-1.5 ${surfaceBg} ${subtleBorder}`}
                    >
                        {copiedText ? <Check size={15} className="text-[#E85D2A]" /> : <Copy size={15} />}
                        {copiedText ? '已複製文字' : '複製文字摘要'}
                    </button>
                    <button
                        type="button"
                        onClick={() => onOpenPanel && onOpenPanel('results')}
                        className={`min-h-[46px] px-3 rounded-2xl border text-xs font-medium flex items-center justify-center gap-1.5 ${surfaceBg} ${subtleBorder}`}
                    >
                        <FileText size={15} />
                        詳細計算表
                    </button>
                </div>
            </div>
        );
    };

    /* ── 結果摘要卡（任務 3 Peek 排版：直向收合態 / 橫向右側頂部共用） ── */
    const renderSummaryHeader = () => (
        <div className="px-4 pt-2 pb-2.5">
            {/* 第一行：基地 A · 99.34 坪 (14px, 500) + 右側「概估」與展開箭頭 (≥44px) */}
            <div className="flex items-center justify-between gap-2">
                <div className="text-[14px] font-medium truncate yra-num">
                    {activeSite?.name || '基地 A'} · {formatNum(metrics.basePing, 2)} 坪
                </div>
                <div className="flex items-center gap-1 shrink-0">
                    <span className={`text-xs ${muted}`}>概估</span>
                    <button
                        type="button"
                        onClick={() => {
                            if (isCompactLandscape) {
                                setLandscapePanelOpen(prev => !prev);
                            } else if (sheetHeight === 'peek') {
                                setSheetHeight('half');
                            } else {
                                handleCloseToPeek();
                            }
                        }}
                        className="w-11 h-11 -my-2 -mr-2 flex items-center justify-center rounded-xl hover:bg-black/5"
                        aria-label={sheetHeight === 'peek' ? '展開摘要細節' : '收合面板'}
                    >
                        {sheetHeight === 'peek' ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                    </button>
                </div>
            </div>

            {/* 第二行：三欄配置（標籤 12px 灰、數字 16–20px/500、單位 12px；造價為唯一橘色數字） */}
            <div className="grid grid-cols-[1.12fr_0.56fr_1.32fr] gap-1.5 mt-1.5 min-w-0">
                <div className="min-w-0">
                    <div className={`text-xs truncate ${muted}`}>可建樓地板</div>
                    <div className={`${isCompactLandscape ? 'text-[15px]' : 'text-[18px] min-[390px]:text-[20px]'} font-medium leading-tight yra-num mt-0.5 whitespace-nowrap`}>
                        {metrics.cfaRange}
                        <span className={`text-xs font-normal ml-0.5 ${muted}`}>坪</span>
                    </div>
                </div>
                <div className="min-w-0">
                    <div className={`text-xs truncate ${muted}`}>層數</div>
                    <div className={`${isCompactLandscape ? 'text-[15px]' : 'text-[18px] min-[390px]:text-[20px]'} font-medium leading-tight yra-num mt-0.5 whitespace-nowrap`}>
                        {metrics.floorDisplay}
                    </div>
                </div>
                <div className="min-w-0">
                    <div className={`text-xs truncate ${muted}`}>概估造價</div>
                    <div className={`${isCompactLandscape ? 'text-[15px]' : 'text-[18px] min-[390px]:text-[20px]'} font-medium leading-tight text-[#E85D2A] yra-num mt-0.5 whitespace-nowrap`}>
                        {metrics.budgetRange}
                        <span className="text-xs font-normal ml-0.5 text-[#767168]">萬</span>
                    </div>
                </div>
            </div>

            {/* 第三行：單獨一行 12px 灰字（明列地下室口徑與免責） */}
            <div className={`text-xs mt-1.5 truncate ${muted}`}>
                {metrics.floorsBelow > 0
                    ? `造價含地下 B${metrics.floorsBelow}（約 ${formatNum(toPing(finalRes.totalBasementArea || 0), 0)} 坪）· 概估，非正式法規審查`
                    : '概估，非正式法規審查'}
            </div>
        </div>
    );

    const tabTitle = activeTab === 'site'
        ? '基地'
        : activeTab === 'reg'
            ? '法規'
            : activeTab === 'massing'
                ? '量體'
                : activeTab === 'env'
                    ? '環境與日照'
                    : activeTab === 'export'
                        ? '輸出與分享'
                        : '評估摘要';

    /* =========================================================================
     * 橫向模式（844×390 等 compact landscape）：左側窄欄導覽 (60px) + 右側面板
     * 絕不旋轉任何文字！
     * ========================================================================= */
    if (isCompactLandscape) {
        return (
            <>
                {/* 左側固定窄欄導覽（寬 60px ≤ 64px，圖示 + 12px 水平文字） */}
                <nav
                    aria-label="橫向主要導覽"
                    className="fixed left-0 top-0 bottom-0 w-[60px] z-[60] yra-card rounded-none border-y-0 border-l-0 flex flex-col justify-center gap-1 py-2 pl-safe no-print no-context-menu"
                    onClick={(e) => e.stopPropagation()}
                    onPointerDown={(e) => e.stopPropagation()}
                >
                    {NAV_TABS.map(tab => {
                        const Icon = tab.icon;
                        const active = activeTab === tab.id && landscapePanelOpen;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => handleSelectTab(tab.id)}
                                className={`min-h-[48px] w-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                                    active ? 'text-[#2563EB] font-bold' : muted
                                }`}
                                aria-label={tab.label}
                            >
                                <Icon size={18} strokeWidth={active ? 2.4 : 1.9} />
                                <span className="text-xs leading-none">{tab.label}</span>
                            </button>
                        );
                    })}
                </nav>

                {/* 右側摘要／分頁面板（寬 324px，可收合，無內部水平捲動） */}
                {landscapePanelOpen ? (
                    <aside
                        className="fixed right-2 top-12 bottom-2 w-[324px] max-w-[44vw] z-[58] yra-card rounded-2xl flex flex-col overflow-hidden pr-safe no-print no-context-menu"
                        onClick={(e) => e.stopPropagation()}
                        onPointerDown={(e) => e.stopPropagation()}
                    >
                        {activeTab === 'summary' ? (
                            <div className="flex flex-col h-full overflow-hidden">
                                <div className={`border-b ${subtleBorder} shrink-0`}>
                                    {renderSummaryHeader()}
                                </div>
                                <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 py-3">
                                    {renderSheetBody()}
                                </div>
                            </div>
                        ) : (
                            <div className="flex flex-col h-full overflow-hidden">
                                <div className={`px-4 py-2 border-b ${subtleBorder} flex items-center justify-between shrink-0`}>
                                    <span className="text-sm font-medium">{tabTitle}</span>
                                    <button
                                        type="button"
                                        onClick={handleCloseToPeek}
                                        className="w-11 h-11 -my-2 -mr-2 flex items-center justify-center rounded-xl hover:bg-black/5"
                                        aria-label="返回摘要"
                                    >
                                        <X size={18} />
                                    </button>
                                </div>
                                <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 py-3">
                                    {renderSheetBody()}
                                </div>
                            </div>
                        )}
                    </aside>
                ) : (
                    <button
                        type="button"
                        onClick={() => setLandscapePanelOpen(true)}
                        className="fixed right-3 bottom-3 z-[58] min-h-[44px] px-3.5 yra-card rounded-2xl text-xs font-medium flex items-center gap-2 no-print no-context-menu"
                    >
                        <span>{activeSite?.name || '基地 A'}</span>
                        <span className="text-[#E85D2A] yra-num">{metrics.budgetRange} 萬</span>
                    </button>
                )}
            </>
        );
    }

    /* =========================================================================
     * 直向模式（390×844 / 360×800）：
     * 底部固定導覽列（56px）→ 單一底部面板（peek / half / full）→ 3D 視窗
     * ========================================================================= */
    const sheetMaxH = sheetHeight === 'peek'
        ? 'auto'
        : sheetHeight === 'half'
            ? '45dvh'
            : '84dvh';

    return (
        <>
            {/* 單一底部面板（位於 56px 底部導覽列正上方；鍵盤彈出時自動抬升避開遮擋） */}
            <section
                aria-label="評估面板"
                className="fixed left-0 right-0 z-[58] pointer-events-auto no-print no-context-menu transition-all duration-200 ease-out"
                style={{
                    bottom: keyboardInset > 0
                        ? `${keyboardInset}px`
                        : 'calc(56px + env(safe-area-inset-bottom, 0px))',
                    transform: dragOffsetY !== 0 ? `translateY(${dragOffsetY * 0.35}px)` : 'translateY(0)'
                }}
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
            >
                <div
                    className="yra-card rounded-t-3xl rounded-b-none border-x-0 border-b-0 flex flex-col overflow-hidden"
                    style={{
                        height: sheetHeight === 'peek' ? 'auto' : sheetMaxH,
                        maxHeight: '84dvh'
                    }}
                >
                    {/* 頂部拖曳把手（支援拖曳與點擊循環切換高度） */}
                    <div
                        className="pt-2 pb-1 flex justify-center cursor-pointer select-none touch-none shrink-0"
                        onTouchStart={handleTouchStartHandle}
                        onTouchMove={handleTouchMoveHandle}
                        onTouchEnd={handleTouchEndHandle}
                        onClick={handleCycleHeight}
                        role="button"
                        aria-label="調整面板高度"
                    >
                        <div className="w-10 h-1 rounded-full bg-[#C9C3B8]" />
                    </div>

                    {/* 標題與收合態摘要 / 分頁標題列 */}
                    {sheetHeight === 'peek' || activeTab === 'summary' ? (
                        <div className={sheetHeight !== 'peek' ? `border-b ${subtleBorder} shrink-0` : 'shrink-0'}>
                            {renderSummaryHeader()}
                        </div>
                    ) : (
                        <div className={`px-4 pb-2 border-b ${subtleBorder} flex items-center justify-between shrink-0`}>
                            <span className="text-sm font-medium">{tabTitle}</span>
                            <button
                                type="button"
                                onClick={handleCloseToPeek}
                                className="w-11 h-11 -my-2 -mr-2 flex items-center justify-center rounded-xl hover:bg-black/5"
                                aria-label="關閉面板"
                            >
                                <X size={18} />
                            </button>
                        </div>
                    )}

                    {/* 展開後的捲動內容（peek 狀態不顯示，確保 3D 可見高度 ≥55%） */}
                    {sheetHeight !== 'peek' && (
                        <div className="flex-1 overflow-y-auto px-4 py-3">
                            {renderSheetBody()}
                        </div>
                    )}
                </div>
            </section>

            {/* 底部固定導覽列（固定 56px + safe-area-bottom，5 分頁，最小 12px，觸控區 ≥44px） */}
            <nav
                aria-label="主要功能導覽"
                className="fixed bottom-0 left-0 right-0 z-[60] yra-card rounded-none border-x-0 border-b-0 pb-safe no-print no-context-menu"
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
            >
                <div className="h-[56px] grid grid-cols-5 items-center">
                    {NAV_TABS.map(tab => {
                        const Icon = tab.icon;
                        const active = activeTab === tab.id && sheetHeight !== 'peek';
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => handleSelectTab(tab.id)}
                                className={`min-h-[48px] min-w-[44px] h-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                                    active ? 'text-[#2563EB] font-medium' : muted
                                }`}
                                aria-label={tab.label}
                                aria-pressed={active}
                            >
                                <Icon size={18} strokeWidth={active ? 2.3 : 1.8} />
                                <span className="text-xs leading-none">{tab.label}</span>
                            </button>
                        );
                    })}
                </div>
            </nav>
        </>
    );
};

export default UnifiedMobileSheet;
