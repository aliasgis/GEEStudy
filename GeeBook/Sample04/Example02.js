/*******************************************************
 * NDWI / MNDWI for Seoul (Sentinel-2 L2A, ES5)
 * - 기간: 파라미터에서 조정
 * - 출력: NDWI, MNDWI, 물 마스크, 면적(㎢)
 *******************************************************/

// 0) 파라미터 --------------------------------------------------------------
var START = '2025-06-01';
var END   = '2025-08-02';   // EE는 end 미포함 → 8/1 포함하려고 8/2
var CLOUD = 60;             // S2 메타 클라우드(%) 허용치
var TH_NDWI  = 0.10;        // NDWI 임계(예시)
var TH_MNDWI = 0.30;        // MNDWI 임계(도시권 권장)
var USE_MNDWI = true;       // true= MNDWI, false= NDWI

// 1) ROI: 서울시 경계 -------------------------------------------------------
var gaul2   = ee.FeatureCollection('FAO/GAUL/2015/level2');
var seoulFC = gaul2.filter(ee.Filter.and(
  ee.Filter.eq('ADM0_NAME','Republic of Korea'),
  ee.Filter.eq('ADM1_NAME','Seoul')
));
var ROI = seoulFC.geometry().dissolve();

// 2) 보조 함수 --------------------------------------------------------------
// 구름/그림자/눈 마스크(SCL)
function maskS2(img){
  var scl = img.select('SCL');
  var ok = scl.neq(3)   // cloud shadow
    .and(scl.neq(8))    // cloud
    .and(scl.neq(9))    // cirrus
    .and(scl.neq(10));  // snow/ice
  return img.updateMask(ok);
}

// 면적 계산(㎢)
function areaKm2(maskImg, region, scale){
  var a = ee.Image.pixelArea().updateMask(maskImg).reduceRegion({
    reducer: ee.Reducer.sum(), geometry: region, scale: scale || 20,
    bestEffort: true, maxPixels: 1e13
  }).get('area');
  return ee.Number(a).divide(1e6);
}

// 3) Sentinel-2 합성 --------------------------------------------------------
var s2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
  .filterBounds(ROI).filterDate(START, END)
  .filter(ee.Filter.lte('CLOUDY_PIXEL_PERCENTAGE', CLOUD))
  .map(maskS2)
  .median()
  .clip(ROI);

// 4) NDWI / MNDWI 계산 ------------------------------------------------------
// NDWI = (Green - NIR) / (Green + NIR)  → S2: B3, B8
var NDWI = s2.normalizedDifference(['B3','B8']).rename('NDWI');

// MNDWI = (Green - SWIR1) / (Green + SWIR1)  → S2: B3, B11
var MNDWI = s2.normalizedDifference(['B3','B11']).rename('MNDWI');

// 5) 물 마스크 & 면적 --------------------------------------------------------
var idx   = USE_MNDWI ? MNDWI : NDWI;
var thr   = USE_MNDWI ? TH_MNDWI : TH_NDWI;
var water = idx.gt(thr).selfMask();      // 임계 초과 픽셀만 표시(0/1)

// 면적(㎢) 프린트
print('서울 권역 물 면적 (', USE_MNDWI ? 'MNDWI' : 'NDWI', ', km²):',
      areaKm2(water, ROI, 20));

// 6) 지도 표시 --------------------------------------------------------------
Map.setOptions('HYBRID');
Map.centerObject(ROI, 10);
Map.addLayer(ROI, {color:'yellow'}, 'Seoul ROI');
Map.addLayer(s2.select(['B4','B3','B2']), {min:0, max:3000}, 'S2 RGB');

var pal = ['#f5f5f5','#91bfdb','#313695']; // 낮음→높음
Map.addLayer(NDWI,  {min:-0.5, max:0.8, palette: pal}, 'NDWI (B3,B8)');
Map.addLayer(MNDWI, {min:-0.5, max:0.8, palette: pal}, 'MNDWI (B3,B11)');
Map.addLayer(water, {palette:['#2b83ba']},
             (USE_MNDWI ? 'Water mask (MNDWI>' + TH_MNDWI + ')' :
                           'Water mask (NDWI>'  + TH_NDWI  + ')'));

// 7) (선택) 내보내기 ----------------------------------------------------------
/*
Export.image.toDrive({
  image: water.uint8(),
  description: 'Seoul_Water_' + (USE_MNDWI ? 'MNDWI' : 'NDWI'),
  folder: 'GEE_NDWI',
  fileNamePrefix: 'Seoul_Water_' + (USE_MNDWI ? 'MNDWI' : 'NDWI'),
  region: ROI, scale: 10, maxPixels: 1e13
});
*/
