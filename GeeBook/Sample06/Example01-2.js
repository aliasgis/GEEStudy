***** 0) 시점 (2025 경북 산불 전/후) *****/
var PRE_START='2025-03-01', PRE_END='2025-03-21';
var POST_START='2025-03-26', POST_END='2025-04-10';
// (대안) 연기/구름 완화: POST_START='2025-04-11'; POST_END='2025-04-30';

/***** 1) 임계값(USGS 가이드) *****/
var TH_NONE=0.10, TH_LOW=0.27, TH_MOD=0.44; // >=0.44 고도 피해(High)

/***** 2) 시도(경상북도) 경계: GAUL → GAUL_SIMPLIFIED → GADM → 박스 *****/
function getGB_ADM1_FC(){
  var fc1 = ee.FeatureCollection('FAO/GAUL/2015/level1')
    .filter(ee.Filter.eq('ADM0_NAME','Republic of Korea'))
    .filter(ee.Filter.or(
      ee.Filter.eq('ADM1_NAME','Gyeongsangbuk-do'),
      ee.Filter.eq('ADM1_NAME','Kyongsangbuk-do'),
      ee.Filter.stringContains('ADM1_NAME','Gyeongsangbuk'),
      ee.Filter.stringContains('ADM1_NAME','Kyongsangbuk')
    ));
  var fc2 = ee.FeatureCollection('FAO/GAUL_SIMPLIFIED_500m/2015/level1')
    .filter(ee.Filter.eq('ADM0_NAME','Republic of Korea'))
    .filter(ee.Filter.or(
      ee.Filter.eq('ADM1_NAME','Gyeongsangbuk-do'),
      ee.Filter.stringContains('ADM1_NAME','Gyeongsangbuk'),
      ee.Filter.stringContains('ADM1_NAME','Kyongsangbuk')
    ));
  var fc3 = ee.FeatureCollection('GADM/2018/1')
    .filter(ee.Filter.eq('NAME_0','South Korea'))
    .filter(ee.Filter.or(
      ee.Filter.eq('NAME_1','Gyeongsangbuk-do'),
      ee.Filter.stringContains('NAME_1','Gyeongsangbuk'),
      ee.Filter.stringContains('NAME_1','North Gyeongsang')
    ))
    .map(function(f){ return f.set({'ADM0_NAME':f.get('NAME_0'),'ADM1_NAME':f.get('NAME_1')}); });

  return ee.FeatureCollection(ee.Algorithms.If(fc1.size().gt(0), fc1,
           ee.Algorithms.If(fc2.size().gt(0), fc2, fc3)));
}
var adm1FC = getGB_ADM1_FC();
var fallbackBox = ee.Geometry.Rectangle([127.5,35.5,129.9,37.7]);
var adm1Geom = ee.Geometry(ee.Algorithms.If(adm1FC.size().gt(0), adm1FC.geometry(), fallbackBox));
Map.centerObject(adm1Geom, 8);
Map.addLayer(adm1FC.style({color:'white', fillColor:'00000000', width:1}), {}, '경상북도(시도) 경계');

/***** 3) Sentinel-2 전처리 공통 *****/
function maskS2srSCL(img){
  var scl = img.select('SCL');
  var mask = scl.neq(3).and(scl.neq(8)).and(scl.neq(9)).and(scl.neq(10)).and(scl.neq(11));
  return img.updateMask(mask).copyProperties(img, img.propertyNames());
}

/***** 4) dNBR 라벨(2025 사건 기준) *****/
function s2CompositeNBR(start,end,roi){
  return ee.ImageCollection('COPERNICUS/S2_SR')
    .filterBounds(roi).filterDate(start,end)
    .filter(ee.Filter.lte('CLOUDY_PIXEL_PERCENTAGE',60))
    .map(maskS2srSCL)
    .select(['B8','B12','SCL']) // NIR, SWIR2
    .median().clip(roi);
}
function NBR(img){ return img.normalizedDifference(['B8','B12']).rename('NBR'); }

var preNBR = NBR(s2CompositeNBR(PRE_START, PRE_END, adm1Geom));
var postNBR= NBR(s2CompositeNBR(POST_START,POST_END,adm1Geom));
var dNBR   = preNBR.subtract(postNBR).rename('dNBR').clip(adm1Geom);
var label  = dNBR.gte(TH_MOD).rename('label'); // 1: 고도피해, 0: 그 외

/***** 5) 예측용 전기(Pre) 환경 변수 스택 *****/
/*  입력 변수(예시):
   - S2 NDVI(전기 30일): 연료/식생 상태
   - CHIRPS 강수합(30일): 연료 수분
   - MODIS LST 평균(약 32일): 온도(건조 지표)
   - 지형(SRTM): 고도, 경사, 방위
   - 토지피복(ESA WorldCover 2021)  */
function buildFeatures(endDate, windowDays, roi){
  var end = ee.Date(endDate);
  var start = end.advance(-windowDays, 'day');

  // S2 NDVI
  var s2 = ee.ImageCollection('COPERNICUS/S2_SR')
    .filterBounds(roi).filterDate(start, end)
    .filter(ee.Filter.lte('CLOUDY_PIXEL_PERCENTAGE',60))
    .map(maskS2srSCL)
    .median();
  var ndvi = s2.normalizedDifference(['B8','B4']).rename('ndvi');

  // CHIRPS 강수 30일 합
  var p30 = ee.ImageCollection('UCSB-CHG/CHIRPS/DAILY')
    .filterBounds(roi).filterDate(start, end)
    .sum().rename('precip30');

  // MODIS LST (8일 합성 평균 → °C)
  var lst = ee.ImageCollection('MODIS/061/MOD11A2')
    .filterBounds(roi).filterDate(start.advance(-8,'day'), end)
    .select('LST_Day_1km').mean().multiply(0.02).subtract(273.15).rename('lstC');

  // 지형
  var srtm  = ee.Image('USGS/SRTMGL1_003');
  var elev  = srtm.rename('elev');
  var slope = ee.Terrain.slope(srtm).rename('slope');
  var aspect= ee.Terrain.aspect(srtm).rename('aspect');

  // 토지피복 (있으면 사용)
  var lc = ee.Image('ESA/WorldCover/v200/2021').select('Map').rename('lc');

  // 해상도 정렬(약 60m로 다운샘플 → 연산안정)
  var stack = ee.Image.cat([ndvi, p30, lst, elev, slope, aspect, lc])
    .toFloat()
    .reproject({crs: srtm.projection(), scale: 60})
    .clip(roi);
  return stack;
}
var X = buildFeatures(PRE_END, 30, adm1Geom);

/***** 6) 학습데이터 제작(전기 특성 + 2025 dNBR 라벨) *****/
var stackForSample = X.addBands(label); // [특성들..., label]
var training = stackForSample.stratifiedSample({
  numPoints: 6000,
  classBand: 'label',
  region: adm1Geom,
  scale: 60,
  classValues: [0,1],
  classPoints: [3000,3000],
  geometries: false,
  seed: 42
});
print('훈련 표본 수:', training.size());

/***** 7) 모델 학습(랜덤포레스트) 및 평가 *****/
var featureBands = X.bandNames();
// 분류(정확도 확인용)
var rf_cls  = ee.Classifier.smileRandomForest(200)
  .train({features: training, classProperty:'label', inputProperties: featureBands});
print('훈련 혼동행렬:', rf_cls.confusionMatrix());
print('훈련 정확도:', rf_cls.confusionMatrix().accuracy());

// 확률 출력용
var rf_prob = ee.Classifier.smileRandomForest(200).setOutputMode('PROBABILITY')
  .train({features: training, classProperty:'label', inputProperties: featureBands});

/***** 8) 예측(고도피해 확률) *****/
var prob = X.classify(rf_prob).rename('p_high'); // 0~1
var probViz = {min: 0, max: 1, palette: ['#f7fbff','#c6dbef','#6baed6','#2171b5','#08306b']};
Map.addLayer(prob.clip(adm1Geom), probViz, '고도피해 확률(p_high)');

// 임계 0.5 이상 예상 면적(ha)
var areaHa = ee.Image.pixelArea().divide(10000);
var predHigh = prob.gte(0.5).rename('predHigh');
var haPred = predHigh.multiply(areaHa).reduceRegion({
  reducer: ee.Reducer.sum(), geometry: adm1Geom, scale: 60, maxPixels: 1e13
});
print('예상 고도피해 면적(ha, p>=0.5):', haPred.get('predHigh'));

/***** 9) dNBR & 등급 지도도 같이 보기(참고) *****/
var dNBRviz = {min:-0.5, max:1.0, palette:['white','yellow','orange','red','black']};
Map.addLayer(dNBR, dNBRviz, 'dNBR(실측)');
var sev = dNBR.lt(TH_NONE).multiply(0)
  .where(dNBR.gte(TH_NONE).and(dNBR.lt(TH_LOW)),1)
  .where(dNBR.gte(TH_LOW).and(dNBR.lt(TH_MOD)),2)
  .where(dNBR.gte(TH_MOD),3)
  .rename('sev');
var sevPalette = ['#d9d9d9','#fff2a8','#ffb36b','#d24c4c'];
Map.addLayer(sev.visualize({min:0,max:3,palette:sevPalette}), {}, '피해등급(실측)');

/***** 10) 범례(UI) — 확률 + dNBR + 등급 *****/
var legend = ui.Panel({style:{position:'bottom-left', padding:'8px', backgroundColor:'rgba(255,255,255,0.9)'}});
legend.add(ui.Label('범례 (Legend)', {fontWeight:'bold', fontSize:'14px', margin:'0 0 6px 0'}));

// 확률
legend.add(ui.Label('고도피해 확률 p_high', {fontWeight:'bold', margin:'4px 0 2px 0'}));
var probBar = ui.Thumbnail({
  image: ee.Image.pixelLonLat().select(0),
  params: {bbox:[0,0,1,0.1], dimensions:'200x12', min:0, max:1, palette: probViz.palette},
  style: {stretch:'horizontal', margin:'4px 0'}
});
var p0 = ui.Label('0.0'); var p5 = ui.Label('0.5',{textAlign:'center',stretch:'horizontal'});
var p1 = ui.Label('1.0',{textAlign:'right',stretch:'horizontal'});
legend.add(probBar); legend.add(ui.Panel([p0,p5,p1], ui.Panel.Layout.flow('horizontal')));

// dNBR
legend.add(ui.Label('dNBR(피해 지수)', {fontWeight:'bold', margin:'6px 0 2px 0'}));
var dBar = ui.Thumbnail({
  image: ee.Image.pixelLonLat().select(0),
  params: {bbox:[0,0,1,0.1], dimensions:'200x12', min:dNBRviz.min, max:dNBRviz.max, palette: dNBRviz.palette},
  style: {stretch:'horizontal', margin:'4px 0'}
});
legend.add(dBar);
legend.add(ui.Panel([
  ui.Label(dNBRviz.min.toFixed(2)), 
  ui.Label(((dNBRviz.min+dNBRviz.max)/2).toFixed(2), {textAlign:'center',stretch:'horizontal'}),
  ui.Label(dNBRviz.max.toFixed(2), {textAlign:'right',stretch:'horizontal'})
], ui.Panel.Layout.flow('horizontal')));

// 등급
legend.add(ui.Label('피해등급(0–3)', {fontWeight:'bold', margin:'6px 0 2px 0'}));
['없음(0)','경미(1)','중간(2)','고도(3)'].forEach(function(name, i){
  var box = ui.Label('', {backgroundColor: sevPalette[i], padding:'8px', margin:'0 6px 4px 0', border:'1px solid #999'});
  legend.add(ui.Panel([box, ui.Label(name)], ui.Panel.Layout.flow('horizontal')));
});
ui.root.add(legend);

/***** 11) (선택) 결과 내보내기 *****/
Export.image.toDrive({
  image: prob.clip(adm1Geom),
  description: 'GB_2025wildfire_HighSeverity_Prob',
  region: adm1Geom, scale: 60, maxPixels: 1e13
});
