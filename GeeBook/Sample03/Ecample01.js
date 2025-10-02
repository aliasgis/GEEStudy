/************************************************************
 * Korea 경계로 Sentinel-2 / Landsat(8/9) / MODIS 자르기(Clip) + RGB 시각화
 ************************************************************/

// 0) 행정경계(대한민국) ---------------------------------------------------------
var countries = ee.FeatureCollection('USDOS/LSIB_SIMPLE/2017');
var koreaFC   = countries.filter(ee.Filter.eq('country_na', 'Korea, South'));
var korea     = koreaFC.geometry().dissolve();   // 다중 폴리곤을 하나로 합침(안전)

// 시각화 기본 세팅
Map.setOptions('HYBRID');
Map.centerObject(korea, 6);
Map.addLayer(korea, {color: 'yellow'}, 'Korea Boundary');

// 1) 공통 파라미터 -------------------------------------------------------------
var START = '2025-06-01';
var END   = '2025-06-30';
var CLOUD = 20; // % (Sentinel-2, Landsat 필터에 사용)

// 2) Sentinel-2 (L2A SR, HARMONIZED) ------------------------------------------
var s2Col = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
  .filterBounds(korea)
  .filterDate(START, END)
  .filter(ee.Filter.lte('CLOUDY_PIXEL_PERCENTAGE', CLOUD));

var s2RGB = s2Col.median()                         // 기간 내 중위수 합성
  .select(['B4','B3','B2'])                       // R,G,B
  .clip(korea);                                   // 대한민국 경계로 자르기

Map.addLayer(s2RGB, {min:0, max:3000}, 'Sentinel-2 RGB (clipped)');

// 3) Landsat 8/9 (Collection 2, Level-2 SR) -----------------------------------
var l8 = ee.ImageCollection('LANDSAT/LC08/C02/T1_L2');
var l9 = ee.ImageCollection('LANDSAT/LC09/C02/T1_L2');
var lCol = l8.merge(l9)
  .filterBounds(korea)
  .filterDate(START, END)
  .filter(ee.Filter.lte('CLOUD_COVER', CLOUD));

// 반사율 스케일 적용: reflectance = DN * 0.0000275 + (-0.2)
function lsToRefl(img) {
  var scale = 0.0000275, offset = -0.2;
  var rgb = img.select(['SR_B4','SR_B3','SR_B2'])
               .multiply(scale).add(offset).clamp(0,1);
  return rgb.copyProperties(img, img.propertyNames());
}

var lsRGB = lCol.map(lsToRefl).median().clip(korea);   // ★ clip

Map.addLayer(lsRGB, {min:0, max:0.3}, 'Landsat 8/9 RGB (clipped)');

// 4) MODIS (MOD09A1 8-day SR, 500m) -------------------------------------------
var modCol = ee.ImageCollection('MODIS/061/MOD09A1')
  .filterBounds(korea)
  .filterDate(START, END);

// MODIS RGB 매핑: R= b01(RED), G= b04(GREEN), B= b03(BLUE), 스케일 0.0001
var modRGB = modCol.median()
  .select(['sur_refl_b01','sur_refl_b04','sur_refl_b03'])
  .multiply(0.0001)
  .clip(korea);                                    // ★ clip

Map.addLayer(modRGB, {min:0, max:0.3}, 'MODIS RGB (clipped)');

// 5) (선택) 메타데이터 간단 출력 ----------------------------------------------
s2Col.size().evaluate(function(n){ print('Sentinel2 장면 수:', n); });
lCol.size().evaluate(function(n){ print('Landsat 장면 수:', n); });
modCol.size().evaluate(function(n){ print('MODIS 합성 수(8일 주기):', n); });