// [1] 서울 중심
var seoul = ee.Geometry.Point([126.9895, 37.5519]);
Map.centerObject(seoul, 10);

// --------------------------------------------
// [2] 1999년 Landsat 7 (Collection 2, L2)
// --------------------------------------------
var l7_sr = ee.ImageCollection('LANDSAT/LE07/C02/T1_L2')
  .filterBounds(seoul)
  .filterDate('1999-06-01', '1999-08-31')  // 여름
  .filter(ee.Filter.lt('CLOUD_COVER', 20))
  .median()
  .clip(seoul.buffer(15000));

// 열대역 (ST_B6) 선택
var temp_1999 = l7_sr.select('ST_B6')
  .multiply(0.00341802)  // scale factor
  .add(149.0)
  .subtract(273.15)      // Kelvin → Celsius
  .rename('Temp_1999_C');

// --------------------------------------------
// [3] 2023년 Landsat 8 (Collection 2, L2)
// --------------------------------------------
var l8_sr = ee.ImageCollection('LANDSAT/LC08/C02/T1_L2')
  .filterBounds(seoul)
  .filterDate('2023-06-01', '2023-08-31')
  .filter(ee.Filter.lt('CLOUD_COVER', 20))
  .median()
  .clip(seoul.buffer(15000));

// 열대역 (ST_B10) 선택
var temp_2023 = l8_sr.select('ST_B10')
  .multiply(0.00341802)
  .add(149.0)
  .subtract(273.15)
  .rename('Temp_2023_C');
  

// --------------------------------------------
// [4] 온도 변화량 계산 (2023 - 1999)
// --------------------------------------------
var temp_change = temp_2023.subtract(temp_1999).rename('Temp_Change_C');

// --------------------------------------------
// [5] 시각화
// --------------------------------------------

// 1999년 지표온도
Map.addLayer(temp_1999, {min: 15, max: 45, palette: ['blue', 'green', 'yellow', 'red']}, '1999 Surface Temp (°C)');

// 2023년 지표온도
Map.addLayer(temp_2023, {min: 15, max: 45, palette: ['blue', 'green', 'yellow', 'red']}, '2023 Surface Temp (°C)');

// 온도 변화 (2023 - 1999)
var changeVis = {
  min: -5,
  max: 5,
  palette: ['blue', 'white', 'red']  // 파랑(시원해짐), 빨강(뜨거워짐)
};
Map.addLayer(temp_change, changeVis, 'Temperature Change (2023 - 1999)');