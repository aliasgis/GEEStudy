/***********************
 * GAUL level2: ADM0 / ADM1 목록 출력
 ***********************/
var gaul2 = ee.FeatureCollection('FAO/GAUL/2015/level2');

// 1) 전 세계 ADM0_NAME(국가) 고유 목록
var adm0List = gaul2.aggregate_array('ADM0_NAME').distinct().sort();
print('ADM0_NAME 목록(국가) — 고유값', adm0List);
print('ADM0 개수:', adm0List.length());

// 2) 대한민국(ADM0_NAME = 'Republic of Korea')의 ADM1_NAME(광역) 고유 목록
var adm1KR = gaul2
  .filter(ee.Filter.eq('ADM0_NAME', 'Republic of Korea'))
  .aggregate_array('ADM1_NAME').distinct().sort();

print('대한민국 ADM1_NAME 목록(광역) — 고유값', adm1KR);
print('대한민국 ADM1 개수:', adm1KR.length());

// (선택) JS 배열로도 보고 싶다면:
adm1KR.evaluate(function(list){ console.log('ADM1_NAME(KR):', list); });
var seoulFC = gaul2.filter(ee.Filter.and(
  ee.Filter.eq('ADM0_NAME', 'Republic of Korea'),
  ee.Filter.eq('ADM1_NAME', 'Seoul')
));
var seoul = seoulFC.geometry().dissolve();

// 1) 기간/구름 조건
var START = '2025-06-01';
var END   = '2025-06-30';
var CLOUD = 20; // %

// 2) Sentinel-2 L2A(HARMONIZED) → 중위수 RGB → clip
var s2RGB = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
  .filterBounds(seoul)
  .filterDate(START, END)
  .filter(ee.Filter.lte('CLOUDY_PIXEL_PERCENTAGE', CLOUD))
  .median()
  .select(['B4','B3','B2'])
  .clip(seoul);

// 3) Landsat 8/9 L2 SR → 반사율 스케일 → 중위수 RGB → clip
var l8 = ee.ImageCollection('LANDSAT/LC08/C02/T1_L2');
var l9 = ee.ImageCollection('LANDSAT/LC09/C02/T1_L2');
var lsCol = l8.merge(l9)
  .filterBounds(seoul)
  .filterDate(START, END)
  .filter(ee.Filter.lte('CLOUD_COVER', CLOUD));

function toReflectance(img){
  return img.select(['SR_B4','SR_B3','SR_B2'])           // R,G,B
            .multiply(0.0000275).add(-0.2).clamp(0,1)   // SR 스케일
            .copyProperties(img, img.propertyNames());
}
var lsRGB = lsCol.map(toReflectance).median().clip(seoul);

// 4) MODIS MOD09A1(8-day SR) → 중위수 RGB → clip
var modRGB = ee.ImageCollection('MODIS/061/MOD09A1')
  .filterBounds(seoul)
  .filterDate(START, END)
  .median()
  .select(['sur_refl_b01','sur_refl_b04','sur_refl_b03']) // R,G,B
  .multiply(0.0001)                                       // SR 스케일
  .clip(seoul);

// 5) 지도 표시
Map.setOptions('HYBRID');
Map.centerObject(seoul, 10);
Map.addLayer(seoul, {color:'yellow'}, 'Seoul Boundary');

Map.addLayer(s2RGB,  {min:0,   max:3000}, 'Sentinel-2 RGB (Seoul)');
Map.addLayer(lsRGB,  {min:0,   max:0.3},  'Landsat 8/9 RGB (Seoul)');
Map.addLayer(modRGB, {min:0.02,max:0.3},  'MODIS RGB (Seoul)'); // 필요시 min/max 조정