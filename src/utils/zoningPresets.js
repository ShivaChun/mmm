/**
 * 台灣常見都市計畫與非都市土地使用分區基準（供前期自地自建快速評估自動帶入）
 * 實際數值仍以各縣市土地使用分區管制要點為準
 */
export const TAIWAN_ZONING_PRESETS = [
    { value: '住宅區', label: '住宅區（一般）', coverageRatio: 50, floorRatio: 150, note: '常見鄉鎮與一般住宅區' },
    { value: '第一種住宅區', label: '第一種住宅區（住一）', coverageRatio: 50, floorRatio: 120, note: '低密度獨棟透天住宅區' },
    { value: '第二種住宅區', label: '第二種住宅區（住二）', coverageRatio: 60, floorRatio: 180, note: '中低密度透天／電梯別墅' },
    { value: '第三種住宅區', label: '第三種住宅區（住三）', coverageRatio: 55, floorRatio: 225, note: '都會區常見住宅區' },
    { value: '商業區', label: '商業區（一般）', coverageRatio: 80, floorRatio: 320, note: '高強度商住混合區' },
    { value: '甲種建築用地', label: '甲種建築用地（非都）', coverageRatio: 60, floorRatio: 240, note: '非都市土地一般農業區建地' },
    { value: '乙種建築用地', label: '乙種建築用地（非都）', coverageRatio: 60, floorRatio: 240, note: '非都市土地鄉村區建地' },
    { value: '丙種建築用地', label: '丙種建築用地（非都）', coverageRatio: 40, floorRatio: 120, note: '非都市土地山坡地保育區建地' }
];

export function findZoningPreset(zoneType) {
    if (!zoneType) return null;
    return TAIWAN_ZONING_PRESETS.find(z => z.value === zoneType) || null;
}

export function isRatioOverridden(zoneType, coverageRatio, floorRatio) {
    const preset = findZoningPreset(zoneType);
    if (!preset) return { coverage: false, floor: false, preset: null };
    return {
        coverage: Number(coverageRatio) !== preset.coverageRatio,
        floor: Number(floorRatio) !== preset.floorRatio,
        preset
    };
}
