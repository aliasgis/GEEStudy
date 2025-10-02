/**** 부산 앞바다 FDI(해양 부유물 후보) 탐지 - Sentinel-2 ****/
// 중심점: 부산시청 인근 (원하면 좌표/반경 수정)
var center = ee.Geometry.Point([129.0756, 35.1796]);
var roi = center.buffer(20000); // 20 km

// 분석 기간
var START = '2025-06-01';
var END   = '2025-09-08';

// -------------------- 헬퍼: S2 L2A 마스크 & 스케일 --------------------
function maskS2L2A(img) {
  // SCL로 구름/그림자 제거
  var scl = img.select('SCL');
  var good = scl.neq(0)  // no data
    .and(scl.neq(1))     // saturated/defective
    .and(scl.neq(2))     // dark area
    .and(scl.neq(3))     // cloud shadow
    .and(scl.neq(8))     // cloud (med)
    .and(scl.neq(9))     // cloud (high)
    .and(scl.neq(10))    // thin cirrus
    .and(scl.neq(11));   // snow/ice

  // 반사도 스케일링(0–10000 → 0–1) : 필요한 밴드만 명시적으로
  var optic = img.select([
    'B2','B3','B4','B5','B6','B7','B8','B8A','B11','B12'
  ]).multiply(0.0001);

  // 스케일된 밴드로 교체(addBands with overwrite=true)
  var out = img.addBands(optic, null, true)
               .updateMask(good);

  // 메타데이터 유지
  return out.copyProperties(img, img.propertyNames());
}

// 기간 중 가장 맑은 1장 고르기
function getBestS2(start, end) {
  return ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
    .filterBounds(roi)
    .filterDate(start, end)
    .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 60))
    .map(maskS2L2A)
    .sort('CLOUDY_PIXEL_PERCENTAGE') // 가장 맑은 사진
    .first();
}

// -------------------- 지수들: NDVI, NDWI, AWEI --------------------
function addBasics(img){
  var nir = img.select('B8'), red = img.select('B4'), green = img.select('B3'),
      swir = img.select('B11');
  var ndvi = nir.subtract(red).divide(nir.add(red)).rename('NDVI');
  var ndwi = green.subtract(nir).divide(green.add(nir)).rename('NDWI'); // McFeeters
  // AWEI_nsh (shadow-robust water)
  var awei = green.multiply(4).subtract(swir.multiply(4))
             .subtract(nir.multiply(0.25)).subtract(red.multiply(2.75))
             .rename('AWEI_nsh');
  return img.addBands([ndvi, ndwi, awei]);
}

// -------------------- FDI 계산 --------------------
// Biermann et al. 2020: RE2(740nm)–SWIR1(1610nm) 기준선 권장
var LAMBDA = { RED: 665, RE2: 740, NIR: 842, SWIR1: 1610 };

function addFDI(img, useRE2){ // useRE2=true(권장), false면 RED 기준
  var red  = img.select('B4');
  var re2  = img.select('B6');   // Red Edge 2
  var nir  = img.select('B8');
  var swir = img.select('B11');

  var base;
  if (useRE2) {
    var ratioRE = (LAMBDA.NIR - LAMBDA.RE2) / (LAMBDA.SWIR1 - LAMBDA.RE2);
    base = re2.add(swir.subtract(re2).multiply(ratioRE));
  } else {
    var ratioR = (LAMBDA.NIR - LAMBDA.RED) / (LAMBDA.SWIR1 - LAMBDA.RED);
    base = red.add(swir.subtract(red).multiply(ratioR));
  }
  var fdi = nir.subtract(base).rename(useRE2 ? 'FDI_RE2' : 'FDI_RED');
  return img.addBands(fdi);
}

// -------------------- 실행 --------------------
var img = getBestS2(START, END);
Map.centerObject(roi, 10);
Map.addLayer(roi, {color:'#00FFFF'}, 'ROI');

// NDVI/NDWI/AWEI 추가 후 FDI(RE2 공식) 계산
img = addBasics(img);
img = addFDI(img, true);   // true=RE2 기준(권장)
img = addFDI(img, false);  // 비교용: RED 기준

// 물 마스크(둘 중 하나 선택)
// 1) AWEI 기반:
var waterMask = img.select('AWEI_nsh').gt(0);
// 2) NDWI 기반(원하면 아래로 교체):
// var waterMask = img.select('NDWI').gt(0);

// 식생 제거(해조류 등): NDVI < 0.1 이하만 남김(상황에 맞게 조정)
var nonVegMask = img.select('NDVI').lt(0.1);

// 후보 픽셀: 물 & 저식생 & FDI 임계 초과
var FDI_THRESH = 0.005; // 0.003~0.02 사이에서 현장 보정 권장
var candidates = img.select('FDI_RE2')
  .updateMask(waterMask)
  .updateMask(nonVegMask)
  .gt(FDI_THRESH)
  .selfMask()
  .rename('FDI_candidates');

// -------------------- 배경: 바다/육지 스타일 --------------------
var seaMask = waterMask.selfMask();
var landMask = waterMask.not().selfMask();
var seaLandClass = seaMask.multiply(0).where(landMask, 1).rename('class');
// class=0(바다 파랑), 1(육지 살색)
var seaLandVis = {min:0, max:1, palette:['#2E86FF', '#FFD1B5']};
Map.addLayer(seaLandClass, seaLandVis, '바다(파랑) / 육지(살색)', true);

// 육지 경계(빨강) 얇게
var landEdge = landMask.subtract(landMask.focal_min(1)).selfMask();
Map.addLayer(landEdge, {palette:['#FF0000']}, '육지 경계(빨강)', true);

// -------------------- 시각화 --------------------
var fdiVis = {min:-0.02, max:0.04, palette:['#2c7bb6','#abd9e9','#ffffbf','#fdae61','#d7191c']};
Map.addLayer(img.select('FDI_RE2'), fdiVis, 'FDI (RE2, 권장)', false);
Map.addLayer(img.select('FDI_RED'), fdiVis, 'FDI (RED, 참고)', false);

// ✅ 부유물 = 빨간색(흰색 외곽선 포함)
var debrisOutline = candidates.focal_max(1).subtract(candidates).selfMask();
Map.addLayer(debrisOutline, {palette:['#FFFFFF']}, '부유물 외곽(흰)', true);
Map.addLayer(candidates,    {palette:['#FF0000']}, '부유물(빨강)',   true);

// 디버그용 평균값 출력(ROI)
var meanFDI = img.select('FDI_RE2').reduceRegion({
  reducer: ee.Reducer.mean(), geometry: roi, scale: 20, maxPixels: 1e13
});
print('ROI 평균 FDI(RE2):', meanFDI);

// -------------------- 내보내기(선택) --------------------
// Export.image.toDrive({
//   image: img.select(['FDI_RE2','NDVI','NDWI','AWEI_nsh']),
//   description: 'Busan_FDI_layers_'+START+'_'+END,
//   region: roi, scale: 20, maxPixels: 1e13
// });
// Export.image.toDrive({
//   image: candidates, description: 'Busan_FDI_candidates_'+START+'_'+END,
//   region: roi, scale: 10, maxPixels: 1e13
// });

