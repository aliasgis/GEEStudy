 [1] 서울 중심 좌표
var seoul = ee.Geometry.Point([126.9895, 37.5519]);
Map.centerObject(seoul, 10);

// [2] Sentinel-2 영상 (2023년)
var s2_2023 = ee.ImageCollection('COPERNICUS/S2_SR')
  .filterBounds(seoul)
  .filterDate('2023-01-01', '2023-12-31')
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 20))
  .median()
  .clip(seoul.buffer(15000));

// [3] 인덱스 계산 (NDBI, NDVI, MNDWI)
var ndbi = s2_2023.normalizedDifference(['B11', 'B8']).rename('NDBI'); // 건물
var ndvi = s2_2023.normalizedDifference(['B8', 'B4']).rename('NDVI');  // 식생
var mndwi = s2_2023.normalizedDifference(['B3', 'B11']).rename('MNDWI'); // 수계

// [4] 클래스화 (Built-up / Water / Vegetation)
var builtup = ndbi.gt(0).and(ndvi.lt(0.2)); // 건물: NDBI > 0.2, NDVI < 0
var water = mndwi.gt(0.1);                 // 물: MNDWI > 0.3
var vegetation = ndvi.gt(0.2);             // 식생: NDVI > 0.3

// [5] 클래스별 RGB 밴드 생성
var builtup_vis = builtup.selfMask().visualize({palette: ['gray'], opacity: 1});
var water_vis = water.selfMask().visualize({palette: ['blue'], opacity: 1});
var vegetation_vis = vegetation.selfMask().visualize({palette: ['green'], opacity: 1});

// [6] 클래스 레이어 합성
var combined = ee.ImageCollection([water_vis, vegetation_vis, builtup_vis]).mosaic();

// [7] 지도에 표시
Map.addLayer(combined, {}, 'Combined Map (Builtup + Water + Vegetation)');

// ------------------------------------
// [8]  범례 (Legend) 추가
// ------------------------------------
var legend = ui.Panel({
  style: {
    position: 'bottom-left',
    padding: '8px 15px'
  }
});

// 범례 제목
var legendTitle = ui.Label({
  value: '범례 (Legend)',
  style: {fontWeight: 'bold', fontSize: '16px', margin: '0 0 4px 0', padding: '0'}
});
legend.add(legendTitle);

// 색깔 + 라벨 추가 함수
function makeLegendRow(color, name) {
  var colorBox = ui.Label({
    style: {
      backgroundColor: color,
      padding: '8px',
      margin: '0 0 4px 0'
    }
  });
  
  var description = ui.Label({
    value: name,
    style: {margin: '0 0 4px 6px'}
  });
  
  return ui.Panel({
    widgets: [colorBox, description],
    layout: ui.Panel.Layout.Flow('horizontal')
  });
}

// 범례 내용 추가
legend.add(makeLegendRow('gray', '도심지 (Built-up)'));
legend.add(makeLegendRow('blue', '수계 (Water)'));
legend.add(makeLegendRow('green', '식생 (Vegetation)'));

// 범례를 지도에 추가
Map.add(legend);