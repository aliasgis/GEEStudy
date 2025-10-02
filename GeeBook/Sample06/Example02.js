/************************************************************
 * 산사태 위험지도(연속 지수) — 경사 + ΔNDVI + ΔNDMI(MODIS) + |ΔVV|(S1)
 * 기본 ROI: 대구+경북(행정결합)  |  빠른 미리보기 렌더 적용(타임아웃 방지)
 ************************************************************/

/* 0) 파라미터 */
var CFG = {
  // 산불 전후 기간(예시: 2025 경북 산불)
  pre:  {start:'2025-03-01', end:'2025-03-21'},
  post: {start:'2025-03-26', end:'2025-04-10'},
  // Sentinel-1 변화 비교 기준일(강우/사건 직후)
  s1:   {end:'2025-09-05', preDays:14, postDays:14},
  // 가중치(합=1 권장)
  w: {slope:0.30, ndvi:0.30, ndmi:0.20, s1:0.20},
  // 표시·벡터화 스케일
  quickScale: 150,     // 미리보기 렌더 해상도(120~250m 권장)
  s2Scale: 20,         // S2 연산 스케일
  s1Scale: 20,         // S1 연산 스케일
  modisScale: 500,     // MODIS MOD09A1
  demScale: 30,        // SRTM
  candidatePct: 85     // 위험지수 상위 p%를 후보 레이어로 표시
};

/* 1) ROI: 대구+경북 결합 (원하면 바꾸세요) */
var gaul = ee.FeatureCollection("FAO/GAUL/2015/level1");
var gb   = gaul.filter(ee.Filter.eq('ADM1_NAME','Kyongsangbuk-do'));
var dg   = gaul.filter(ee.Filter.eq('ADM1_NAME','Taegu'));
var ROI  = gb.geometry().union(dg.geometry());
Map.centerObject(ROI, 8);
Map.addLayer(ee.Feature(ROI), {color:'red'}, '대구+경북 경계', false);

/* 2) 공통 유틸 */
function pctNorm(img, roi, scale){
  var v = img.rename('v');
  var pct = v.reduceRegion({
    reducer: ee.Reducer.percentile([2,98]),
    geometry: roi, scale: scale, maxPixels: 1e13, tileScale: 2, bestEffort:true
  });
  var mm = v.reduceRegion({
    reducer: ee.Reducer.minMax(),
    geometry: roi, scale: scale, maxPixels: 1e13, tileScale: 2, bestEffort:true
  });
  var p2  = ee.Number(ee.Dictionary(pct).get('v_p2',  ee.Dictionary(mm).get('v_min', 0)));
  var p98 = ee.Number(ee.Dictionary(pct).get('v_p98', ee.Dictionary(mm).get('v_max', 1)));
  return v.subtract(p2).divide(p98.subtract(p2).max(1e-6)).clamp(0,1);
}
function maskS2srSCL(img){
  var s = img.select('SCL');
  var m = s.neq(3).and(s.neq(8)).and(s.neq(9)).and(s.neq(10)).and(s.neq(11));
  return img.updateMask(m).copyProperties(img, img.propertyNames());
}
function s2Composite(start, end, roi){
  var base = ee.ImageCollection('COPERNICUS/S2_SR')
    .filterBounds(roi).filterDate(start,end)
    .filter(ee.Filter.lte('CLOUDY_PIXEL_PERCENTAGE', 60))
    .map(maskS2srSCL);
  var med  = base.median().select(['B8','B4','SCL']).clip(roi);
  var have = base.size().gt(0);

  // 기간 자동 확장(±15일)
  var base2 = ee.ImageCollection('COPERNICUS/S2_SR')
    .filterBounds(roi)
    .filterDate(ee.Date(start).advance(-15,'day'), ee.Date(end).advance(15,'day'))
    .filter(ee.Filter.lte('CLOUDY_PIXEL_PERCENTAGE', 60))
    .map(maskS2srSCL);
  var med2  = base2.median().select(['B8','B4','SCL']).clip(roi);
  var have2 = base2.size().gt(0);

  var dummy = ee.Image.cat(
    ee.Image(0).rename('B8'), ee.Image(0).rename('B4'), ee.Image(0).rename('SCL')
  ).updateMask(ee.Image(0)).clip(roi);

  return ee.Image(ee.Algorithms.If(have, med, ee.Algorithms.If(have2, med2, dummy)));
}
function NDVI(img){ return img.normalizedDifference(['B8','B4']).rename('NDVI'); }

function getS1VV(start, end, roi){
  // 강건한 중위수 합성(패스 자동 선택)
  function pick(s,e){
    var base = ee.ImageCollection('COPERNICUS/S1_GRD')
      .filterBounds(roi).filterDate(s,e)
      .filter(ee.Filter.eq('instrumentMode','IW'))
      .filter(ee.Filter.listContains('transmitterReceiverPolarisation','VV'))
      .select('VV');
    var desc = base.filter(ee.Filter.eq('orbitProperties_pass','DESCENDING'));
    var asc  = base.filter(ee.Filter.eq('orbitProperties_pass','ASCENDING'));
    return ee.ImageCollection(ee.Algorithms.If(desc.size().gt(0), desc,
             ee.Algorithms.If(asc.size().gt(0), asc, base)));
  }
  var c1 = pick(start,end);
  var c2 = pick(ee.Date(start).advance(-10,'day'), ee.Date(end).advance(10,'day'));
  var img = ee.Image(ee.Algorithms.If(
    c1.size().gt(0), c1.median().rename('VV').clip(roi),
    ee.Algorithms.If(c2.size().gt(0), c2.median().rename('VV').clip(roi),
      ee.Image(0).rename('VV').updateMask(ee.Image(0)).clip(roi)
    )
  ));
  return img;
}

/* 3) 요소 산출 */
/// (a) 경사도 (SRTM 30 m)
var dem   = ee.Image('USGS/SRTMGL1_003').clip(ROI);
var slope = ee.Terrain.slope(dem).rename('slope');
var slopeN = pctNorm(slope, ROI, CFG.demScale).rename('slopeN');

/// (b) ΔNDVI (S2): NDVI_pre − NDVI_post (↓식생 = 위험↑)
var s2pre  = s2Composite(CFG.pre.start,  CFG.pre.end,  ROI);
var s2post = s2Composite(CFG.post.start, CFG.post.end, ROI);
var ndviPre  = NDVI(s2pre);
var ndviPost = NDVI(s2post);
var dNDVI = ndviPre.subtract(ndviPost).rename('dNDVI'); // (+)면 식생 감소
var dNDVI_N = pctNorm(dNDVI, ROI, CFG.s2Scale).rename('dNDVI_N');

/// (c) ΔNDMI (MODIS MOD09A1, 8일 합성, 500m): (NIR-SWIR1)/(NIR+SWIR1)
var modis = ee.ImageCollection('MODIS/061/MOD09A1')
  .filterBounds(ROI);
function modisNDMI(start, end){
  var m = modis.filterDate(start,end).median()
    .select(['sur_refl_b02','sur_refl_b06'], ['NIR','SWIR1'])
    .multiply(0.0001); // 스케일 적용(비율은 취소되지만 float화)
  return m.normalizedDifference(['NIR','SWIR1']).rename('NDMI').clip(ROI);
}
var ndmiPre  = modisNDMI(CFG.pre.start,  CFG.pre.end);
var ndmiPost = modisNDMI(CFG.post.start, CFG.post.end);
var dNDMI = ndmiPre.subtract(ndmiPost).rename('dNDMI'); // (+)면 수분 감소(건조↑)
var dNDMI_N = pctNorm(dNDMI, ROI, CFG.modisScale).rename('dNDMI_N');

/// (d) |ΔVV| (S1, 절대 변화)
var endD = ee.Date(CFG.s1.end);
var s1pre  = getS1VV(endD.advance(-CFG.s1.preDays,'day'), endD.advance(-1,'day'), ROI);
var s1post = getS1VV(endD, endD.advance(CFG.s1.postDays,'day'), ROI);
var dS1 = s1post.subtract(s1pre).abs().rename('dS1');
var dS1_N = pctNorm(dS1, ROI, CFG.s1Scale).rename('dS1_N');

/* 4) 통합 위험지수(0–1) */
var H = slopeN.multiply(CFG.w.slope)
  .add(dNDVI_N.multiply(CFG.w.ndvi))
  .add(dNDMI_N.multiply(CFG.w.ndmi))
  .add(dS1_N.multiply(CFG.w.s1))
  .rename('Hazard')
  .clamp(0,1);

/* 5) 시각화(빠른 미리보기 해상도로 렌더) */
var quickProj = ee.Image.pixelArea().projection().atScale(CFG.quickScale);
function quick(img){ return img.reproject(quickProj).clip(ROI.bounds()); }

Map.addLayer(quick(slopeN), {min:0,max:1, palette:['#ffffcc','#c7e9b4','#7fcdbb','#41b6c4','#1d91c0','#225ea8','#0c2c84']}, '경사(정규화)', false);
Map.addLayer(quick(dNDVI_N), {min:0,max:1, palette:['#fff7ec','#fee8c8','#fdd49e','#fdbb84','#fc8d59','#e34a33','#b30000']}, 'ΔNDVI(정규화)', false);
Map.addLayer(quick(dNDMI_N), {min:0,max:1, palette:['#f7fcf5','#c7e9c0','#74c476','#238b45','#00441b']}, 'ΔNDMI(MODIS, 정규화)', false);
Map.addLayer(quick(dS1_N),  {min:0,max:1, palette:['#f7f7f7','#cccccc','#969696','#636363','#252525']}, 'S1 |ΔVV| (정규화)', false);

Map.addLayer(quick(H), {min:0,max:1, palette:['#ffffe5','#fee391','#fec44f','#fe9929','#d95f0e','#993404']}, '산사태 위험지수(Hazard)');

/* 6) 후보영역: 상위 백분위(기본 p85) */
var pctDict = H.reduceRegion({
  reducer: ee.Reducer.percentile([CFG.candidatePct]),
  geometry: ROI, scale: CFG.quickScale, maxPixels: 1e13, tileScale: 4, bestEffort:true
});
var key = 'Hazard_p' + CFG.candidatePct;
var Hth = ee.Number(ee.Dictionary(pctDict).get(key, 0.65));
var Candidate = H.gte(Hth);
Map.addLayer(quick(Candidate.updateMask(Candidate)), {palette:['#e31a1c']}, '후보영역(상위 '+CFG.candidatePct+'%)');
