/*********************************************************
 * 서울시 NDBI 비교 (2023 vs 2024)
 * - Sensor: Sentinel-2 L2A
 * - Composite: 연간 중위수(median)
 * - Output: NDBI 맵, ΔNDBI, 시가화 면적(전체/자치구) 및 증감
 **********************************************************/

/* 1) 파라미터 */
var THRESH = 0.10;   // 시가화 임계값 예시 (NDBI > 0.10)
var CLOUD  = 60;     // 메타 클라우드 허용치 (%)

/* 2) ROI: 서울시 행정경계 */
var gaul2   = ee.FeatureCollection('FAO/GAUL/2015/level2');
var seoulFC = gaul2.filter(ee.Filter.and(
  ee.Filter.eq('ADM0_NAME','Republic of Korea'),
  ee.Filter.eq('ADM1_NAME','Seoul')
));
var ROI = seoulFC.geometry().dissolve();

/* 3) 공통 함수 */
// S2 구름/그림자/눈 마스크(SCL)
function maskS2(img){
  var scl = img.select('SCL');
  var ok = scl.neq(3)   // cloud shadow
    .and(scl.neq(8))    // cloud
    .and(scl.neq(9))    // cirrus
    .and(scl.neq(10));  // snow/ice
  return img.updateMask(ok);
}

// 해당 연도의 연간 합성(중위수)과 NDBI
function yearlyNDBI(year){
  var start = ee.Date.fromYMD(year, 1, 1);
  var end   = start.advance(1, 'year'); // EE는 end 미포함
  var col = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
    .filterBounds(ROI).filterDate(start, end)
    .filter(ee.Filter.lte('CLOUDY_PIXEL_PERCENTAGE', CLOUD))
    .map(maskS2);

  var comp = col.median().clip(ROI);
  var ndbi = comp.normalizedDifference(['B11','B8']).rename('NDBI');
  var rgb  = comp.select(['B4','B3','B2']);
  return {ndbi: ndbi, rgb: rgb};
}

// 면적(㎢)
function areaKm2(maskImg, region, scale){
  var a = ee.Image.pixelArea().updateMask(maskImg).reduceRegion({
    reducer: ee.Reducer.sum(), geometry: region, scale: scale || 10,
    bestEffort: true, maxPixels: 1e13
  }).get('area');
  return ee.Number(a).divide(1e6);
}

/* 4) 연도별 산출 */
var Y1 = 2023, Y2 = 2024;

var out23 = yearlyNDBI(Y1);
var out24 = yearlyNDBI(Y2);

var NDBI23 = out23.ndbi;
var NDBI24 = out24.ndbi;
var RGB23  = out23.rgb;
var RGB24  = out24.rgb;

// 시가화 이진 마스크(임계 적용)
var built23 = NDBI23.gt(THRESH).selfMask();
var built24 = NDBI24.gt(THRESH).selfMask();

// 변화(차이)
var dNDBI = NDBI24.subtract(NDBI23).rename('dNDBI'); // 2024 - 2023
var builtDelta = built24.and(built23.not()).selfMask(); // 신규 시가화(간단)

/* 5) 지도 표시 */
Map.setOptions('HYBRID');
Map.centerObject(ROI, 10);
Map.addLayer(ROI, {color: 'yellow'}, 'Seoul ROI');

Map.addLayer(RGB23, {min:0, max:3000}, 'S2 RGB (2023 median)');
Map.addLayer(RGB24, {min:0, max:3000}, 'S2 RGB (2024 median)');

var palNDBI = ['#1a9850','#ffffbf','#d73027']; // 낮음→높음
Map.addLayer(NDBI23, {min:-0.3, max:0.5, palette: palNDBI}, 'NDBI 2023');
Map.addLayer(NDBI24, {min:-0.3, max:0.5, palette: palNDBI}, 'NDBI 2024');

// ΔNDBI(2024-2023): 감소(파랑) ↔ 증가(빨강)
Map.addLayer(dNDBI, {min:-0.2, max:0.2, palette:['#313695','#ffffbf','#a50026']}, 'ΔNDBI (24-23)');

// 시가화 이진(임계 적용)
Map.addLayer(built23, {palette:['#ffb347']}, 'Built-up 2023 (NDBI>'+THRESH+')');
Map.addLayer(built24, {palette:['#ff3b3b']}, 'Built-up 2024 (NDBI>'+THRESH+')');
Map.addLayer(builtDelta, {palette:['#00ffff']}, 'New Built-up (24 only)');


/* 7) (선택) 결과 내보내기 */
// Export.image.toDrive({
//   image: built24.uint8(),
//   description: 'Seoul_BuiltUp_'+Y2+'_NDBI_gt_'+THRESH,
//   folder: 'GEE_NDBI',
//   region: ROI, scale: 10, maxPixels: 1e13
// });
// Export.table.toDrive({
//   collection: table,
//   description: 'Seoul_BuiltUp_Area_By_District_'+Y1+'_vs_'+Y2,
//   fileFormat: 'CSV'
