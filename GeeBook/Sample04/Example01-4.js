/**** 서울 2018~현재 여름 NDVI — 콤보박스 선택 (ES5 호환) ****/

/* 0) ROI: 서울 행정경계 (실패 시 서울시청 중심 30km 사각형) */
var fallback = ee.Geometry.Point([126.9780, 37.5665]).buffer(30000).bounds();
var gaul1 = ee.FeatureCollection('FAO/GAUL/2015/level1');
var seoul = gaul1
  .filter(ee.Filter.eq('ADM0_NAME', 'Republic of Korea'))
  .filter(ee.Filter.or(
    ee.Filter.eq('ADM1_NAME', 'Seoul'),
    ee.Filter.eq('ADM1_NAME', 'Seoul-teukbyeolsi'),
    ee.Filter.eq('ADM1_NAME', 'Seoul Special City'),
    ee.Filter.stringContains('ADM1_NAME', 'Seoul')
  ));
var roi = ee.Geometry(ee.Algorithms.If(seoul.size().gt(0), seoul.union(1).geometry(), fallback));

Map.centerObject(roi, 9);
Map.setOptions('SATELLITE');

/* 1) 설정 */
var summerStart = '-06-01';
var summerEnd   = '-08-31';
var ndviVis = {min: 0.0, max: 0.8, palette: [
  '#d73027','#f46d43','#fdae61','#fee08b','#d9ef8b','#a6d96a','#66bd63','#1a9850'
]};

// 2018년부터 현재연도까지 목록(ES5)
var startYear = 2018;
var currentYear = new Date().getFullYear();
var years = [];
for (var y = startYear; y <= currentYear; y++) { years.push(y); }

/* 2) Sentinel-2 L2A 여름 NDVI 합성 (구름/그림자 기본 마스킹) */
function maskS2(img){
  var scl = img.select('SCL');
  var mask = scl.neq(3).and(scl.neq(8)).and(scl.neq(9)).and(scl.neq(10)).and(scl.neq(11));
  return img.updateMask(mask).select(['B2','B3','B4','B8','SCL']);
}

function summerNDVI(year){
  var start = ee.Date(year + summerStart);
  var end   = ee.Date(year + summerEnd).advance(1,'day');
  var col = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
    .filterBounds(roi)
    .filterDate(start, end)
    .map(maskS2)
    .map(function(img){
      return img.normalizedDifference(['B8','B4']).rename('NDVI')
                .copyProperties(img, img.propertyNames());
    });
  return col.median().rename('NDVI').clip(roi).set('year', year);
}

/* 3) 지도 레이어 초기화 */
var ndviLayer = ui.Map.Layer(ee.Image(0).clip(roi).visualize({min:0, max:1, palette:['white','white']}), {}, 'NDVI');
Map.layers().reset([ndviLayer]);

/* 4) UI 구성: 콤보박스 + 정보라벨 + 범례 */
var title = ui.Label('서울 여름 NDVI (2018~현재)', {fontWeight:'bold', fontSize:'18px', margin:'0 0 8px 0'});

var yearSelect = ui.Select({
  items: years.map(function(v){ return String(v); }),
  value: String(currentYear),
  placeholder: '연도 선택',
  style: {width: '180px'}
});

var info = ui.Label('', {fontSize:'12px', color:'gray'});

// 범례
var legend = ui.Panel({style:{padding:'6px', width:'220px'}});
legend.add(ui.Label('NDVI 범례', {fontWeight:'bold'}));
var grad = ee.Image.pixelLonLat().select('latitude').unitScale(34, 39).clamp(0,1).visualize(ndviVis);
legend.add(ui.Thumbnail({image: grad, params:{dimensions:'200x20'}, style:{margin:'4px 0'}}));
legend.add(ui.Label('저(0.0)  →  고(0.8+)', {fontSize:'12px'}));

var panel = ui.Panel({
  widgets: [
    title,
    ui.Panel([ui.Label('연도 선택  '), yearSelect], ui.Panel.Layout.flow('horizontal')),
    info,
    legend
  ],
  style: {position:'top-left', padding:'12px'}
});
Map.add(panel);

/* 5) 동작: 연도 선택 시 NDVI 갱신 */
function updateYear(yearStr){
  var y = parseInt(yearStr, 10);
  var img = summerNDVI(y);
  var vis = img.visualize(ndviVis);
  ndviLayer.setEeObject(vis);
  ndviLayer.setName('NDVI ' + y);
  title.setValue('서울 여름 NDVI — ' + y);

  img.reduceRegion({
    reducer: ee.Reducer.count(),
    geometry: roi, scale: 10, maxPixels: 1e13, tileScale: 4
  }).get('NDVI').evaluate(function(cnt){
    info.setValue('유효 픽셀 수: ' + (cnt || 0) + ' (S2 L2A, 6–8월 중앙값)');
  });
}

// 초기 표시: 현재 연도
updateYear(String(currentYear));
yearSelect.onChange(updateYear);
yearSelect.onChange(updateYear);